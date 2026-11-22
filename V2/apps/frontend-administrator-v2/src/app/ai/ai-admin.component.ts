import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, Input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { LocalizationService } from '../core/localization.service';
import { AiChatComponent } from './ai-chat.component';

type Model = 'deepseek-flash' | 'deepseek-v4-pro';
type PriceKey = 'providerInputMicros' | 'providerCachedInputMicros' | 'providerOutputMicros' |
  'commercialInputMicros' | 'commercialCachedInputMicros' | 'commercialOutputMicros';
type PriceFields = Record<PriceKey, string>;
interface Provider { enabled: boolean; configured: boolean; model?: Model; maxOutputTokens?: number; timeoutMs?: number; updatedAt?: string }
interface Budget { enabled: boolean; monthlyLimitMicros: string | null; spentMicros: string; reservedMicros: string }
interface Company { id: string; name: string; status: string; enabled: boolean }
interface Entitlement extends Budget { companyId: string; name: string; companyStatus: string; topupMicros: string; totalTokens: string; supportContact: string | null }
interface Usage { status: string; requests: number; promptTokens: string; completionTokens: string }
interface UncertainRequest { id: string; companyId: string | null; status: 'reserved' | 'unknown'; periodStart: string; reservedProviderMicros: string; reservedCommercialMicros: string; providerRequestId: string | null }
interface PendingTopup { companyId: string; amount: string; key: string; period: string }

const PENDING_TOPUP_KEY = 'fast-price-v2.ai.pending-topup';
const PRICE_FIELDS: PriceKey[] = ['providerInputMicros', 'providerCachedInputMicros', 'providerOutputMicros',
  'commercialInputMicros', 'commercialCachedInputMicros', 'commercialOutputMicros'];
const MAX_MICROS = 9007199254740991n;
function currentPeriod(): string { return new Date().toISOString().slice(0, 7); }
function emptyPrices(): PriceFields {
  return { providerInputMicros: '', providerCachedInputMicros: '', providerOutputMicros: '',
    commercialInputMicros: '', commercialCachedInputMicros: '', commercialOutputMicros: '' };
}
export function dollarsToMicros(value: string): string {
  const match = /^(\d{1,10})(?:\.(\d{1,6}))?$/.exec(value.trim());
  if (!match) throw new Error('AI_INVALID_AMOUNT');
  const result = BigInt(match[1]) * 1000000n + BigInt((match[2] ?? '').padEnd(6, '0'));
  if (result > MAX_MICROS) throw new Error('AI_INVALID_AMOUNT');
  return result.toString();
}
export function microsToDollars(value: string | null | undefined): string {
  if (value == null) return '';
  const amount = BigInt(value);
  return `${amount / 1000000n}.${(amount % 1000000n).toString().padStart(6, '0')}`;
}

@Component({
  selector: 'app-ai-admin',
  imports: [FormsModule, AiChatComponent],
  templateUrl: './ai-admin.component.html',
  styleUrl: './ai-admin.component.css'
})
export class AiAdminComponent implements OnInit {
  @Input() supportAvailable = false;
  private readonly http = inject(HttpClient);
  private readonly api = '/api/v2/admin/ai';
  readonly locale = inject(LocalizationService);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly provider = signal<Provider | null>(null);
  readonly budget = signal<Budget | null>(null);
  readonly companies = signal<Company[]>([]);
  readonly entitlement = signal<Entitlement | null>(null);
  readonly usage = signal<Usage[]>([]);
  readonly uncertain = signal<UncertainRequest[]>([]);
  readonly priceFields = PRICE_FIELDS;
  readonly priceLabels: Record<PriceKey, string> = {
    providerInputMicros: 'aiProviderInput', providerCachedInputMicros: 'aiProviderCached',
    providerOutputMicros: 'aiProviderOutput', commercialInputMicros: 'aiCommercialInput',
    commercialCachedInputMicros: 'aiCommercialCached', commercialOutputMicros: 'aiCommercialOutput'
  };
  providerForm = { enabled: false, model: 'deepseek-flash' as Model, maxOutputTokens: 512, timeoutMs: 30000, apiKey: '' };
  budgetForm = { enabled: false, limit: '' };
  priceModel: Model = 'deepseek-flash';
  prices: PriceFields = emptyPrices();
  search = '';
  chatScope: 'platform' | 'support' = 'platform';
  offset = 0;
  selectedCompanyId = '';
  companyForm = { enabled: false, limit: '', supportContact: '' };
  topupAmount = '';
  reconcileId = '';
  reconciliation = { promptTokens: '', cachedPromptTokens: '', completionTokens: '', reason: '' };
  readonly pendingTopup = signal<PendingTopup | null>(null);
  readonly pendingInvalid = signal(false);

