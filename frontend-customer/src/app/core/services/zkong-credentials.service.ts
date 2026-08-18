import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';

const STORAGE_KEY = 'esl.customer.zkong.credentials';

export type ZkongCredentials = {
  account: string;
  password: string;
  baseUrl: string;
  language: string;
  storeId: string | null;
  agencyId: string | null;
  merchantId: string | null;
};

type ZkongAuthResponse = {
  success: boolean;
  data?: Record<string, unknown>;
  error?: { code: string; message: string };
};

type ProviderSettingResponse = {
  success: boolean;
  data?: {
    id: string;
    name: string;
    value: string | null;
  };
};

function emptyCredentials(): ZkongCredentials {
  return { account: '', password: '', baseUrl: '', language: 'en', storeId: null, agencyId: null, merchantId: null };
}

function normalize(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.length > 0 ? text : null;
}

function readStorage(): ZkongCredentials | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<ZkongCredentials>;
    return {
      account: normalize(parsed.account) ?? '',
      password: normalize(parsed.password) ?? '',
      baseUrl: normalize(parsed.baseUrl) ?? '',
      language: normalize(parsed.language) ?? 'en',
      storeId: normalize(parsed.storeId),
      agencyId: normalize(parsed.agencyId),
      merchantId: normalize(parsed.merchantId)
    };
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class ZkongCredentialsService {
  private readonly http = inject(HttpClient);
  private readonly credentialsSignal = signal<ZkongCredentials>(readStorage() ?? emptyCredentials());
  private hydratePromise: Promise<void> | null = null;

  readonly credentials = computed(() => this.credentialsSignal());
  readonly isConfigured = computed(() => {
    const current = this.credentialsSignal();
    return current.account.length > 0 && current.password.length > 0;
  });

  async hydrateFromProviderSettings(force = false): Promise<void> {
    if (!force && this.hydratePromise) {
      return this.hydratePromise;
    }

    this.hydratePromise = this.loadProviderSettings(force)
      .finally(() => {
        this.hydratePromise = null;
      });

    return this.hydratePromise;
  }

  save(credentials: Partial<ZkongCredentials>): void {
    const merged: ZkongCredentials = {
      ...this.credentialsSignal(),
      ...credentials,
      account: normalize(credentials.account ?? this.credentialsSignal().account) ?? '',
      password: normalize(credentials.password ?? this.credentialsSignal().password) ?? '',
      baseUrl: normalize(credentials.baseUrl ?? this.credentialsSignal().baseUrl) ?? '',
      language: normalize(credentials.language ?? this.credentialsSignal().language) ?? 'en',
      storeId: normalize(credentials.storeId ?? this.credentialsSignal().storeId),
      agencyId: normalize(credentials.agencyId ?? this.credentialsSignal().agencyId),
      merchantId: normalize(credentials.merchantId ?? this.credentialsSignal().merchantId)
    };

    this.credentialsSignal.set(merged);

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Storage unavailable (private mode/quota): keep credentials in memory only.
    }
  }

  clear(): void {
    this.credentialsSignal.set(emptyCredentials());

    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage removal failures.
    }
  }

  /** Attaches the locally stored credentials to a provider API payload. */
  withCredentials<T extends Record<string, unknown>>(payload: T): T & { credentials: Record<string, string> } {
    const current = this.credentialsSignal();
    const credentials: Record<string, string> = {};

    if (current.account) credentials['account'] = current.account;
    if (current.password) credentials['password'] = current.password;
    if (current.baseUrl) credentials['baseUrl'] = current.baseUrl;
    if (current.language) credentials['language'] = current.language;
    if (current.storeId) credentials['storeId'] = current.storeId;
    if (current.agencyId) credentials['agencyId'] = current.agencyId;
    if (current.merchantId) credentials['merchantId'] = current.merchantId;

    return { ...payload, credentials };
  }

  async testConnection(): Promise<{ success: boolean; message: string }> {
    await this.hydrateFromProviderSettings();

    if (!this.isConfigured()) {
      return { success: false, message: 'ZKONG account and password are required.' };
    }

    try {
      const response = await firstValueFrom(
        this.http.post<ZkongAuthResponse>(`${API_BASE_URL}/providers/zkong/auth`, this.withCredentials({}))
      );

      return response.success
        ? { success: true, message: 'ZKONG connection verified.' }
        : { success: false, message: response.error?.message || 'ZKONG connection failed.' };
    } catch (error: unknown) {
      const message =
        error && typeof error === 'object' && 'error' in error && error.error && typeof error.error === 'object' && 'error' in (error.error as object)
          ? String((error as { error?: { error?: { message?: string } } }).error?.error?.message)
          : 'ZKONG connection failed.';

      return { success: false, message };
    }
  }

  private async loadProviderSettings(force = false): Promise<void> {
    const local = this.credentialsSignal();
    const localReady = local.account.length > 0 && local.password.length > 0;

    if (localReady && !force) {
      return;
    }

    const [account, password, baseUrl, language] = await Promise.all([
      this.loadProviderSettingValue('zkong.account'),
      this.loadProviderSettingValue('zkong.password'),
      this.loadProviderSettingValue('zkong.baseUrl'),
      this.loadProviderSettingValue('zkong.language')
    ]);

    const merged: ZkongCredentials = {
      account: account ?? local.account,
      password: password ?? local.password,
      baseUrl: baseUrl ?? local.baseUrl,
      language: (language ?? local.language) || 'en',
      storeId: local.storeId,
      agencyId: local.agencyId,
      merchantId: local.merchantId
    };

    const changed =
      merged.account !== local.account ||
      merged.password !== local.password ||
      merged.baseUrl !== local.baseUrl ||
      merged.language !== local.language;

    if (!changed) {
      return;
    }

    this.credentialsSignal.set(merged);

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Keep runtime credentials even if storage fails.
    }
  }

  private async loadProviderSettingValue(name: string): Promise<string | null> {
    try {
      const response = await firstValueFrom(
        this.http.get<ProviderSettingResponse>(`${API_BASE_URL}/provider-settings/${name}`)
      );

      return normalize(response.data?.value);
    } catch {
      return null;
    }
  }
}
