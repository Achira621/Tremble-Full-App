import { Response } from 'express';
import { AuthRequest } from '../types';
import { insforge } from '../config/database';
import { logger } from '../utils/logger';

function formatMessage(row: any) {
    return {
        id: row.id,
        senderId: row.sender_id,
        receiverId: row.receiver_id,
        matchId: row.match_id || null,
        content: row.content,
        mediaUrl: row.media_url || null,
        isRead: Boolean(row.is_read),
        createdAt: row.created_at,
        updatedAt: row.updated_at || row.created_at,
    };
}

function formatUser(u: any) {
    const photos = Array.isArray(u.photos) ? u.photos : [];
    const firstPhoto = typeof photos[0] === 'string' ? photos[0] : photos[0]?.url;
    return {
        id: u.id,
        username: u.username,
        name: u.full_name || u.username,
        fullName: u.full_name || u.username,
        profile_photo: u.profile_photo || firstPhoto || null,
        photos,
        age: u.age || 25,
    };
}

// Helper: verify two users are accepted Partners (matches.status === 'matched')
async function arePartners(userA: string, userB: string): Promise<boolean> {
    const { data: m1 } = await insforge.database
        .from('matches')
        .select('id, status')
        .eq('user1_id', userA)
        .eq('user2_id', userB)
        .eq('status', 'matched')
        .single();
    if (m1) return true;

    const { data: m2 } = await insforge.database
        .from('matches')
        .select('id, status')
        .eq('user1_id', userB)
        .eq('user2_id', userA)
        .eq('status', 'matched')
        .single();
    return Boolean(m2);
}

// @desc    Get accepted Partners you can message (partner-only chat!)
// @route   GET /api/messages/people
// @access  Private
export const getPeople = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const myId = req.user.id;
        const { data: matchRows, error: mErr } = await insforge.database
            .from('matches')
            .select('user1_id, user2_id')
            .or(`user1_id.eq.${myId},user2_id.eq.${myId}`)
            .eq('status', 'matched');

        if (mErr) throw mErr;

        const partnerIds = Array.from(
            new Set(
                (matchRows || [])
                    .map((m: any) => (m.user1_id === myId ? m.user2_id : m.user1_id))
                    .filter(Boolean)
            )
        );

        if (partnerIds.length === 0) {
            res.status(200).json({ success: true, data: [] });
            return;
        }

        const { data: users, error } = await insforge.database
            .from('users')
            .select('id, username, full_name, profile_photo, photos, age')
            .in('id', partnerIds);

        if (error) throw error;

        res.status(200).json({
            success: true,
            data: (users || []).map(formatUser),
        });
    } catch (error: any) {
        logger.error('Get message partners error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to load partners' });
    }
};

// @desc    Get conversations list (last message + unread count per user)
// @route   GET /api/messages/conversations
// @access  Private
export const getConversations = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const myId = req.user.id;
        const { data: rows, error } = await insforge.database
            .from('messages')
            .select('*')
            .or(`sender_id.eq.${myId},receiver_id.eq.${myId}`)
            .order('created_at', { ascending: false })
            .limit(500);

        if (error) throw error;

        const convMap = new Map<string, { otherUserId: string; lastMessage: any; unreadCount: number }>();
        for (const r of rows || []) {
            const otherId = r.sender_id === myId ? r.receiver_id : r.sender_id;
            if (!otherId) continue;
            const existing = convMap.get(otherId);
            const isUnread = r.receiver_id === myId && !r.is_read;
            if (!existing) {
                convMap.set(otherId, {
                    otherUserId: otherId,
                    lastMessage: formatMessage(r),
                    unreadCount: isUnread ? 1 : 0,
                });
            } else if (isUnread) {
                existing.unreadCount += 1;
            }
        }

        const otherIds = Array.from(convMap.keys());
        let userMap = new Map<string, any>();
        if (otherIds.length > 0) {
            const { data: users, error: uErr } = await insforge.database
                .from('users')
                .select('id, username, full_name, profile_photo, photos, age')
                .in('id', otherIds);
            if (!uErr && users) {
                userMap = new Map(users.map((u: any) => [u.id, formatUser(u)]));
            }
        }

        const conversations = Array.from(convMap.values())
            .map((c) => ({
                otherUser: userMap.get(c.otherUserId) || { id: c.otherUserId, name: 'User', username: 'user' },
                lastMessage: c.lastMessage,
                unreadCount: c.unreadCount,
            }))
            .filter((c) => Boolean(c.otherUser));

        res.status(200).json({ success: true, data: conversations });
    } catch (error: any) {
        logger.error('Get conversations error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to load conversations' });
    }
};

