import { Router } from 'express';

import { authorRouter } from './author-router.ts';
import { taskRouter } from './task-router.ts';

export const apiRouter = Router();
apiRouter.use('/tasks', taskRouter);
apiRouter.use('/author', authorRouter);
