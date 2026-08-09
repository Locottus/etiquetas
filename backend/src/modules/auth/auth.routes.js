const express = require('express');
const { z } = require('zod');

const { authenticateUser, createUser } = require('./auth.service');
const { authenticateJwt } = require('../../middlewares/auth.middleware');

const authRouter = express.Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

const createUserSchema = z.object({
  usuario: z.string().min(3),
  password: z.string().min(8),
  tipoUsuarioDescripcion: z.string().min(3),
  activo: z.boolean().optional(),
  esAdministrador: z.boolean().optional()
});

authRouter.post('/login', async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid login payload',
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message
        }))
      },
      requestId: req.requestId
    });
  }

  try {
    const { email, password } = parsed.data;
    const loginResult = await authenticateUser(email, password);

    if (!loginResult) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'AUTH_INVALID_CREDENTIALS',
          message: 'Invalid credentials'
        },
        requestId: req.requestId
      });
    }

    return res.json({
      success: true,
      data: loginResult,
      requestId: req.requestId
    });
  } catch (error) {
    return next(error);
  }
});

authRouter.post('/users', authenticateJwt, async (req, res, next) => {
  const parsed = createUserSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid create user payload',
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message
        }))
      },
      requestId: req.requestId
    });
  }

  try {
    const payload = {
      ...parsed.data,
      esAdministrador: parsed.data.esAdministrador ?? false
    };

    const created = await createUser(payload);
    return res.status(201).json({
      success: true,
      data: created,
      requestId: req.requestId
    });
  } catch (error) {
    const message = error.message || 'Unable to create user';
    const statusCode = message === 'User already exists' ? 409 : 400;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: statusCode === 409 ? 'USER_ALREADY_EXISTS' : 'USER_CREATE_FAILED',
        message
      },
      requestId: req.requestId
    });
  }
});

module.exports = { authRouter };