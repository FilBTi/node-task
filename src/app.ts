import express, {
  type ErrorRequestHandler,
  type Request,
  type Response,
} from 'express';

import { apiRouter } from './controllers/controller.ts';
import { database } from './prisma/database.ts';
import { getAuthor } from './services/author-service.ts';

function loginHandler(request: Request, response: Response): void {
  let login: string;
  try {
    login = getAuthor().login;
  } catch (error) {
    console.error('login endpoint error:', error);
    response
      .status(503)
      .type('text/plain; charset=utf-8')
      .send('конфигурация автора недоступна');
    return;
  }
  response.status(200).type('text/plain; charset=utf-8').send(login);
}

async function healthHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const startedAt = Date.now();
  try {
    await database.orm.public.Task.all();
    response
      .status(200)
      .json({ status: 'ok', db: 'up', latencyMs: Date.now() - startedAt });
  } catch (error) {
    console.error('health check failed:', (error as Error)?.message ?? error);
    response.status(503).json({ status: 'error', db: 'down' });
  }
}

const errorHandler: ErrorRequestHandler = (error, request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  const status = typeof error?.status === 'number' ? error.status : 500;
  if (status >= 400 && status < 500) {
    response.status(status).json({ error: 'некорректный запрос' });
    return;
  }
  console.error('unhandled error:', error);
  response.status(500).json({ error: 'внутренняя ошибка сервера' });
};

function buildApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(express.json({ limit: '64kb' }));

  app.get('/', loginHandler);
  app.get('/login', loginHandler);
  app.get('/login/', loginHandler);
  app.get('/health', healthHandler);

  app.use('/api', apiRouter);

  app.use('/api', (request, response) => {
    response.status(404).json({ error: 'маршрут не найден' });
  });

  app.use(errorHandler);

  return app;
}

export { buildApp };
