'use strict';

const { AiError } = require('./errors');

const MAX_MICROS = 9007199254740991n;
const MILLION = 1000000n;

function micros(value) {
  if ((typeof value !== 'string' && !Number.isSafeInteger(value)) || !/^\d{1,16}$/.test(String(value))) {
    throw new AiError(400, 'AI_INVALID_AMOUNT');
  }
  const amount = BigInt(value);
  if (amount > MAX_MICROS) throw new AiError(400, 'AI_INVALID_AMOUNT');
  return amount;
}

function costMicros(inputTokens, cachedTokens, outputTokens, rates) {
  if (![inputTokens, cachedTokens, outputTokens].every((value) => Number.isSafeInteger(value) && value >= 0) || cachedTokens > inputTokens) {
    throw new AiError(400, 'AI_INVALID_USAGE');
  }
  const numerator = BigInt(inputTokens - cachedTokens) * micros(rates.input)
    + BigInt(cachedTokens) * micros(rates.cachedInput)
    + BigInt(outputTokens) * micros(rates.output);
  const total = (numerator + MILLION - 1n) / MILLION;
  if (total > MAX_MICROS) throw new AiError(400, 'AI_INVALID_AMOUNT');
  return total;
}

module.exports = { micros, costMicros, MAX_MICROS };
