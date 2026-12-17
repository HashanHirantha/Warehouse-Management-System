import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createUserSchema, loginSchema, type UserRole } from '@basilur/shared';
import { prisma } from '../../db/prisma.js';
import { requireAuth, requireRole, signToken } from '../../middleware/auth.js';
import { AppError, asyncHandler } from '../../middleware/errorHandler.js';

export const authRouter = Router();

authRouter.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { username: body.username.toLowerCase() },
    });
    if (!user || !user.isActive) {
      throw new AppError(401, 'Invalid username or PIN', 'INVALID_CREDENTIALS');
    }
    const ok = await bcrypt.compare(body.pin, user.pinHash);
    if (!ok) {
      throw new AppError(401, 'Invalid username or PIN', 'INVALID_CREDENTIALS');
    }

    const authUser = {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role as UserRole,
    };
    const token = signToken(authUser);
    res.json({ accessToken: token, user: authUser });
  }),
);

authRouter.get(
  '/auth/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  }),
);

authRouter.get(
  '/users',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({
      select: { id: true, username: true, fullName: true, role: true, isActive: true, createdAt: true },
      orderBy: { username: 'asc' },
    });
    res.json({ users });
  }),
);

authRouter.post(
  '/users',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const body = createUserSchema.parse(req.body);
    const pinHash = await bcrypt.hash(body.pin, 10);
    const created = await prisma.user.create({
      data: {
        username: body.username,
        fullName: body.fullName,
        pinHash,
        role: body.role,
      },
      select: { id: true, username: true, fullName: true, role: true, isActive: true },
    });
    res.status(201).json({ user: created });
  }),
);
