import { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const metrics = {
  requestsTotal: 0,
  errorsTotal: 0,
  holdsCreated: 0,
  reservationsConfirmed: 0,
  reservationsCancelled: 0,
};

export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const requestId = (req.headers['x-request-id'] as string) || crypto.randomUUID();
  (req as any).requestId = requestId;
  res.setHeader('x-request-id', requestId);

  const startedAt = Date.now();
  metrics.requestsTotal += 1;

  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    const logEntry = {
      timestamp: new Date().toISOString(),
      level: res.statusCode >= 500 ? 'error' : 'info',
      requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs,
    };
    console.log(JSON.stringify(logEntry));
  });

  next();
}

export function errorHandlerMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = (req as any).requestId || 'unknown';
  metrics.errorsTotal += 1;

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId,
      },
    });
    return;
  }

  // Never expose stack traces or raw DB/internal errors to end users
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      requestId,
      message: err instanceof Error ? err.message : 'Unknown internal error',
    })
  );

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred. Please try again later.',
      requestId,
    },
  });
}
