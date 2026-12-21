import { Response } from 'express';
import { AuthRequest } from '../types';
import { insforge } from '../config/database';
import { logger } from '../utils/logger';

const DEFAULT_BOOKS = [
    { title: 'Journal', slug: 'journal', emoji: '📔', description: 'Daily glimpse pages from your life', is_public: true },
    { title: 'Travel Book', slug: 'travel', emoji: '✈️', description: 'Places, roads, and horizons', is_public: true },
    { title: 'Pattern Book', slug: 'patterns', emoji: '🎨', description: 'Textures, colors, and moments that repeat', is_public: true },
];

export async function ensureDefaultBooks(userId: string) {
    const { data: existing } = await insforge.database
        .from('books')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });

    if (existing && existing.length > 0) return existing;

    const toInsert = DEFAULT_BOOKS.map((b) => ({ ...b, user_id: userId }));
    const { data: created } = await insforge.database
        .from('books')
        .insert(toInsert)
        .select();

    return created || [];
}

export const lookupByIsbn = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const raw = decodeURIComponent(String(req.params.isbn || '')).trim().toUpperCase();
        const normalized = raw.replace(/^ISBN\s*/i, '');
        if (!normalized) {
            res.status(400).json({ success: false, error: 'ISBN is required' });
            return;
        }

        const { data: user, error } = await insforge.database
            .from('users')
            .select('id, username, full_name, age, bio, profile_photo, photos, isbn')
            .eq('isbn', normalized)
            .single();

        if (error || !user) {
            res.status(404).json({ success: false, error: 'No book found for that ISBN' });
            return;
        }

        res.status(200).json({
            success: true,
            data: {
                id: user.id,
                isbn: user.isbn,
                username: user.username,
                name: user.full_name || user.username,
                age: user.age || 25,
                bio: user.bio || '',
                profilePhoto: user.profile_photo || null,
                photos: Array.isArray(user.photos) ? user.photos : [],
            },
        });
    } catch (error: any) {
        logger.error('Lookup ISBN error:', error);
        res.status(500).json({ success: false, error: error.message || 'ISBN lookup failed' });
    }
};

export const setDisplayBook = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = req.user.id;
        const { bookId } = req.params;

        const { data: book } = await insforge.database
            .from('books')
            .select('id, title')
            .eq('id', bookId)
            .eq('user_id', userId)
            .single();

        if (!book) {
            res.status(404).json({ success: false, error: 'Book not found' });
            return;
        }

        await insforge.database
            .from('users')
            .update({ display_book_id: bookId })
            .eq('id', userId);

        res.status(200).json({ success: true, displayBookId: bookId });
    } catch (error: any) {
        logger.error('Set display book error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to set display book' });
    }
};

// @desc    Get current user's books with their pages
// @route   GET /api/books/my
// @access  Private
export const getMyBooks = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = req.user.id;
        const books = await ensureDefaultBooks(userId);
        const { data: me } = await insforge.database.from('users').select('display_book_id').eq('id', userId).single();
        const displayBookId = me?.display_book_id || books.find((b: any) => b.slug === 'journal')?.id || books[0]?.id || null;

        const { data: pages } = await insforge.database
            .from('glimpses')
            .select('*')
            .eq('user_id', userId)
            .eq('is_active', true)
            .order('created_at', { ascending: false });

        const validPages = (pages || []).filter((p: any) => Boolean(p.photo_url) || (Array.isArray(p.collage_photos) && p.collage_photos.length > 0));
        const journal = books.find((b: any) => b.slug === 'journal');

        const enriched = books.map((book: any) => {
            const bookPages = validPages.filter((p: any) => {
                if (p.book_id) return p.book_id === book.id;
                return journal && book.id === journal.id;
            });
            return {
                id: book.id,
                title: book.title,
                slug: book.slug,
                emoji: book.emoji || '📔',
                description: book.description || '',
                isPublic: book.is_public !== false,
                isDisplayBook: book.id === displayBookId,
                pageCount: bookPages.length,
                pages: bookPages.map((p: any) => ({
                    id: p.id,
                    photoUrl: p.photo_url,
                    collagePhotos: Array.isArray(p.collage_photos) ? p.collage_photos : [],
                    caption: p.caption || '',
                    mood: p.mood || 'vibing',
                    pageType: p.page_type || 'moment',
                    answers: Array.isArray(p.answers_json) ? p.answers_json : [],
                    isPublic: p.is_public !== false,
                    pageNumber: p.page_number || 1,
                    likes: p.likes || 0,
                    trembles: p.trembles || 0,
                    comments: p.comments || 0,
                    createdAt: p.created_at,
                })),
            };
        });

        res.status(200).json({ success: true, data: enriched });
    } catch (error: any) {
        logger.error('Get my books error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to load books' });
    }
};

