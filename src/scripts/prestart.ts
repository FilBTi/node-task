/**
prestart — проверка конфигурации перед запуском сервера.

Не подключается к БД (её готовность видна по GET /health): падение
площадки или базы не должно мешать приложению подняться и сообщить,
что именно сломано. Проверяет только то, без чего сервер бесполезен.
*/
import 'dotenv/config';

import { getAuthor } from '../services/author-service.ts';

const problems: string[] = [];


let databaseUrl = (process.env['DATABASE_URL'] ?? '').trim();
if (databaseUrl.length >= 2 && (databaseUrl[0] === '"' || databaseUrl[0] === "'") && databaseUrl.at(-1) === databaseUrl[0]) {
  databaseUrl = databaseUrl.slice(1, -1).trim();
}
if (!databaseUrl) {
  problems.push('DATABASE_URL не задан');
} else if (!/^postgres(ql)?:\/\//i.test(databaseUrl)) {
  problems.push(
    `DATABASE_URL не похож на строку подключения: значение начинается с «${databaseUrl.slice(0, 24)}…», а нужно postgresql://… (в Environment должна лежать сама строка, а не ссылка на переменную)`,
  );
} else {
  try {
    const parsed = new URL(databaseUrl);
    if (!parsed.password) {
      problems.push('DATABASE_URL без пароля пользователя БД');
    }
    console.log(
      `[prestart] БД: ${parsed.hostname}:${parsed.port || 5432}${parsed.pathname} sslmode=${parsed.searchParams.get('sslmode') ?? '—'}`,
    );
  } catch {
    problems.push(
      'DATABASE_URL не разбирается как URL: вероятно, спецсимволы в пароле (@, /, :, #) не закодированы',
    );
  }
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
