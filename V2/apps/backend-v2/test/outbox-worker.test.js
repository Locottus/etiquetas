'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createOutboxWorker } = require('../src/production/outbox.worker');

test('outbox stats report queue states and retry activity', async () => {
  let query;
  const worker = createOutboxWorker({
    database: {
      async query(sql) {
        query = sql;
        return { rows: [{ queued: 4, leased: 1, dead: 2, done: 12, retrying: 3, scheduled: 2 }] };
      }
    },
    bindings: {}
  });

  assert.deepEqual(await worker.stats(), { queued: 4, leased: 1, dead: 2, done: 12, retrying: 3, scheduled: 2 });
  assert.match(query, /COUNT\(\*\) FILTER \(WHERE status = 'queued' AND attempts > 0\)/);
});
