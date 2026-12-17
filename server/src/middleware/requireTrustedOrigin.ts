import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { HttpError } from '../utils/httpError';

export function requireTrustedOrigin(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const origin = req.get('Origin');
  if (!origin || !env.clientOrigins.includes(origin)) {
    return next(HttpError.forbidden('Request origin is not allowed'));
  }
  return next();
}
