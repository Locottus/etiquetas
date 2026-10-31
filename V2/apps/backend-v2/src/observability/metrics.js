'use strict';

const { timingSafeEqual } = require('node:crypto');

// Dependency-free Prometheus-style counters. Labels are bounded (method, status class, route group).
function createMetrics() {
  const counters = new Map();
  const startedAt = Date.now();

  const inc = (name, labels = {}, value = 1) => {
    const key = `${name}{${Object.entries(labels).map(([k, v]) => `${k}="${String(v).replace(/[\\"\n]/g, '')}"`).join(',')}}`;
    counters.set(key, (counters.get(key) ?? 0) + value);
  };
  const gauge = (name, labels = {}, value = 0) => {
    const key = `${name}{${Object.entries(labels).map(([field, entry]) => `${field}="${String(entry).replace(/[\\"\n]/g, '')}"`).join(',')}}`;
    counters.set(key, Number.isFinite(value) ? value : 0);
  };

  const routeGroup = (path) => {
    const match = path.match(/^\/api\/v2\/([a-z-]+)/);
    return match ? match[1] : 'other';
  };

  function middleware(request, response, next) {
    const started = process.hrtime.bigint();
    response.on('finish', () => {
      const labels = { method: request.method, status: `${Math.floor(response.statusCode / 100)}xx`, group: routeGroup(request.path) };
      inc('esl_v2_http_requests_total', labels);
      inc('esl_v2_http_request_duration_ms_sum', labels, Number(process.hrtime.bigint() - started) / 1e6);
    });
    next();
  }

  function render() {
    const lines = [`esl_v2_uptime_seconds ${Math.round((Date.now() - startedAt) / 1000)}`];
    for (const [key, value] of [...counters].sort()) lines.push(`${key} ${Number(value.toFixed(3))}`);
    return `${lines.join('\n')}\n`;
  }

  // Disabled (404) unless V2_METRICS_TOKEN is configured; compared in constant time.
  function handler(token, collect = null) {
    return async (request, response) => {
      const supplied = Buffer.from(request.get('authorization') ?? '');
      const expected = Buffer.from(`Bearer ${token ?? ''}`);
      if (!token || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        return response.status(token ? 401 : 404).end();
      }
      try {
        if (collect) await collect();
        return response.type('text/plain; version=0.0.4').send(render());
      } catch { return response.status(503).end(); }
    };
  }

  return Object.freeze({ inc, gauge, middleware, render, handler });
}

module.exports = { createMetrics };
