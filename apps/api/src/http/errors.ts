import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import type { Logger } from 'pino';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export function errors(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, _next) => {
    let problem = new HttpError(500, 'INTERNAL_ERROR');
    if (error instanceof HttpError) problem = error;
    else if (error instanceof ZodError) problem = new HttpError(400, 'INVALID_INPUT');
    else if (error instanceof Error && 'type' in error) {
      if (error.type === 'entity.too.large') problem = new HttpError(413, 'BODY_TOO_LARGE');
      if (error.type === 'entity.parse.failed') problem = new HttpError(400, 'INVALID_JSON');
      if (error.type === 'encoding.unsupported' || error.type === 'charset.unsupported')
        problem = new HttpError(415, 'UNSUPPORTED_ENCODING');
    }
    const requestId = res.getHeader('X-Request-Id');
    if (problem.status >= 500) logger.error({ requestId, code: problem.code }, 'Request failed');
    res.status(problem.status).json({ error: { code: problem.code, requestId } });
  };
}
