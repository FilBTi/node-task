import { createHash, timingSafeEqual } from 'node:crypto';

import { unauthorized } from './http-error.ts';


function allowedTokens(): string[] {
  return (process.env['API_TOKENS'] ?? '')
    .split(',')
    .map(token => token.trim())
    .filter(token => token.length > 0);
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}


export function authenticate(header: unknown): string {
  if (typeof header !== 'string') {
    throw unauthorized();
  }

  const presented = /^Bearer +([^\s]+)$/i.exec(header.trim())?.[1];
  if (presented === undefined) {
    throw unauthorized();
  }

  const tokens = allowedTokens();
  if (tokens.length === 0) {
    throw unauthorized('токен не настроен на сервере');
  }

  const presentedDigest = digest(presented);
  let isMatched = false;
  for (const token of tokens) {
    if (timingSafeEqual(digest(token), presentedDigest)) {
      isMatched = true;
    }
  }
  if (!isMatched) {
    throw unauthorized();
  }

  return presented;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}
