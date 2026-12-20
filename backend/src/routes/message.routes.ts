import { Router } from 'express';
import { protect } from '../middleware/auth.middleware';
import {
    getPeople,
    getConversations,
    getMessagesWithUser,
    sendMessage,
    markAsRead,
    setTypingStatus,
} from '../controllers/message.controller';

const router = Router();

router.use(protect);

router.get('/people', getPeople);
router.get('/conversations', getConversations);
router.post('/send', sendMessage);
router.post('/typing', setTypingStatus);
router.put('/:messageId/read', markAsRead);
router.get('/:otherUserId', getMessagesWithUser);

export default router;