// @desc    Create a new book
// @route   POST /api/books
// @access  Private
export const createBook = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = req.user.id;
        const { title, emoji, description, isPublic = true } = req.body;
        if (!title || !String(title).trim()) {
            res.status(400).json({ success: false, error: 'Book title is required' });
            return;
        }
        const cleanTitle = String(title).trim();
        const slug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'book';

        const { data: created, error } = await insforge.database
            .from('books')
            .insert([{
                user_id: userId,
                title: cleanTitle,
                slug,
                emoji: emoji || '📖',
                description: description || '',
                is_public: Boolean(isPublic),
            }])
            .select();

        if (error) throw error;
        const book = Array.isArray(created) ? created[0] : created;

        res.status(201).json({
            success: true,
            data: {
                id: book.id,
                title: book.title,
                slug: book.slug,
                emoji: book.emoji,
                description: book.description,
                isPublic: book.is_public !== false,
                pageCount: 0,
                pages: [],
            },
        });
    } catch (error: any) {
        logger.error('Create book error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to create book' });
    }
};

// @desc    View another user's Frontpage & public books
// @route   GET /api/books/user/:userId
// @access  Private
export const getUserPublicBooks = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { userId } = req.params;
        const { data: user } = await insforge.database
            .from('users')
            .select('id, username, full_name, age, bio, interests, photos, profile_photo, display_book_id')
            .eq('id', userId)
            .single();

        if (!user) {
            res.status(404).json({ success: false, error: 'User not found' });
            return;
        }

        const books = await ensureDefaultBooks(userId);
        const publicBooks = books.filter((b: any) => b.is_public !== false);

        const { data: pages } = await insforge.database
            .from('glimpses')
            .select('*')
            .eq('user_id', userId)
            .eq('is_active', true)
            .order('created_at', { ascending: false });

        const publicPages = (pages || []).filter(
            (p: any) => p.is_public !== false && (Boolean(p.photo_url) || (Array.isArray(p.collage_photos) && p.collage_photos.length > 0))
        );
        const journal = publicBooks.find((b: any) => b.slug === 'journal');

        const enriched = publicBooks.map((book: any) => {
            const bookPages = publicPages.filter((p: any) => {
                if (p.book_id) return p.book_id === book.id;
                return journal && book.id === journal.id;
            });
            return {
                id: book.id,
                title: book.title,
                slug: book.slug,
                emoji: book.emoji || '📔',
                description: book.description || '',
                isPublic: true,
                isDisplayBook: book.id === (user.display_book_id || journal?.id),
                pageCount: bookPages.length,
                pages: bookPages.map((p: any) => ({
                    id: p.id,
                    photoUrl: p.photo_url,
                    collagePhotos: Array.isArray(p.collage_photos) ? p.collage_photos : [],
                    caption: p.caption || '',
                    mood: p.mood || 'vibing',
                    pageType: p.page_type || 'moment',
                    answers: Array.isArray(p.answers_json) ? p.answers_json : [],
                    isPublic: true,
                    pageNumber: p.page_number || 1,
                    likes: p.likes || 0,
                    trembles: p.trembles || 0,
                    comments: p.comments || 0,
                    createdAt: p.created_at,
                })),
            };
        });

        res.status(200).json({
            success: true,
            data: {
                frontpage: {
                    id: user.id,
                    username: user.username,
                    name: user.full_name || user.username,
                    age: user.age || 25,
                    bio: user.bio || '',
                    interests: Array.isArray(user.interests) ? user.interests : [],
                    photos: Array.isArray(user.photos) ? user.photos : [],
                    profilePhoto: user.profile_photo || null,
                    displayBookId: user.display_book_id || journal?.id || publicBooks[0]?.id || null,
                },
                books: enriched,
            },
        });
    } catch (error: any) {
        logger.error('Get user public books error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to load public books' });
    }
};
