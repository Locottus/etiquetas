'use strict';

const { Pool } = require('pg');
const { getPoolConfig } = require('./config');

const config = getPoolConfig();
const pool = config ? new Pool(config) : null;

module.exports = { pool };