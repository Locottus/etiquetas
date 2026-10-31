'use strict';

module.exports = {
  '/api': { target: process.env.V2_REVIEW_API_URL || 'http://127.0.0.1:5004', secure: false, changeOrigin: true },
};