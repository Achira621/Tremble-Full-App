import { Response } from 'express';
import { AuthRequest } from '../types';
import { logger } from '../utils/logger';
import { insforge } from '../config/database';

export const likeUser = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const currentUserId = req.user.id;
        const { userId } = req.params;

        if (currentUserId === userId) {
            res.status(400).json({
                success: false,
                error: 'Cannot send a request to yourself',
            });
            return;
        }

        // Check if I already sent a request to them
        const { data: outgoing } = await insforge.database
            .from('matches')
            .select('*')
            .eq('user1_id', currentUserId)
            .eq('user2_id', userId)
            .single();

        if (outgoing) {
            res.status(200).json({
                success: true,
                data: {
                    matched: outgoing.status === 'matched',
                    status: outgoing.status,
                    match: outgoing,
                },
            });
            return;
        }

        // Check if THEY already sent a paper-plane request to me -> mutual match!
        const { data: incoming } = await insforge.database
            .from('matches')
            .select('*')
            .eq('user1_id', userId)
            .eq('user2_id', currentUserId)
            .single();

        if (incoming) {
            const matchedAt = new Date().toISOString();
            const { data: updated, error: updateError } = await insforge.database
                .from('matches')
                .update({ status: 'matched', matched_at: matchedAt })
                .eq('id', incoming.id)
                .select()
                .single();

            if (updateError) throw updateError;

            try {
                await insforge.database.from('connections').insert([
                    { follower_id: currentUserId, following_id: userId, status: 'accepted' },
                    { follower_id: userId, following_id: currentUserId, status: 'accepted' }
                ]);
            } catch {
                // ignore duplicate connection
            }

            logger.info(`New match: ${currentUserId} accepted request from ${userId}`);
            res.status(200).json({
                success: true,
                data: { matched: true, status: 'matched', match: updated },
            });
            return;
        }

        // Otherwise create a new pending 2-sided friend request (user1 = sender, user2 = recipient)
        const { data: newMatches, error: createError } = await insforge.database
            .from('matches')
            .insert([{
                user1_id: currentUserId,
                user2_id: userId,
                status: 'pending',
            }])
            .select();

        if (createError) throw createError;
        const match = Array.isArray(newMatches) ? newMatches[0] : newMatches;

        res.status(200).json({
            success: true,
            data: { matched: false, status: 'pending', match },
        });
    } catch (error: any) {
        logger.error('Like user error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to send request' });
    }
};

export const getIncomingRequests = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const currentUserId = req.user.id;
        const { data: rows, error } = await insforge.database
            .from('matches')
            .select('id, user1_id, status, created_at, sender:users!user1_id(id, username, full_name, profile_photo, photos, age, bio)')
            .eq('user2_id', currentUserId)
            .eq('status', 'pending')
            .order('created_at', { ascending: false });

        if (error) throw error;

        const formatted = (rows || []).map((r: any) => ({
            matchId: r.id,
            createdAt: r.created_at,
            user: r.sender
                ? {
                    id: r.sender.id,
                    username: r.sender.username,
                    name: r.sender.full_name || r.sender.username,
                    profile_photo: r.sender.profile_photo,
                    photos: r.sender.photos || [],
                    age: r.sender.age || 25,
                    bio: r.sender.bio || '',
                }
                : null,
        })).filter((item: any) => Boolean(item.user));

        res.status(200).json({ success: true, data: formatted });
    } catch (error: any) {
        logger.error('Get incoming requests error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to load incoming requests' });
    }
};

export const acceptRequest = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const currentUserId = req.user.id;
        const { matchId } = req.params;

        const { data: match, error: fetchError } = await insforge.database
            .from('matches')
            .select('*')
            .eq('id', matchId)
            .eq('user2_id', currentUserId)
            .single();

        if (fetchError || !match) {
            res.status(404).json({ success: false, error: 'Request not found' });
            return;
        }

        const matchedAt = new Date().toISOString();
        const { data: updated, error: updateError } = await insforge.database
            .from('matches')
            .update({ status: 'matched', matched_at: matchedAt })
            .eq('id', matchId)
            .select()
            .single();

        if (updateError) throw updateError;

        try {
            await insforge.database.from('connections').insert([
                { follower_id: currentUserId, following_id: match.user1_id, status: 'accepted' },
                { follower_id: match.user1_id, following_id: currentUserId, status: 'accepted' },
            ]);
        } catch {
            // ignore duplicate
        }

        res.status(200).json({ success: true, data: updated });
    } catch (error: any) {
        logger.error('Accept request error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to accept request' });
    }
};

