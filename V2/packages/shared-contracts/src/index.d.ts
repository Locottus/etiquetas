export type ProviderErrorCode =
  | 'PROVIDER_CONNECTION_INACTIVE'
  | 'PROVIDER_CONNECTION_NAME_CONFLICT'
  | 'PROVIDER_NOT_ENABLED'
  | 'CAPABILITY_NOT_SUPPORTED'
  | 'LABEL_CONNECTION_MISMATCH'
  | 'STORE_MAPPING_MISSING'
  | 'PRODUCT_PUBLICATION_FAILED'
  | 'PROVIDER_AUTH_FAILED'
  | 'PROVIDER_RATE_LIMITED'
  | 'PROVIDER_UNAVAILABLE';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  instance?: string;
  correlationId?: string;
}

export declare const problemTypes: Readonly<Record<ProviderErrorCode, string>>;

export declare function createProblemDetails(input: {
  status: number;
  code: string;
  title?: string;
  detail?: string;
  instance?: string;
  correlationId?: string;
}): ProblemDetails;