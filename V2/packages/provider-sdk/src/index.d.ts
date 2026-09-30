import type { ProblemDetails } from '@esl-v2/shared-contracts';

export interface ProviderAdapter {
  adapterKey: string;
  version: string;
  capabilities: Readonly<Record<string, boolean>>;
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
export declare function createProblemDetails(input: {
  status: number;
  code: string;
  title?: string;
  detail?: string;
  instance?: string;
  correlationId?: string;
}): ProblemDetails;