export const declineRequest = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const currentUserId = req.user.id;
        const { matchId } = req.params;

        const { error } = await insforge.database
            .from('matches')
            .delete()
            .eq('id', matchId)
            .eq('user2_id', currentUserId);

        if (error) throw error;

        res.status(200).json({ success: true });
    } catch (error: any) {
        logger.error('Decline request error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to decline request' });
    }
};

export const passUser = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const currentUserId = req.user.id;
        const { userId } = req.params;

        const { data: matches, error: fetchError } = await insforge.database
            .from('matches')
            .select('*')
            .or(`and(user1_id.eq.${currentUserId},user2_id.eq.${userId}),and(user1_id.eq.${userId},user2_id.eq.${currentUserId})`);

        if (fetchError) throw fetchError;
        let match = matches && matches.length > 0 ? matches[0] : null;

        if (!match) {
            await insforge.database
                .from('matches')
                .insert([{
                    user1_id: currentUserId,
                    user2_id: userId,
                    user1_liked: false,
                    status: 'unmatched',
                }]);
        } else {
            let u1Liked = match.user1_liked;
            let u2Liked = match.user2_liked;

            if (match.user1_id === currentUserId) {
                u1Liked = false;
            } else {
                u2Liked = false;
            }
            
            await insforge.database
                .from('matches')
                .update({ user1_liked: u1Liked, user2_liked: u2Liked, status: 'unmatched' })
                .eq('id', match.id);
        }

        res.status(200).json({
            success: true,
            data: { passed: true },
        });
    } catch (error: any) {
        logger.error('Pass user error:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Failed to pass user',
        });
    }
};

export const unlikeUser = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const currentUserId = req.user.id;
        const { userId } = req.params;

        const { data: matches, error: fetchError } = await insforge.database
            .from('matches')
            .select('*')
            .or(`and(user1_id.eq.${currentUserId},user2_id.eq.${userId}),and(user1_id.eq.${userId},user2_id.eq.${currentUserId})`)
            .eq('status', 'matched');

        if (fetchError) throw fetchError;

        if (matches && matches.length > 0) {
            const match = matches[0];
            await insforge.database
                .from('matches')
                .update({ status: 'unmatched' })
                .eq('id', match.id);

            await insforge.database
                .from('connections')
                .delete()
                .or(`and(follower_id.eq.${currentUserId},following_id.eq.${userId}),and(follower_id.eq.${userId},following_id.eq.${currentUserId})`);
        }

        res.status(200).json({
            success: true,
            data: { unmatched: true },
        });
    } catch (error: any) {
        logger.error('Unlike user error:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Failed to unlike user',
        });
    }
};

export const getMatches = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const currentUserId = req.user.id;

        const { data: matches, error } = await insforge.database
            .from('matches')
            .select('id, matched_at, user1:users!user1_id(id, username, full_name, profile_photo, age), user2:users!user2_id(id, username, full_name, profile_photo, age)')
            .or(`user1_id.eq.${currentUserId},user2_id.eq.${currentUserId}`)
            .eq('status', 'matched');

        if (error) throw error;

        const formattedMatches = (matches || []).map((match: any) => {
            const otherUser = match.user1.id === currentUserId ? match.user2 : match.user1;
            return {
                matchId: match.id,
                user: otherUser,
                matchedAt: match.matched_at,
            };
        });

        res.status(200).json({
            success: true,
            data: formattedMatches,
        });
    } catch (error: any) {
        logger.error('Get matches error:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Failed to get matches',
        });
    }
};

export default {
    likeUser,
    passUser,
    unlikeUser,
    getMatches,
};
