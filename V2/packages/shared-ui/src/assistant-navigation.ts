export const customerViews = ['overview', 'products', 'labels', 'bindings'] as const;
export const adminViews = ['overview', 'users', 'companies', 'providers', 'connections', 'providerConnections',
  'prices', 'accessPoints', 'providerTemplates', 'providerMedia', 'providerImport', 'routing', 'operations'] as const;

export type CustomerAssistantView = typeof customerViews[number];
export type AdminAssistantView = typeof adminViews[number];

export function isCustomerAssistantView(value: unknown): value is CustomerAssistantView {
  return typeof value === 'string' && customerViews.some((view) => view === value);
}

export function isAdminAssistantView(value: unknown): value is AdminAssistantView {
  return typeof value === 'string' && adminViews.some((view) => view === value);
}
