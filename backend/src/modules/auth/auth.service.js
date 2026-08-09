const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const { findUserByEmail, findTipoUsuarioIdByDescription, createUserRecord } = require('./auth.repository');

function isUserOutsideValidityWindow(user, now) {
  if (user.fecha_inicio && now < new Date(user.fecha_inicio)) {
    return true;
  }

  if (user.fecha_expiracion && now > new Date(user.fecha_expiracion)) {
    return true;
  }

  return false;
}

async function authenticateUser(email, password) {
  const user = await findUserByEmail(email);
  const now = new Date();

  if (!user || !user.activo || isUserOutsideValidityWindow(user, now)) {
    return null;
  }

  const passwordMatches = await bcrypt.compare(password, user.clave);
  if (!passwordMatches) {
    return null;
  }

  const token = jwt.sign(
    {
      sub: user.id,
      usuario: user.usuario,
      tipo_usuario: user.tipo_usuario_descripcion,
      tipo_usuario_id: user.tipo_usuario_id,
      es_administrador: user.es_administrador
    },
    process.env.JWT_SECRET || 'development-only-secret-change-me',
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '1h',
      issuer: 'esl-portal'
    }
  );

  return {
    token,
    user: {
      id: user.id,
      usuario: user.usuario,
      tipoUsuarioId: user.tipo_usuario_id,
      tipoUsuarioDescripcion: user.tipo_usuario_descripcion,
      activo: user.activo,
      esAdministrador: user.es_administrador,
      fechaInicio: user.fecha_inicio,
      fechaExpiracion: user.fecha_expiracion
    }
  };
}

async function createUser({ usuario, password, tipoUsuarioDescripcion, activo = true, esAdministrador = false }) {
  const normalizedUsuario = usuario.trim().toLowerCase();
  const existingUser = await findUserByEmail(normalizedUsuario);
  if (existingUser) {
    throw new Error('User already exists');
  }

  const tipoUsuarioId = await findTipoUsuarioIdByDescription(tipoUsuarioDescripcion);
  if (!tipoUsuarioId) {
    throw new Error(`Tipo usuario not found: ${tipoUsuarioDescripcion}`);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const created = await createUserRecord({
    usuario: normalizedUsuario,
    passwordHash,
    tipoUsuarioId,
    activo,
    esAdministrador
  });

  return {
    id: created.id,
    usuario: created.usuario,
    activo: created.activo,
    esAdministrador: created.es_administrador
  };
}

module.exports = { authenticateUser, createUser };