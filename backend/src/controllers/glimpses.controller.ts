import { Response, NextFunction } from 'express';
import { AuthRequest } from '../types';
import { AppError } from '../middleware/error.middleware';
import { insforge } from '../config/database';
import { optimizeImage } from '../utils/imageProcessor';

// ==========================================
// Create Glimpse
// ==========================================
export const createGlimpse = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { caption, mood, location, musicTrack, tags } = req.body;
        const userId = req.user.id;

        // Get photo URL from uploaded file (InsForge Storage)
        if (!req.file) {
            throw new AppError('Photo is required', 400);
        }

        // Process image in memory
        const optimizedBuffer = await optimizeImage(req.file.buffer, { width: 1080, format: 'webp' });

        // Upload to InsForge Storage
        const timestamp = Date.now();
        const fileName = `glimpse_${timestamp}.webp`;
        
        const { error: uploadError } = await insforge.storage
            .from('photos')
            .upload(fileName, new Blob([optimizedBuffer]));

        if (uploadError) throw uploadError;

        // Get public URL
        const photoUrl = insforge.storage.from('photos').getPublicUrl(fileName);

        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

        const { data: glimpses, error: createError } = await insforge.database
            .from('glimpses')
            .insert([{
                user_id: userId,
                photo_url: photoUrl,
                caption,
                mood: mood || 'vibing',
                location: location || null,
                music_track: musicTrack || null,
                tags: tags || [],
                expires_at: expiresAt
            }])
            .select();

        if (createError) throw createError;
        if (!glimpses || glimpses.length === 0) throw new Error('Create glimpse failed');

        res.status(201).json({
            success: true,
            data: glimpses[0]
        });
    } catch (error) {
        next(error);
    }
};

// ==========================================
// Get Feed (The Algorithm)
// ==========================================
export const getFeed = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const userId = req.user.id;
        const limit = parseInt(req.query.limit as string) || 10;

        // 1. Get IDs of glimpses already viewed by this user to exclude them
        const { data: interactions, error: intError } = await insforge.database
            .from('glimpse_interactions')
            .select('glimpse_id')
            .eq('user_id', userId)
            .in('interaction_type', ['view', 'skip', 'like', 'tremble']);

        if (intError) throw intError;

        let viewedGlimpses: string[] = [];
        if (interactions) {
            viewedGlimpses = interactions.map(i => i.glimpse_id);
            // unique
            viewedGlimpses = [...new Set(viewedGlimpses)];
        }

        // 2. Fetch fresh glimpses (newest first so newly shared glimpses appear immediately)
        let query = insforge.database
            .from('glimpses')
            .select('id, user_id, photo_url, caption, mood, location, music_track, views, likes, comments, trembles, created_at, user:users!user_id(id, username, full_name, profile_photo, age)')
            .eq('is_active', true)
            .gt('expires_at', new Date().toISOString())
            .order('created_at', { ascending: false })
            .limit(limit);

        if (viewedGlimpses.length > 0) {
            const excludeList = viewedGlimpses.join(',');
            query = query.not('id', 'in', '(' + excludeList + ')');
        }

        const { data: feed, error: feedError } = await query;
        if (feedError) throw feedError;

        // Filter out legacy rows with null photo_url and keep newest first
        const sortedFeed = (feed || [])
            .filter((item: any) => Boolean(item.photo_url))
            .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

        const formattedFeed = sortedFeed.map((item: any) => {
            const userObj = item.user || {};
            return {
                glimpse: {
                    id: item.id,
                    userId: userObj.id,
                    photoUrl: item.photo_url,
                    caption: item.caption,
                    mood: item.mood,
                    location: item.location,
                    musicTrack: item.music_track,
                    views: item.views || 0,
                    likes: item.likes || 0,
                    comments: item.comments || 0,
                    commentCount: item.comments || 0,
                    trembles: item.trembles || 0,
                    createdAt: item.created_at,
                },
                user: {
                    id: userObj.id,
                    username: userObj.username,
                    name: userObj.full_name || userObj.username || 'User',
                    avatar: userObj.profile_photo,
                    profilePhoto: userObj.profile_photo,
                    age: userObj.age
                },
                hasLiked: false,
                hasTrembled: false
            };
        });

        res.status(200).json({
            success: true,
            count: formattedFeed.length,
            data: formattedFeed
        });

    } catch (error) {
        next(error);
    }
};

// ==========================================
// Interactions
// ==========================================
export const recordView = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        const { data: existing, error: fetchError } = await insforge.database
            .from('glimpse_interactions')
            .select('*')
            .eq('glimpse_id', id)
            .eq('user_id', userId)
            .eq('interaction_type', 'view')
            .single();

        if (fetchError && fetchError.details && !fetchError.details.includes('0 rows')) {
             throw fetchError;
        }

        if (!existing) {
            await insforge.database.from('glimpse_interactions').insert([{
                glimpse_id: id,
                user_id: userId,
                interaction_type: 'view'
            }]);

            // Update glimpse views
            const { data: glimpse } = await insforge.database.from('glimpses').select('views').eq('id', id).single();
            if (glimpse) {
                await insforge.database.from('glimpses').update({ views: (glimpse.views || 0) + 1 }).eq('id', id);
            }
        }

        res.status(200).json({ success: true });
    } catch (error) {
        next(error);
    }
};

