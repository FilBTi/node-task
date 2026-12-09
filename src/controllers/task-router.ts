import { type Request, type Response, Router } from 'express';

import { authenticate, isUuid } from '../services/auth.ts';
import { getAuthor } from '../services/author-service.ts';
import {
  badRequest,
  notFound,
  toErrorResponse,
} from '../services/http-error.ts';
import {
  createTask,
  deleteTask,
  getTask,
  listTasks,
  toDto,
  updateTask,
} from '../services/task-service.ts';

const TITLE_MAX = 200;
const RUN_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/**
Тело запроса обязано быть JSON-объектом, а не массивом, строкой или null.
*/
function readBodyObject(request: Request): Record<string, unknown> {
  const body: unknown = request.body;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw badRequest('тело запроса должно быть JSON-объектом');
  }
  return body as Record<string, unknown>;
}

function assertOnlyFields(
  body: Record<string, unknown>,
  allowed: readonly string[],
): void {
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) {
      throw badRequest(`неизвестное поле: ${key}`);
    }
  }
}

function parseTitle(value: unknown): string {
  if (typeof value !== 'string') {
    throw badRequest('title должен быть строкой');
  }
  const title = value.trim();
  if (title.length === 0 || title.length > TITLE_MAX) {
    throw badRequest(`title должен содержать от 1 до ${TITLE_MAX} символов`);
  }
  return title;
}

function parseRunId(value: unknown): string {
  if (typeof value !== 'string' || !RUN_ID_RE.test(value)) {
    throw badRequest(
      'runId должен содержать от 1 до 64 символов A-Z, a-z, 0-9, «_», «-»',
    );
  }
  return value;
}

function isDone(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw badRequest('done должен быть boolean');
  }
  return value;
}

/**
id дела в URL — UUID; всё остальное → 400.
*/
function parseTaskId(raw: unknown): string {
  if (typeof raw !== 'string' || !isUuid(raw)) {
    throw badRequest('неверный UUID дела');
  }
  return raw;
}

/**
На каждое /api/-обращение — проверка токена. Автор (ownerLogin) берётся
из конфигурации профиля Moodle, а не из заголовка или тела запроса.
*/
function requireOwner(request: Request): string {
  authenticate(request.get('authorization'));
  return getAuthor().login;
}

async function handle(
  response: Response,
  handler: () => Promise<void>,
): Promise<void> {
  try {
    await handler();
  } catch (error) {
    toErrorResponse(response, error);
  }
}

const router = Router();

router.post('/', (request, response) =>
  handle(response, async () => {
    const ownerLogin = requireOwner(request);
    const body = readBodyObject(request);
    assertOnlyFields(body, ['title', 'runId']);
    if (!('title' in body) || !('runId' in body)) {
      throw badRequest('поля title и runId обязательны');
    }
    const task = await createTask({
      title: parseTitle(body['title']),
      runId: parseRunId(body['runId']),
      ownerLogin,
    });
    response.status(201).json(toDto(task));
  }),
);

router.get('/', (request, response) =>
  handle(response, async () => {
    const ownerLogin = requireOwner(request);
    const runId = request.query['runId'];
    if (runId !== undefined && typeof runId !== 'string') {
      throw badRequest('runId должен быть строкой');
    }
    const rows = await listTasks(
      ownerLogin,
      runId === undefined ? undefined : parseRunId(runId),
    );
    response.status(200).json(rows.map(row => toDto(row)));
  }),
);

router.get('/:id', (request, response) =>
  handle(response, async () => {
    requireOwner(request);
    const task = await getTask(parseTaskId(request.params['id']));
    if (task === null) {
      throw notFound();
    }
    response.status(200).json(toDto(task));
  }),
);

router.patch('/:id', (request, response) =>
  handle(response, async () => {
    requireOwner(request);
    const taskId = parseTaskId(request.params['id']);
    const body = readBodyObject(request);
    assertOnlyFields(body, ['title', 'done']);
    const patch: { title?: string; done?: boolean } = {};
    if ('title' in body) {
      patch.title = parseTitle(body['title']);
    }
    if ('done' in body) {
      patch.done = isDone(body['done']);
    }
    if (patch.title === undefined && patch.done === undefined) {
      throw badRequest('нужно передать хотя бы одно из полей title или done');
    }
    const task = await updateTask(taskId, patch);
    if (task === null) {
      throw notFound();
    }
    response.status(200).json(toDto(task));
  }),
);

router.delete('/:id', (request, response) =>
  handle(response, async () => {
    requireOwner(request);
    const task = await deleteTask(parseTaskId(request.params['id']));
    if (task === null) {
      throw notFound();
    }
    response.status(204).end();
  }),
);

export { router as taskRouter };
