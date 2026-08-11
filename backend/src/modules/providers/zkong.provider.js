const path = require('node:path');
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

  async authenticate() {
    if (!this.account || !this.password) {
      throw new Error('ZKONG account and password are required');
    }

    const scriptPath = path.resolve(__dirname, '../../../../encriptar/encrypt.py');
    const args = [scriptPath, '--account', this.account, '--password', this.password];

    if (this.baseUrl) {
      args.push('--base-url', this.baseUrl);
    }

    if (this.language) {
      args.push('--language', this.language);
    }

    const result = this.runner(process.env.PYTHON_BIN || 'C:/Users/herli/AppData/Local/Python/pythoncore-3.14-64/python.exe', args);

    if (result.status !== 0) {
      throw new Error(result.stderr || 'Unable to authenticate with ZKONG');
    }

    try {
      return JSON.parse(result.stdout);
    } catch (error) {
      throw new Error(`Unable to parse ZKONG response: ${error.message}`);
    }
  }
}

module.exports = { ZkongProvider };
