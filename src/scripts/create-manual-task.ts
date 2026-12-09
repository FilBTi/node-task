/**
Ручное создание в БД через приложение (ORM Prisma 8) дела
«Итоговая работа 24.10.2026: <логин Moodle>» с runId="manual".

Запуск:  npm run seed:manual
Идемпотентно: повторный запуск не создаёт дубликат.
*/
import 'dotenv/config';

import { database } from '../prisma/database.ts';
import { getAuthor } from '../services/author-service.ts';
import { ensureManualTask } from '../services/task-service.ts';

const RUN_ID = 'manual';
const titleFor = (login: string) => `Итоговая работа 24.10.2026: ${login}`;

try {
  const author = getAuthor();
  const { task, created } = await ensureManualTask(
    author.login,
    titleFor(author.login),
    RUN_ID,
  );

  console.log(created ? 'Создано дело:' : 'Дело уже существует:');
  console.log({
    id: task.id,
    ownerLogin: task.ownerLogin,
    title: task.title,
    done: task.done,
    runId: task.runId,
    createdAt: task.createdAt.toISOString(),
  });
} catch (error) {
  console.error('Не удалось создать дело:', error);
  process.exitCode = 1;
} finally {
  await database.close();
}