export const likeGlimpse = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        const { data: existing, error: fetchError } = await insforge.database
            .from('glimpse_interactions')
            .select('*')
            .eq('glimpse_id', id)
            .eq('user_id', userId)
            .eq('interaction_type', 'like')
            .single();

        let liked = false;

        const { data: glimpse } = await insforge.database.from('glimpses').select('likes, user_id').eq('id', id).single();
        if (!glimpse) {
            throw new AppError('Glimpse not found', 404);
        }

        let currentLikes = glimpse.likes || 0;

        if (existing) {
            // Unlike
            await insforge.database.from('glimpse_interactions').delete().eq('id', existing.id);
            const newLikes = Math.max(0, currentLikes - 1);
            await insforge.database.from('glimpses').update({ likes: newLikes }).eq('id', id);
            liked = false;
        } else {
            // Like
            await insforge.database.from('glimpse_interactions').insert([{
                glimpse_id: id,
                user_id: userId,
                interaction_type: 'like'
            }]);
            
            await insforge.database.from('glimpses').update({ likes: currentLikes + 1 }).eq('id', id);
            liked = true;

            // Notify Creator (matching real notifications schema, non-fatal)
            if (glimpse.user_id !== userId) {
                try {
                    await insforge.database.from('notifications').insert([{
                        user_id: glimpse.user_id,
                        sender_id: userId,
                        type: 'like',
                        content: 'Someone liked your glimpse!',
                        related_id: id,
                    }]);
                } catch {
                    // non-fatal
                }
            }
        }

        res.status(200).json({ success: true, liked });
    } catch (error) {
        next(error);
    }
};

export const trembleGlimpse = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        // Check if already trembled
         const { data: existing } = await insforge.database
             .from('glimpse_interactions')
             .select('*')
             .eq('glimpse_id', id)
             .eq('user_id', userId)
             .eq('interaction_type', 'tremble')
             .single();

        if (!existing) {
             await insforge.database.from('glimpse_interactions').insert([{
                 glimpse_id: id,
                 user_id: userId,
                 interaction_type: 'tremble'
             }]);

             const { data: glimpse } = await insforge.database.from('glimpses').select('trembles, user_id').eq('id', id).single();
             if (glimpse) {
                 await insforge.database.from('glimpses').update({ trembles: (glimpse.trembles || 0) + 1 }).eq('id', id);
             }

             if (glimpse && glimpse.user_id !== userId) {
                 try {
                     await insforge.database.from('notifications').insert([{
                         user_id: glimpse.user_id,
                         sender_id: userId,
                         type: 'tremble',
                         content: 'Someone trembled your glimpse!',
                         related_id: id,
                     }]);
                 } catch {
                     // non-fatal
                 }
             }
        }

        const { data: updatedGlimpse } = await insforge.database.from('glimpses').select('trembles').eq('id', id).single();
        res.status(200).json({ success: true, matched: false, trembles: updatedGlimpse?.trembles || 0 });
    } catch (error) {
        next(error);
    }
};

export const getGlimpseComments = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const { data: rows, error } = await insforge.database
            .from('glimpse_comments')
            .select('id, content, created_at, user:users!user_id(id, username, full_name, profile_photo)')
            .eq('glimpse_id', id)
            .order('created_at', { ascending: true })
            .limit(200);

        if (error) throw error;

        const formatted = (rows || []).map((c: any) => ({
            id: c.id,
            content: c.content,
            createdAt: c.created_at,
            user: {
                id: c.user?.id,
                username: c.user?.username,
                name: c.user?.full_name || c.user?.username || 'User',
                profilePhoto: c.user?.profile_photo || null,
            },
        }));

        res.status(200).json({ success: true, data: formatted });
    } catch (error) {
        next(error);
    }
};

export const commentGlimpse = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const { content } = req.body;
        const userId = req.user.id;

        if (!content || !String(content).trim()) {
            res.status(400).json({ success: false, error: 'Comment cannot be empty' });
            return;
        }

        const { data: comments, error: commentError } = await insforge.database.from('glimpse_comments').insert([{
            glimpse_id: id,
            user_id: userId,
            content: String(content).trim(),
        }]).select();

        if (commentError) throw commentError;

        const { data: glimpse } = await insforge.database.from('glimpses').select('comments').eq('id', id).single();
        const newCount = (glimpse?.comments || 0) + 1;
        if (glimpse) {
            await insforge.database.from('glimpses').update({ comments: newCount }).eq('id', id);
        }

        const { data: author } = await insforge.database.from('users').select('id, username, full_name, profile_photo').eq('id', userId).single();
        const saved = comments ? comments[0] : null;

        res.status(201).json({
            success: true,
            data: saved ? {
                id: saved.id,
                content: saved.content,
                createdAt: saved.created_at,
                user: {
                    id: author?.id || userId,
                    username: author?.username,
                    name: author?.full_name || author?.username || 'You',
                    profilePhoto: author?.profile_photo || null,
                },
            } : null,
            commentCount: newCount,
        });
    } catch (error) {
        next(error);
    }
};

// ==========================================
// Get User Glimpses
// ==========================================
export const getMyGlimpses = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const userId = req.user.id;
        
        const { data: glimpses, error } = await insforge.database
            .from('glimpses')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false });

        if (error) throw error;

        res.status(200).json({
            success: true,
            data: glimpses || []
        });
    } catch (error) {
        next(error);
    }
};
