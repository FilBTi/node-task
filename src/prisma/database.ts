import 'dotenv/config';

import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';

import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

/**
 * Читает DATABASE_URL и превращает ошибки конфигурации в понятное сообщение до
 * вызова драйвера: пустая строка, имя-ссылка вместо адреса (например, копия из
 * интерфейса хостинга), незакавыченный пароль и т.п.
 */
function connectionString(): string {



  const raw = (process.env['DATABASE_URL'] ?? '').trim();
  if (!raw) {
    throw new Error(
      'DATABASE_URL пуст: задайте строку подключения PostgreSQL (Session pooler, порт 5432) в переменных окружения',
    );
  }

  // Частая ошибка: в значение попала ссылка вида ${{ PgSQL.DATABASE_URL }}
  // или имя другой переменной, а не сама строка подключения.
  if (!/^postgres(ql)?:\/\//i.test(raw)) {
    throw new Error(
      `DATABASE_URL не похож на строку подключения (ожидается postgresql://…, а получено: ${raw.slice(0, 24)}…). Проверьте, что в Environment лежит сам адрес, а не ссылка/имя переменной`,
    );
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(
      `DATABASE_URL не разбирается как URL: похоже, спецсимволы в пароле (@, /, :, #) не закодированы. Пример: postgresql://user:pa%40ss@host:5432/db?sslmode=require. Первые символы значения: ${raw.slice(0, 30)}…`,
    );
  }
  if (url.password === '') {
    throw new Error('DATABASE_URL без пароля пользователя БД (user:пароль@host)');
  }
  return raw;
}

export const database = postgres({
  contract,
  url: connectionString(),
});
