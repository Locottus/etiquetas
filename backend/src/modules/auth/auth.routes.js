const express = require('express');
const { z } = require('zod');

const { authenticateUser } = require('./auth.service');

const authRouter = express.Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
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

module.exports = { authRouter };