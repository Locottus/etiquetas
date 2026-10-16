'use strict';

const { createHash } = require('node:crypto');

function simulatorError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function requiredString(value, field) {
  if (typeof value !== 'string' || !value.trim()) {
    throw simulatorError('INVALID_REQUEST', `${field} must be a non-empty string.`);
  }
  return value;
}

// This is a fictional provider protocol, not a ZKONG API implementation.
function createZkong2Emulator() {
  const accounts = new Map();
  function accountFor(scope) {
    for (const field of ['tenant', 'account', 'shop']) requiredString(scope?.[field], field);
    const key = JSON.stringify([scope.tenant, scope.account, scope.shop]);
    if (!accounts.has(key)) accounts.set(key, { items: new Map(), displays: new Map(), receipts: new Map() });
    return { key, state: accounts.get(key) };
  }

  return Object.freeze({
    async execute({ scope, command, requestKey, payload }) {
      const { key, state } = accountFor(scope);
      requiredString(requestKey, 'requestKey');
      if (!['item.upsert', 'display.attach', 'display.detach'].includes(command)) {
        throw simulatorError('CAPABILITY_NOT_SUPPORTED', 'Unknown ZKONG2 simulator command.');
      }
      const receiptKey = JSON.stringify([command, requestKey]);
      const fingerprint = JSON.stringify(payload);
      const prior = state.receipts.get(receiptKey);
      if (prior) {
        if (prior.fingerprint !== fingerprint) throw simulatorError('IDEMPOTENCY_CONFLICT', 'Request key has a different payload.');
        return structuredClone(prior.receipt);
      }

      let data;
      if (command === 'item.upsert') {
        const localKey = requiredString(payload?.itemKey, 'itemKey');
        if (payload.amount !== null && (typeof payload.amount !== 'number' || !Number.isFinite(payload.amount))) {
          throw simulatorError('INVALID_REQUEST', 'amount must be a finite number or null.');
        }
        const itemRef = `z2-item-${createHash('sha256').update(JSON.stringify([key, localKey])).digest('hex')}`;
        state.items.set(itemRef, structuredClone(payload));
        data = { itemRef };
      } else {
        const displayRef = requiredString(payload?.displayRef, 'displayRef');
        if (command === 'display.attach') {
          const itemRef = requiredString(payload.itemRef, 'itemRef');
          if (!state.items.has(itemRef)) throw simulatorError('PRODUCT_MAPPING_MISSING', 'Publish the item in this account and shop first.');
          state.displays.set(displayRef, itemRef);
          data = { displayRef, itemRef, state: 'ATTACHED' };
        } else {
          state.displays.delete(displayRef);
          data = { displayRef, state: 'DETACHED' };
        }
      }
      const receipt = {
        result: 'ACCEPTED',
        receiptId: `z2-op-${createHash('sha256').update(JSON.stringify([key, command, requestKey])).digest('hex')}`,
        data,
      };
      state.receipts.set(receiptKey, { fingerprint, receipt });
      return structuredClone(receipt);
    },
    inspect(scope) {
      const { state } = accountFor(scope);
      return {
        items: structuredClone([...state.items.entries()]),
        displays: structuredClone([...state.displays.entries()]),
        receiptCount: state.receipts.size,
      };
    },
  });
}

module.exports = { createZkong2Emulator, requiredString, simulatorError };
