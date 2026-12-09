import 'dotenv/config';

import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';

import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

function connectionString(): string {
  const url = (process.env['DATABASE_URL'] ?? '').trim();
  if (!url) {
    throw new Error('DATABASE_URL не задан — некуда подключаться к PostgreSQL');
  }
  return url;
}

export const database = postgres({
  contract,
  url: connectionString(),
});
