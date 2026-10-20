'use strict';

const { createHash } = require('node:crypto');

const text = (value) => (value === null || value === undefined ? '' : String(value).trim());
const amount = (value) => (value === null || value === undefined || value === '' ? '' : String(Number(value)));

function sorted(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, text(value[key])]).filter(([, entry]) => entry));
}

// Hash of every product field that is published to the provider. When the hash stored on the
// product resource mapping matches, the provider already has this exact item and a bind can skip
// republishing it (V1 parity: binding only links the existing item to the label).
function productFingerprint(product, externalStoreId) {
  const canonical = [
    text(externalStoreId), text(product?.gtin), text(product?.sku), text(product?.title),
    amount(product?.price), amount(product?.originalPrice), text(product?.promotionText),
    text(product?.unitName), text(product?.attrCategory), text(product?.attrName),
    JSON.stringify(sorted(product?.custFeatures)),
  ];
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

// Maps a Prisma products row to the camelCase shape used by adapters and the fingerprint.
function fromRow(row) {
  return {
    id: row.id, gtin: row.gtin, sku: row.sku, title: row.title,
    price: row.price === null || row.price === undefined ? null : Number(row.price),
    originalPrice: row.original_price === null || row.original_price === undefined ? null : Number(row.original_price),
    promotionText: row.promotion_text, unitName: row.unit_name,
    attrCategory: row.attr_category, attrName: row.attr_name, custFeatures: row.cust_features,
  };
}

module.exports = { productFingerprint, fromRow };