// @desc    Get message history with another user (and mark incoming as read + return typing indicator)
// @route   GET /api/messages/:otherUserId
// @access  Private
export const getMessagesWithUser = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const myId = req.user.id;
        const { otherUserId } = req.params;

        const { data: rows, error } = await insforge.database
            .from('messages')
            .select('*')
            .or(`sender_id.eq.${myId},receiver_id.eq.${myId}`)
            .order('created_at', { ascending: true })
            .limit(2000);

        if (error) throw error;

        const thread = (rows || []).filter(
            (m: any) =>
                (m.sender_id === myId && m.receiver_id === otherUserId) ||
                (m.sender_id === otherUserId && m.receiver_id === myId)
        );

        // Mark incoming unread messages as read
        const unreadIds = thread
            .filter((m: any) => m.receiver_id === myId && !m.is_read)
            .map((m: any) => m.id);
        if (unreadIds.length > 0) {
            await insforge.database
                .from('messages')
                .update({ is_read: true })
                .in('id', unreadIds);
        }

        // Check if the other user is actively typing (updated within last 5 seconds)
        let otherUserTyping = false;
        try {
            const { data: typingRow } = await insforge.database
                .from('typing_status')
                .select('updated_at')
                .eq('sender_id', otherUserId)
                .eq('receiver_id', myId)
                .single();
            if (typingRow && typingRow.updated_at) {
                const ageMs = Date.now() - new Date(typingRow.updated_at).getTime();
                otherUserTyping = ageMs >= 0 && ageMs < 5000;
            }
        } catch {
            otherUserTyping = false;
        }

        res.status(200).json({
            success: true,
            data: thread.map(formatMessage),
            otherUserTyping,
            totalCount: thread.length,
        });
    } catch (error: any) {
        logger.error('Get messages error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to load messages' });
    }
};

// @desc    Update typing status (upsert timestamp so serverless polling sees live typing)
// @route   POST /api/messages/typing
// @access  Private
export const setTypingStatus = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const senderId = req.user.id;
        const { receiverId, isTyping = true } = req.body;
        if (!receiverId) {
            res.status(400).json({ success: false, error: 'receiverId is required' });
            return;
        }

        if (!isTyping) {
            await insforge.database
                .from('typing_status')
                .delete()
                .eq('sender_id', senderId)
                .eq('receiver_id', receiverId);
            res.status(200).json({ success: true });
            return;
        }

        const now = new Date().toISOString();
        const { data: existing } = await insforge.database
            .from('typing_status')
            .select('sender_id')
            .eq('sender_id', senderId)
            .eq('receiver_id', receiverId)
            .single();

        if (existing) {
            await insforge.database
                .from('typing_status')
                .update({ updated_at: now })
                .eq('sender_id', senderId)
                .eq('receiver_id', receiverId);
        } else {
            await insforge.database
                .from('typing_status')
                .insert([{ sender_id: senderId, receiver_id: receiverId, updated_at: now }]);
        }

        res.status(200).json({ success: true });
    } catch (error: any) {
        // Non-fatal: typing indicator should never break chat
        res.status(200).json({ success: false });
    }
};

// @desc    Send a message to another user
// @route   POST /api/messages/send
// @access  Private
export const sendMessage = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const senderId = req.user.id;
        const { receiverId, content, mediaUrl } = req.body;

        if (!receiverId || (!content || !String(content).trim())) {
            res.status(400).json({ success: false, error: 'receiverId and content are required' });
            return;
        }

        // Only accepted Partners can send messages to each other
        const partnerOk = await arePartners(senderId, receiverId);
        if (!partnerOk) {
            res.status(403).json({
                success: false,
                error: 'You can only message accepted partners. Send a paper plane first.',
            });
            return;
        }

        const { data: inserted, error } = await insforge.database
            .from('messages')
            .insert([
                {
                    sender_id: senderId,
                    receiver_id: receiverId,
                    content: String(content).trim(),
                    media_url: mediaUrl || null,
                    is_read: false,
                },
            ])
            .select();

        if (error) throw error;
        const saved = Array.isArray(inserted) ? inserted[0] : inserted;

        res.status(201).json({
            success: true,
            data: formatMessage(saved),
        });
    } catch (error: any) {
        logger.error('Send message error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to send message' });
    }
};

// @desc    Mark a single message as read
// @route   PUT /api/messages/:messageId/read
// @access  Private
export const markAsRead = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const myId = req.user.id;
        const { messageId } = req.params;

        const { error } = await insforge.database
            .from('messages')
            .update({ is_read: true })
            .eq('id', messageId)
            .eq('receiver_id', myId);

        if (error) throw error;

        res.status(200).json({ success: true });
    } catch (error: any) {
        logger.error('Mark read error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to mark message as read' });
    }
};
