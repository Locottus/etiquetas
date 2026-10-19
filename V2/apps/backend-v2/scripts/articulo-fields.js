'use strict';

// Maps the V1 articulo columns that ZKONG needs to the V2 products columns.
const CUST_COLUMNS = Array.from({ length: 12 }, (_, i) => `cust_feature${i + 1}`);
const ARTICULO_EXTENDED_COLUMNS = ['original_price', 'promotion_text', 'unit_name', 'attr_category', 'attr_name', ...CUST_COLUMNS];

const clean = (value) => {
  const text = value === null || value === undefined ? '' : String(value).trim();
  return text === '' ? null : text;
};

function money(value) {
  const n = Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function extendedFromArticulo(row) {
  const unit = Number.parseInt(row.unit_name, 10);
  const custFeatures = {};
  CUST_COLUMNS.forEach((column, index) => {
    const value = clean(row[column]);
    if (value) custFeatures[`custFeature${index + 1}`] = value.slice(0, 255);
  });
  return {
    originalPrice: money(row.original_price),
    promotionText: clean(row.promotion_text),
    unitName: Number.isInteger(unit) ? unit : null,
    attrCategory: clean(row.attr_category)?.slice(0, 120) ?? null,
    attrName: clean(row.attr_name)?.slice(0, 120) ?? null,
    custFeatures,
  };
}

module.exports = { ARTICULO_EXTENDED_COLUMNS, extendedFromArticulo, money };
