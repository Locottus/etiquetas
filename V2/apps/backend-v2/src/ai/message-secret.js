'use strict';

const messageAad = (requestId, role) => `ai-message:${requestId}:${role}`;

module.exports = { messageAad };
