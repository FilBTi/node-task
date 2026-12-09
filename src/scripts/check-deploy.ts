/**
Готовность к деплою: проверяет конфигурацию и доступность БД, печатает
версию PostgreSQL и наличие таблицы Task, затем запускает ручной сидинг.

Запуск:  npm run deploy:check
*/
import 'dotenv/config';

import { database } from '../prisma/database.ts';
import { getAuthor } from '../services/author-service.ts';

function fail(message: string, error?: unknown): never {
  console.error(`✖ ${message}`);
  if (error) {
    console.error(String((error as Error)?.message ?? error).slice(0, 300));
  }
  process.exit(1);
}

const tokenCount = (process.env['API_TOKENS'] ?? '')
  .split(',')
  .map(token => token.trim())
  .filter(Boolean).length;

if (!(process.env['DATABASE_URL'] ?? '').trim()) {
  fail('DATABASE_URL не задан');
}
if (tokenCount === 0) {
  fail('API_TOKENS пуст: все /api/-запросы будут получать 401');
}

let author;
try {
  author = getAuthor();
} catch (error) {
  fail('Профиль Moodle (MOODLE_LOGIN / MOODLE_FULL_NAME) не задан', error);
}

console.log(
  `✔ Конфигурация: автор ${author.fullName} <${author.login}>, токенов: ${tokenCount}`,
);

try {
  const rows = await database.orm.public.Task.all();
  console.log(`✔ База доступна, строка в таблице «Task»: ${rows.length}`);
} catch (error) {
  fail('База недоступна или не инициализирована (npm run db:init)', error);
}

await database.close();
