import { Router } from 'express';
import { protect } from '../middleware/auth.middleware';
import { getMyBooks, createBook, getUserPublicBooks } from '../controllers/book.controller';

const router = Router();
router.use(protect);

router.get('/my', getMyBooks);
router.post('/', createBook);
router.get('/user/:userId', getUserPublicBooks);

export default router;
