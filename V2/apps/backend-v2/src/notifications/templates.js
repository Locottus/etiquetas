'use strict';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

const value = (data, key, fallback = '-') => escapeHtml(data[key] ?? fallback);

function renderTemplate(type, data) {
  const definitions = {
    'user.invited': ['Tu acceso a Fast Price V2', 'Hola {{userName}}, tu cuenta en {{companyName}} ya está disponible. Inicia sesión con las credenciales que te entregó el administrador.'],
    'account.activated': ['Cuenta activada', 'Hola {{userName}}, tu cuenta de Fast Price V2 fue activada.'],
    'user.disabled': ['Cuenta deshabilitada', 'Hola {{userName}}, tu cuenta de Fast Price V2 fue deshabilitada. Si crees que esto es un error, contacta al administrador.'],
    'password.reset': ['Recuperación de contraseña', 'Hola {{userName}}, recibimos una solicitud para restablecer tu contraseña. Enlace seguro: {{resetUrl}}. Vence en {{expiresIn}} y solo puede usarse una vez.'],
    'password.changed': ['Cambio de contraseña', 'Hola {{userName}}, la contraseña de tu cuenta fue modificada. Si no reconoces este cambio, contacta al administrador.'],
    'provisioning.started': ['Proceso iniciado', 'Se inició el proceso {{operationId}} para {{companyName}}.'],
    'provisioning.completed': ['Proceso finalizado', 'El proceso {{operationId}} para {{companyName}} terminó con estado {{operationStatus}}. Procesados: {{totalItems}}; correctos: {{successfulItems}}; fallidos: {{failedItems}}.'],
    'provisioning.failed': ['Error en el proceso', 'El proceso {{operationId}} para {{companyName}} finalizó con errores. Procesados: {{totalItems}}; correctos: {{successfulItems}}; fallidos: {{failedItems}}.'],
    'admin.alert': ['Aviso administrativo', '{{message}}'],
  };
  const definition = definitions[type];
  if (!definition) throw Object.assign(new Error('Unsupported notification type.'), { code: 'NOTIFICATION_TYPE_UNSUPPORTED' });
  const [subject, content] = definition;
  const rendered = content.replace(/\{\{([A-Za-z]+)\}\}/g, (_, key) => value(data, key));
  const text = rendered.replace(/<[^>]*>/g, '');
  const htmlContent = type === 'password.reset'
    ? rendered.replace(value(data, 'resetUrl'), `<a href="${value(data, 'resetUrl')}">Restablecer contraseña</a>`)
    : rendered;
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f3f5f7;font-family:Arial,sans-serif;color:#17212b"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border-radius:8px"><tr><td style="padding:24px;background:#123d5a;color:#fff;font-size:20px;font-weight:bold">Fast Price V2</td></tr><tr><td style="padding:28px;line-height:1.6">${htmlContent}</td></tr><tr><td style="padding:18px 28px;color:#667085;font-size:12px">Notificación automática de Fast Price V2.</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}

module.exports = { renderTemplate, escapeHtml };
