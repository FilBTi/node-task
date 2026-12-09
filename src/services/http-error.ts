import type { Response } from 'express';


export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export const badRequest = (message: string): HttpError =>
  new HttpError(400, message);
export const unauthorized = (
  message = 'неверный или отсутствующий токен',
): HttpError => new HttpError(401, message);
export const notFound = (message = 'дело не найдено'): HttpError =>
  new HttpError(404, message);
export const serviceUnavailable = (message = 'ошибка базы данных'): HttpError =>
  new HttpError(503, message);


function isDatabaseError(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name;
  return typeof name === 'string' && /^Sql\w*Error$/.test(name);
}


function isInfrastructureSqlState(error: unknown): boolean {
  const state = (error as { cause?: { code?: unknown } } | null)?.cause?.code;
  return typeof state === 'string' && /^(08|28|3D|42|53|57|58)/.test(state);
}

export function toErrorResponse(response: Response, error: unknown): void {
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: error.message });
    return;
  }

  if (isDatabaseError(error) || isInfrastructureSqlState(error)) {
    console.error('database error:', (error as Error)?.message);
    const failure = serviceUnavailable();
    response.status(failure.status).json({ error: failure.message });
    return;
  }

  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    response.status(status).json({ error: 'некорректный запрос' });
    return;
  }

  console.error('unexpected error:', error);
  response.status(500).json({ error: 'внутренняя ошибка сервера' });
}
