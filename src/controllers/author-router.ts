import { type Response, Router } from 'express';

import { getAuthor } from '../services/author-service.ts';
import { HttpError } from '../services/http-error.ts';

const router = Router();

function fail(response: Response, error: unknown): void {
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  console.error('author api error:', error);
  response.status(503).json({ error: 'сведения об авторе недоступны' });
}

/**
GET /api/author/ — сведения об авторе из конфигурации профиля Moodle.
*/
router.get('/', (_request, response) => {
  try {
    const author = getAuthor();
    response
      .status(200)
      .json({ login: author.login, fullName: author.fullName });
  } catch (error) {
    fail(response, error);
  }
});

export { router as authorRouter };
