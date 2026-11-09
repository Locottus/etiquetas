'use strict';

class DomainError extends Error {
  constructor(status, code, title, detail) {
    super(detail ?? title);
    this.name = 'DomainError';
    this.status = status;
    this.code = code;
    this.title = title;
    this.detail = detail ?? null;
  }
}

module.exports = { DomainError };
