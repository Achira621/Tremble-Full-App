import { Router } from 'express';
import * as glimpseController from '../controllers/glimpses.controller';
import { protect } from '../middleware/auth.middleware';
import { upload } from '../middleware/upload.middleware';

const router = Router();

// Apply auth middleware to all routes
router.use(protect);

router.post('/', upload.single('photo'), glimpseController.createGlimpse);
router.get('/feed', glimpseController.getFeed);
router.get('/friends-feed', glimpseController.getFriendsFeed);
router.get('/my', glimpseController.getMyGlimpses);

router.post('/:id/view', glimpseController.recordView);
router.post('/:id/like', glimpseController.likeGlimpse);
router.post('/:id/tremble', glimpseController.trembleGlimpse);
router.post('/:id/resonate', glimpseController.resonateGlimpse);
router.patch('/:id/visibility', glimpseController.toggleVisibility);
router.get('/:id/comments', glimpseController.getGlimpseComments);
router.post('/:id/comment', glimpseController.commentGlimpse);

export default router;
