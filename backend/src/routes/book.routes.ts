import { Router } from 'express';
import { protect } from '../middleware/auth.middleware';
import { getMyBooks, createBook, getUserPublicBooks, setDisplayBook, lookupByIsbn } from '../controllers/book.controller';

const router = Router();
router.use(protect);

router.get('/my', getMyBooks);
router.post('/', createBook);
router.put('/display/:bookId', setDisplayBook);
router.get('/isbn/:isbn', lookupByIsbn);
router.get('/user/:userId', getUserPublicBooks);

export default router;
