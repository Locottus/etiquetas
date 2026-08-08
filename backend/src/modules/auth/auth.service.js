const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const { findUserByEmail } = require('./auth.repository');

async function authenticateUser(email, password) {
  const user = await findUserByEmail(email);

  if (!user || !user.is_active) {
    return null;
  }

  const passwordMatches = await bcrypt.compare(password, user.password_hash);
  if (!passwordMatches) {
    return null;
  }

  const token = jwt.sign(
    {
      sub: user.id,
      email: user.email,
      roles: user.roles
    },
    process.env.JWT_SECRET || 'development-only-secret-change-me',
    { expiresIn: '1h', issuer: 'esl-portal' }
  );

  return {
    token,
    user: {
      id: user.id,
      name: user.full_name,
      email: user.email,
      roles: user.roles
    }
  };
}

module.exports = { authenticateUser };