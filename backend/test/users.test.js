const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { createUser } = require('../src/modules/auth/auth.service');
const { query } = require('../src/config/database');

test('createUser creates a new user', async (t) => {
  const username = `tester_${Date.now()}`;

  try {
    await query('SELECT 1');
  } catch (error) {
    t.skip();
    return;
  }

  const created = await createUser({
    usuario: username,
    password: 'Password123!',
    tipoUsuarioDescripcion: 'operador'
  });

  assert.ok(created);
  assert.equal(created.usuario, username);
  assert.equal(created.activo, true);
  assert.equal(created.esAdministrador, false);
});
