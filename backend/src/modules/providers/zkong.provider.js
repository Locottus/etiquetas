const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

class ZkongProvider {
  constructor(config, runner = null) {
    this.config = config;
    this.runner = runner || ((command, args) => spawnSync(command, args, { encoding: 'utf8' }));
    this.baseUrl = (config.baseUrl || process.env.ZKONG_BASE_URL || 'https://esl-eu.zkong.com').replace(/\/+$/, '');
    this.language = config.language || process.env.ZKONG_LANGUAGE || 'en';
    this.account = config.account || process.env.ZKONG_ACCOUNT || '';
    this.password = config.password || process.env.ZKONG_PASSWORD || '';
  }

  buildPythonCandidates() {
    const configured = (process.env.PYTHON_BIN || '').trim();
    const defaults = [
      'python',
      'python3',
      'py',
      'C:/Users/herli/AppData/Local/Python/pythoncore-3.14-64/python.exe'
    ];

    const merged = configured ? [configured, ...defaults] : defaults;
    return Array.from(new Set(merged.filter(Boolean)));
  }

  runAuthenticationScript(command, args) {
    const result = this.runner(command, args);

    if (result?.error) {
      const error = new Error(result.error.message || 'Unable to execute Python runtime');
      error.code = result.error.code || 'PYTHON_EXECUTION_ERROR';
      throw error;
    }

    if (result?.status !== 0) {
      const stderr = String(result?.stderr || '').trim();
      throw new Error(stderr || 'Unable to authenticate with ZKONG');
    }

    return result;
  }

  buildScriptPathCandidates() {
    const configured = (process.env.ZKONG_ENCRYPT_SCRIPT || '').trim();

    const candidates = [
      configured,
      path.resolve(__dirname, '../../../encriptar/encrypt.py'),
      path.resolve(__dirname, '../../../../encriptar/encrypt.py'),
      path.resolve(process.cwd(), 'encriptar/encrypt.py'),
      path.resolve(process.cwd(), '../encriptar/encrypt.py')
    ];

    return Array.from(new Set(candidates.filter(Boolean)));
  }

  resolveScriptPath() {
    const candidates = this.buildScriptPathCandidates();
    const found = candidates.find((candidate) => fs.existsSync(candidate));

    if (!found) {
      throw new Error(`ZKONG encrypt helper not found. Checked: ${candidates.join(' | ')}`);
    }

    return found;
  }

  async authenticate() {
    if (!this.account || !this.password) {
      throw new Error('ZKONG account and password are required');
    }

    const scriptPath = this.resolveScriptPath();
    const args = [scriptPath, '--account', this.account, '--password', this.password];

    if (this.baseUrl) {
      args.push('--base-url', this.baseUrl);
    }

    if (this.language) {
      args.push('--language', this.language);
    }

    const candidates = this.buildPythonCandidates();
    const failures = [];
    let result = null;

    for (const command of candidates) {
      try {
        result = this.runAuthenticationScript(command, args);
        break;
      } catch (error) {
        failures.push(`${command}: ${error.message}`);
      }
    }

    if (!result) {
      throw new Error(`Unable to authenticate with ZKONG. Python execution failed (${failures.join(' | ')})`);
    }

    try {
      return JSON.parse(result.stdout);
    } catch (error) {
      throw new Error(`Unable to parse ZKONG response: ${error.message}`);
    }
  }
}

module.exports = { ZkongProvider };
