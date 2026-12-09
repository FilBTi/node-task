/**
prestart — проверка конфигурации перед запуском сервера.

Не подключается к БД (её готовность видна по GET /health): падение
площадки или базы не должно мешать приложению подняться и сообщить,
что именно сломано. Проверяет только то, без чего сервер бесполезен.
*/
import 'dotenv/config';

import { getAuthor } from '../services/author-service.ts';

const problems: string[] = [];

if (!(process.env['DATABASE_URL'] ?? '').trim()) {
  problems.push('DATABASE_URL не задан');
}

const tokenCount = (process.env['API_TOKENS'] ?? '')
  .split(',')
  .map(token => token.trim())
  .filter(Boolean).length;
if (tokenCount === 0) {
  problems.push('API_TOKENS пуст — все /api/-запросы будут получать 401');
}

try {
  const author = getAuthor();
  console.log(`[prestart] автор: ${author.fullName} <${author.login}>`);
} catch (error) {
  problems.push(String((error as Error)?.message ?? error));
}

console.log(`[prestart] токенов настроено: ${tokenCount}`);

if (problems.length > 0) {
  console.error('[prestart] конфигурация неполная:');
  for (const problem of problems) {
    console.error(`  - ${problem}`);
  }
  process.exit(1);
}
