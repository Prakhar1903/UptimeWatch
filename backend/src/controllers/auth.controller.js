import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User } from '../models/user.js';
import { HttpError } from '../middleware/errors.js';

const credentials = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(8).refine((value) => Buffer.byteLength(value) <= 72, {
    message: 'Password must be at most 72 UTF-8 bytes.',
  }),
}).strict();
const unusedPasswordHash = bcrypt.hash('uptimewatch-invalid-account', 12);

function publicUser(user) {
  return { id: user.id, email: user.email };
}

export function authController({ jwtSecret, jwtExpiresIn }) {
  function session(user) {
    const token = jwt.sign({}, jwtSecret, {
      algorithm: 'HS256', subject: user.id, expiresIn: jwtExpiresIn,
    });
    return { token, user: publicUser(user) };
  }

  return {
    async signup(req, res) {
      const { email, password } = credentials.parse(req.body);
      const passwordHash = await bcrypt.hash(password, 12);
      try {
        res.status(201).json(session(await User.create({ email, passwordHash })));
      } catch (error) {
        if (error.code === 11000) throw new HttpError(409, 'Email is already registered.');
        throw error;
      }
    },
    async login(req, res) {
      const { email, password } = credentials.parse(req.body);
      const user = await User.findOne({ email }).select('+passwordHash');
      const matches = await bcrypt.compare(password, user?.passwordHash ?? await unusedPasswordHash);
      if (!user || !matches) throw new HttpError(401, 'Invalid email or password.');
      res.json(session(user));
    },
    async me(req, res) {
      const user = await User.findById(req.userId);
      if (!user) throw new HttpError(401, 'Sign in to continue.');
      res.json({ user: publicUser(user) });
    },
  };
}
