import jwt from 'jsonwebtoken';
import { HttpError } from './errors.js';

export function requireAuth(secret) {
  return (req, res, next) => {
    try {
      const token = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '')?.[1];
      const { sub } = jwt.verify(token, secret, { algorithms: ['HS256'] });
      if (typeof sub !== 'string' || !/^[a-f\d]{24}$/.test(sub)) throw new Error();
      req.userId = sub;
    } catch {
      return next(new HttpError(401, 'Sign in to continue.'));
    }
    next();
  };
}
