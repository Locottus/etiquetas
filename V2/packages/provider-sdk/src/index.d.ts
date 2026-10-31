import type { ProblemDetails } from '@esl-v2/shared-contracts';

export interface ProviderAdapter {
  adapterKey: string;
  version: string;
  capabilities: Readonly<Record<string, boolean>>;
  simulated?: boolean;
  configSchema?: Readonly<Record<string, unknown>>;
  secretSchema?: Readonly<Record<string, unknown>>;
  productPublicationIdempotent?: boolean;
  productUpdatesRefreshLabels?: boolean;
  supportedTemplateScenes?: readonly number[];
  requiresAssignmentBindingProof?: boolean;
  validateConfiguration?(config: Record<string, unknown>): void;
  connectionIdentity?(config: Record<string, unknown>): unknown;
  externalProductId?(product: Record<string, unknown>, context?: { companyId: string; connectionId: string; externalStoreId: string }): string;
  [operation: string]: unknown;
}

export declare class ProviderAdapterNotFoundError extends Error {
  adapterKey: string;
}

export interface ProviderRegistry {
  register(adapter: ProviderAdapter): void;
  resolve(adapterKey: string): ProviderAdapter;
  list(): ProviderAdapter[];
}

export declare function createProviderRegistry(): ProviderRegistry;
export declare function effectiveCapabilities(
  adapter: ProviderAdapter | undefined,
  providerCapabilities?: Readonly<Record<string, boolean>>,
  overrides?: Readonly<Record<string, boolean>>,
): Record<string, boolean>;
export declare function createProblemDetails(input: {
  status: number;
  code: string;
  title?: string;
  detail?: string;
  instance?: string;
  correlationId?: string;
}): ProblemDetails;