  ngOnInit(): void {
    const saved = sessionStorage.getItem(PENDING_TOPUP_KEY);
    if (saved) {
      try {
        const value: unknown = JSON.parse(saved);
        if (!value || typeof value !== 'object' || !('companyId' in value) || typeof value.companyId !== 'string' ||
          !('amount' in value) || typeof value.amount !== 'string' || !/^\d+$/.test(value.amount) ||
          !('key' in value) || typeof value.key !== 'string' || !/^[A-Za-z0-9._:-]{8,120}$/.test(value.key) ||
          !('period' in value) || typeof value.period !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value.period)) throw new Error();
        this.pendingTopup.set({ companyId: value.companyId, amount: value.amount, key: value.key, period: value.period });
      } catch {
        this.pendingInvalid.set(true);
      }
    }
    void this.refresh();
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try { await action(); }
    catch (error) {
      const code: unknown = error instanceof HttpErrorResponse ? error.error?.code : error instanceof Error ? error.message : null;
      const codes: Record<string, string> = {
        AI_INVALID_AMOUNT: 'aiInvalidAmount', AI_INVALID_PRICING: 'aiInvalidPrices',
        AI_LIMIT_BELOW_COMMITTED_USAGE: 'aiLimitCommitted', AI_GLOBAL_QUOTA_EXCEEDED: 'aiGlobalExhausted',
        AI_REQUEST_NOT_RECONCILABLE: 'aiNotReconciliable', AI_INVALID_REQUEST: 'aiInvalidRequest',
        AI_KEY_REQUIRED: 'aiKeyRequired',         AI_NOT_CONFIGURED: 'aiNotConfigured', AI_PRICING_NOT_CONFIGURED: 'aiPricesRequired',
        AI_PENDING_TOPUP: 'aiPendingTopup', AI_PENDING_INVALID: 'aiPendingInvalid', AI_PENDING_PERIOD: 'aiPendingPeriod'
      };
      this.error.set(typeof code === 'string' ? codes[code] ?? 'aiError' : 'aiError');
    } finally { this.busy.set(false); }
  }

  async refresh(): Promise<void> {
    await this.run(async () => {
      const [provider, budget, companies, uncertain] = await Promise.all([
        firstValueFrom(this.http.get<Provider>(`${this.api}/provider`)),
        firstValueFrom(this.http.get<Budget>(`${this.api}/budget`)),
        this.getCompanies(),
        firstValueFrom(this.http.get<{ requests: UncertainRequest[] }>(`${this.api}/requests/uncertain`))
      ]);
      this.setProvider(provider);
      this.setBudget(budget);
      this.companies.set(companies);
      this.uncertain.set(uncertain.requests);
      await this.fetchPricing(this.priceModel);
    });
  }

  private setProvider(value: Provider): void {
    this.provider.set(value);
    this.providerForm = { enabled: value.enabled, model: value.model ?? 'deepseek-flash',
      maxOutputTokens: value.maxOutputTokens ?? 512, timeoutMs: value.timeoutMs ?? 30000, apiKey: '' };
  }
  private setBudget(value: Budget): void {
    this.budget.set(value);
    this.budgetForm = { enabled: value.enabled, limit: microsToDollars(value.monthlyLimitMicros) };
  }
  private async getCompanies(): Promise<Company[]> {
    return (await firstValueFrom(this.http.get<{ companies: Company[] }>(`${this.api}/companies`,
      { params: { search: this.search.trim(), offset: this.offset } }))).companies;
  }
  private async fetchPricing(model: Model): Promise<void> {
    const result = await firstValueFrom(this.http.get<Partial<PriceFields>>(`${this.api}/pricing/${encodeURIComponent(model)}`));
    const values = emptyPrices();
    for (const key of PRICE_FIELDS) values[key] = microsToDollars(result[key]);
    this.prices = values;
  }

  async saveProvider(): Promise<void> {
    if (this.busy()) return;
    const form = this.providerForm;
    const payload = { enabled: form.enabled, model: form.model, maxOutputTokens: Number(form.maxOutputTokens),
      timeoutMs: Number(form.timeoutMs), ...(form.apiKey ? { apiKey: form.apiKey } : {}) };
    this.providerForm.apiKey = '';
    await this.run(async () => {
      this.setProvider(await firstValueFrom(this.http.put<Provider>(`${this.api}/provider`, payload)));
      this.notice.set('aiSaved');
    });
  }
  async testProvider(): Promise<void> {
    if (!window.confirm(this.locale.t('aiTestConfirm'))) return;
    await this.run(async () => {
      await firstValueFrom(this.http.post(`${this.api}/provider/test`, {}));
      this.notice.set('aiTestSuccess');
      this.setBudget(await firstValueFrom(this.http.get<Budget>(`${this.api}/budget`)));
    });
  }
  async saveBudget(): Promise<void> {
    await this.run(async () => {
      const result = await firstValueFrom(this.http.put<Budget>(`${this.api}/budget`,
        { enabled: this.budgetForm.enabled, monthlyLimitMicros: dollarsToMicros(this.budgetForm.limit) }));
      this.setBudget(result);
      this.notice.set('aiSaved');
    });
  }
  async loadPricing(model: Model): Promise<void> {
    await this.run(async () => { this.prices = emptyPrices(); await this.fetchPricing(model); });
  }
  async savePricing(): Promise<void> {
    await this.run(async () => {
      const payload = {} as PriceFields;
      for (const key of PRICE_FIELDS) payload[key] = dollarsToMicros(this.prices[key]);
      const saved = await firstValueFrom(this.http.put<PriceFields>(`${this.api}/pricing/${encodeURIComponent(this.priceModel)}`, payload));
      for (const key of PRICE_FIELDS) this.prices[key] = microsToDollars(saved[key]);
      this.notice.set('aiSaved');
    });
  }
  async searchCompanies(offset = 0): Promise<void> {
    await this.run(async () => {
      const previous = this.offset;
      this.offset = offset;
      try { this.companies.set(await this.getCompanies()); }
      catch (error) { this.offset = previous; throw error; }
      this.selectedCompanyId = '';
      this.entitlement.set(null);
      this.usage.set([]);
    });
  }
  async selectCompany(id: string): Promise<void> {
    if (this.busy()) return;
    this.selectedCompanyId = id;
    this.entitlement.set(null);
    this.usage.set([]);
    const pending = this.pendingTopup();
    this.topupAmount = pending?.companyId === id ? microsToDollars(pending.amount) : '';
    if (!id) return;
    await this.run(async () => { await this.fetchCompany(id); });
  }
  private async fetchCompany(id: string): Promise<void> {
    const [entitlement, usage] = await Promise.all([
      firstValueFrom(this.http.get<Entitlement>(`${this.api}/companies/${encodeURIComponent(id)}/entitlement`)),
      firstValueFrom(this.http.get<{ usage: Usage[] }>(`${this.api}/companies/${encodeURIComponent(id)}/usage`))
    ]);
    this.entitlement.set(entitlement);
    this.usage.set(usage.usage);
    this.companyForm = { enabled: entitlement.enabled, limit: microsToDollars(entitlement.monthlyLimitMicros),
      supportContact: entitlement.supportContact ?? '' };
  }
  async saveCompany(): Promise<void> {
    const id = this.selectedCompanyId;
    if (!id) return;
    await this.run(async () => {
      await firstValueFrom(this.http.put(`${this.api}/companies/${encodeURIComponent(id)}/entitlement`,
        { enabled: this.companyForm.enabled, monthlyLimitMicros: dollarsToMicros(this.companyForm.limit), supportContact: this.companyForm.supportContact.trim() }));
      this.notice.set('aiSaved');
      await this.fetchCompany(id);
      this.companies.set(await this.getCompanies());
    });
  }
  async topup(): Promise<void> {
    const id = this.selectedCompanyId;
    if (!id) return;
    await this.run(async () => {
      if (this.pendingInvalid()) throw new Error('AI_PENDING_INVALID');
      const amount = dollarsToMicros(this.topupAmount);
      if (amount === '0') throw new Error('AI_INVALID_AMOUNT');
      let pending = this.pendingTopup();
      if (pending && (pending.companyId !== id || pending.amount !== amount)) throw new Error('AI_PENDING_TOPUP');
      if (pending && pending.period !== currentPeriod()) throw new Error('AI_PENDING_PERIOD');
      if (!pending) {
        pending = { companyId: id, amount, key: crypto.randomUUID(), period: currentPeriod() };
        sessionStorage.setItem(PENDING_TOPUP_KEY, JSON.stringify(pending));
        this.pendingTopup.set(pending);
      }
      try {
        await firstValueFrom(this.http.post(`${this.api}/companies/${encodeURIComponent(id)}/topups`,
          { amountMicros: amount }, { headers: { 'Idempotency-Key': pending.key } }));
      } catch (error) {
        if (error instanceof HttpErrorResponse && (error.status === 400 || error.status === 404)) {
          sessionStorage.removeItem(PENDING_TOPUP_KEY);
          this.pendingTopup.set(null);
        }
        throw error;
      }
      sessionStorage.removeItem(PENDING_TOPUP_KEY);
      this.pendingTopup.set(null);
      this.topupAmount = '';
      this.notice.set('aiTopupApplied');
      await this.fetchCompany(id);
    });
  }
  async reconcile(): Promise<void> {
    const request = this.uncertain().find((item) => item.id === this.reconcileId);
    if (!request || request.status !== 'unknown' || !window.confirm(this.locale.t('aiReconcileConfirm'))) return;
    await this.run(async () => {
      const parseTokens = (value: string): number => {
        if (!/^\d{1,10}$/.test(value) || Number(value) > 2147483647) throw new Error('AI_INVALID_REQUEST');
        return Number(value);
      };
      await firstValueFrom(this.http.post(`${this.api}/requests/${encodeURIComponent(request.id)}/reconcile`, {
        promptTokens: parseTokens(this.reconciliation.promptTokens), cachedPromptTokens: parseTokens(this.reconciliation.cachedPromptTokens),
        completionTokens: parseTokens(this.reconciliation.completionTokens), reason: this.reconciliation.reason.trim()
      }));
      this.reconcileId = '';
      this.reconciliation = { promptTokens: '', cachedPromptTokens: '', completionTokens: '', reason: '' };
      this.notice.set('aiSaved');
      this.uncertain.set((await firstValueFrom(this.http.get<{ requests: UncertainRequest[] }>(`${this.api}/requests/uncertain`))).requests);
      this.setBudget(await firstValueFrom(this.http.get<Budget>(`${this.api}/budget`)));
      if (this.selectedCompanyId) await this.fetchCompany(this.selectedCompanyId);
    });
  }
  dollars(value: string | null | undefined): string {
    const formatted = microsToDollars(value);
    return formatted ? `$${formatted}` : '—';
  }
}
