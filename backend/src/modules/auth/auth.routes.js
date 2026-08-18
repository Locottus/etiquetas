const express = require('express');
const { z } = require('zod');

const { authenticateUser, getUserProfile, createUser, changeUserPassword, updateUser, listUsers, listTipoUsuarios } = require('./auth.service');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');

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
  esAdministrador: z.boolean().optional(),
  empresaId: z.string().uuid().nullable().optional()
});

authRouter.get('/me', authenticateJwt, async (req, res, next) => {
  try {
    const profile = await getUserProfile(req.user?.sub);

    if (!profile) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'Authenticated user profile not found' },
        requestId: req.requestId
      });
    }

    return res.json({ success: true, data: profile, requestId: req.requestId });
  } catch (error) { return next(error); }
});

authRouter.get('/tipo-usuarios', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    return res.json({ success: true, data: await listTipoUsuarios(), requestId: req.requestId });
  } catch (error) { return next(error); }
});

authRouter.get('/users', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    return res.json({ success: true, data: await listUsers(empresaId), requestId: req.requestId });
  } catch (error) { return next(error); }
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

authRouter.post('/users', authenticateJwt, requireAdmin, async (req, res, next) => {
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

const changePasswordSchema = z.object({
  newPassword: z.string().min(8)
});

const updateUserSchema = z.object({
  activo: z.boolean().optional(),
  esAdministrador: z.boolean().optional(),
  tipoUsuarioDescripcion: z.string().min(3).optional(),
  empresaId: z.string().uuid().nullable().optional(),
  fechaInicio: z.string().datetime({ offset: true }).nullable().optional(),
  fechaExpiracion: z.string().datetime({ offset: true }).nullable().optional()
}).refine((d) => Object.keys(d).length > 0, { message: 'At least one field is required' });

// Admin resets any user's password
authRouter.patch('/users/:id/password', authenticateJwt, requireAdmin, async (req, res, next) => {
  const parsed = changePasswordSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid payload',
        details: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }))
      },
      requestId: req.requestId
    });
  }

  try {
    await changeUserPassword(req.params.id, parsed.data.newPassword);
    return res.json({ success: true, requestId: req.requestId });
  } catch (error) {
    const statusCode = error.message === 'User not found' ? 404 : 400;
    return res.status(statusCode).json({
      success: false,
      error: { code: statusCode === 404 ? 'USER_NOT_FOUND' : 'PASSWORD_CHANGE_FAILED', message: error.message },
      requestId: req.requestId
    });
  }
});

// Update general user data
authRouter.patch('/users/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  const parsed = updateUserSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid payload',
        details: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }))
      },
      requestId: req.requestId
    });
  }

  try {
    const updated = await updateUser(req.params.id, { ...parsed.data });
    return res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (error) {
    const statusCode = error.message === 'User not found' ? 404 : 400;
    return res.status(statusCode).json({
      success: false,
      error: { code: statusCode === 404 ? 'USER_NOT_FOUND' : 'USER_UPDATE_FAILED', message: error.message },
      requestId: req.requestId
    });
  }
});

module.exports = { authRouter };