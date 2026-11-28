import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { V2AuthService } from '../auth/v2-auth.service';
import { LocalizationService } from '../core/localization.service';
import { AssistantStreamError, streamAssistant } from '../../../../../packages/shared-ui/src/assistant-stream';
import { CustomerAssistantView, isCustomerAssistantView } from '../../../../../packages/shared-ui/src/assistant-navigation';
import { GuidanceControl, clearGuidance, guidanceControls, guidanceLabel, highlightGuidance } from '../../../../../packages/shared-ui/src/assistant-guidance';

interface Quota {
  enabled: boolean;
  monthlyLimitMicros: string | null;
  spentMicros: string;
  reservedMicros: string;
  topupMicros: string;
  totalTokens: string;
  supportContact: string | null;
}
interface Conversation { id: string; title: string }
interface Message { id: string; role: 'user' | 'assistant'; content: string; status?: string }
interface Context { portal?: 'customer'; view: string; search?: string; selectedProductId?: string; selectedLabelIds?: string[]; controls?: GuidanceControl[] }
interface Pending { conversationId: string; message: string; context: Context; key: string }

@Component({
  selector: 'app-assistant',
  templateUrl: './assistant.component.html',
  styleUrl: './assistant.component.css'
})
export class AssistantComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) apiBase = '';
  @Input({ required: true }) context: Context = { view: 'overview' };
  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly navigate = new EventEmitter<CustomerAssistantView>();
  private readonly http = inject(HttpClient);
  private readonly auth = inject(V2AuthService);
  private readonly document = inject(DOCUMENT);
  readonly locale = inject(LocalizationService);
  readonly quota = signal<Quota | null>(null);
  readonly conversations = signal<Conversation[]>([]);
  readonly activeId = signal('');
  readonly messages = signal<Message[]>([]);
  readonly draft = signal('');
  readonly titleDraft = signal('');
  readonly busy = signal(false);
  readonly sending = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly retryAvailable = signal(false);
  readonly proposedView = signal<CustomerAssistantView | null>(null);
  readonly proposedHighlight = signal<{ id: string; view: string; label: string } | null>(null);
  readonly guidanceMinimized = signal(false);
  private scopeVersion = 0;
  private pending: Pending | null = null;
  private controller: AbortController | null = null;

  ngOnChanges(changes: import('@angular/core').SimpleChanges): void {
    if (changes['context'] && changes['context'].previousValue?.view !== this.context.view) {
      clearGuidance();
      this.proposedHighlight.set(null);
      this.guidanceMinimized.set(false);
    }
    if (!changes['apiBase']) return;
    this.scopeVersion += 1;
    this.controller?.abort();
    this.controller = null;
    this.pending = null;
    this.proposedView.set(null);
    this.proposedHighlight.set(null);
    this.guidanceMinimized.set(false);
    clearGuidance();
    this.retryAvailable.set(false);
    this.quota.set(null);
    this.conversations.set([]);
    this.activeId.set('');
    this.messages.set([]);
    this.draft.set('');
    this.titleDraft.set('');
    this.error.set('');
    this.notice.set('');
    this.busy.set(false);
    this.sending.set(false);
    if (this.apiBase) void this.load(this.scopeVersion);
  }

  ngOnDestroy(): void {
    this.scopeVersion += 1;
    this.controller?.abort();
    clearGuidance();
  }

  private async load(version: number): Promise<void> {
    this.busy.set(true);
    try {
      const [quota, list] = await Promise.all([
        firstValueFrom(this.http.get<Quota>(`${this.apiBase}/quota`)),
        firstValueFrom(this.http.get<{ conversations: Conversation[] }>(`${this.apiBase}/conversations`))
      ]);
      if (version !== this.scopeVersion) return;
      this.quota.set(quota);
      this.conversations.set(list.conversations);
    } catch (error) {
      if (version === this.scopeVersion) this.showError(error);
    } finally {
      if (version === this.scopeVersion) this.busy.set(false);
    }
  }

  async refresh(): Promise<void> {
    if (this.busy() || this.sending()) return;
    this.error.set('');
    await this.load(this.scopeVersion);
  }

  async create(): Promise<void> {
    if (this.busy() || this.sending()) return;
    const version = this.scopeVersion;
    this.busy.set(true);
    this.error.set('');
    this.proposedView.set(null);
    this.proposedHighlight.set(null);
    try {
      const conversation = await firstValueFrom(this.http.post<Conversation>(`${this.apiBase}/conversations`, {}));
      if (version !== this.scopeVersion) return;
      this.conversations.update((items) => [conversation, ...items]);
      this.activeId.set(conversation.id);
      this.titleDraft.set(conversation.title);
      this.messages.set([]);
      this.pending = null;
      this.retryAvailable.set(false);
    } catch (error) { if (version === this.scopeVersion) this.showError(error); }
    finally { if (version === this.scopeVersion) this.busy.set(false); }
  }

  async select(conversation: Conversation): Promise<void> {
    if (this.busy() || this.sending()) return;
    const version = this.scopeVersion;
    this.busy.set(true);
    this.error.set('');
    this.proposedView.set(null);
    this.proposedHighlight.set(null);
    try {
      const result = await firstValueFrom(this.http.get<{ conversation: Conversation; messages: Message[] }>(
        `${this.apiBase}/conversations/${encodeURIComponent(conversation.id)}`));
      if (version !== this.scopeVersion) return;
      this.activeId.set(result.conversation.id);
      this.titleDraft.set(result.conversation.title);
      this.messages.set(result.messages);
      this.pending = null;
      this.retryAvailable.set(false);
    } catch (error) { if (version === this.scopeVersion) this.showError(error); }
    finally { if (version === this.scopeVersion) this.busy.set(false); }
  }

  selectById(id: string): void {
    const conversation = this.conversations().find((item) => item.id === id);
    if (conversation) void this.select(conversation);
  }

  async rename(): Promise<void> {
    const id = this.activeId();
    const title = this.titleDraft().trim();
    if (!id || !title || title.length > 120 || this.busy() || this.sending()) return;
    const version = this.scopeVersion;
    this.busy.set(true);
    this.error.set('');
    try {
      const updated = await firstValueFrom(this.http.patch<Conversation>(`${this.apiBase}/conversations/${encodeURIComponent(id)}`, { title }));
      if (version !== this.scopeVersion) return;
      this.conversations.update((items) => items.map((item) => item.id === id ? updated : item));
      this.titleDraft.set(updated.title);
    } catch (error) { if (version === this.scopeVersion) this.showError(error); }
    finally { if (version === this.scopeVersion) this.busy.set(false); }
  }

  async remove(): Promise<void> {
    const id = this.activeId();
    if (!id || this.busy() || this.sending() || !window.confirm(this.locale.t('aiDeleteConfirm'))) return;
    const version = this.scopeVersion;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.http.delete(`${this.apiBase}/conversations/${encodeURIComponent(id)}`));
      if (version !== this.scopeVersion) return;
      this.conversations.update((items) => items.filter((item) => item.id !== id));
      this.activeId.set('');
      this.titleDraft.set('');
      this.messages.set([]);
      this.pending = null;
      this.retryAvailable.set(false);
    } catch (error) { if (version === this.scopeVersion) this.showError(error); }
    finally { if (version === this.scopeVersion) this.busy.set(false); }
  }

  send(): void {
    const message = this.draft().trim();
    if (!message || message.length > 4000 || !this.activeId() || this.busy() || this.sending()) return;
    this.proposedView.set(null);
    this.proposedHighlight.set(null);
    clearGuidance();
    const context = structuredClone(this.context);
    if (context.portal) context.controls = guidanceControls(this.document, context.portal, context.view);
    this.pending = { conversationId: this.activeId(), message, context, key: crypto.randomUUID() };
    this.draft.set('');
    this.messages.update((items) => [...items, { id: this.pending!.key, role: 'user', content: message }]);
    void this.stream(this.pending);
  }

  retry(): void {
    if (this.pending && !this.sending() && !this.busy()) void this.stream(this.pending);
  }

  cancel(): void {
    this.controller?.abort();
  }

  confirmNavigation(): void {
    const view = this.proposedView();
    if (!view || this.busy() || this.sending()) return;
    if (!window.confirm(`${this.locale.t('aiNavigationConfirm')} ${this.locale.t(view)}?`)) return;
    this.proposedView.set(null);
    this.navigate.emit(view);
  }

  showHighlight(): void {
    const proposed = this.proposedHighlight();
    if (!proposed || this.busy() || this.sending()) return;
    if (this.context.view !== proposed.view || !highlightGuidance(this.document, 'customer', proposed.view, proposed.id)) {
      this.error.set('aiHighlightUnavailable');
      this.proposedHighlight.set(null);
      return;
    }
    this.notice.set('aiHighlightShown');
    this.proposedHighlight.set(null);
    this.guidanceMinimized.set(true);
  }

  resumeChat(): void {
    clearGuidance();
    this.guidanceMinimized.set(false);
  }

  private async stream(pending: Pending): Promise<void> {
    const version = this.scopeVersion;
    const token = this.auth.getToken();
    if (!token) { this.error.set('aiSessionExpired'); return; }
    const controller = new AbortController();
    this.controller = controller;
    this.sending.set(true);
    this.retryAvailable.set(false);
    this.error.set('');
    this.notice.set('');
    const responseId = `assistant-${pending.key}`;
    this.messages.update((items) => [...items.filter((item) => item.id !== responseId), { id: responseId, role: 'assistant', content: '' }]);
    let completed = false;
    let proposed: CustomerAssistantView | null = null;
    let highlight: { id: string; view: string; label: string } | null = null;
    try {
      const result = await streamAssistant({
        url: `${this.apiBase}/conversations/${encodeURIComponent(pending.conversationId)}/messages`,
        token, key: pending.key, body: { message: pending.message, context: pending.context }, signal: controller.signal,
        onUnauthorized: (code) => { if (version === this.scopeVersion) this.auth.logout(code === 'AUTH_SESSION_REVOKED' ? 'revoked' : 'expired'); },
        onDelta: (text) => {
          if (version === this.scopeVersion) this.messages.update((items) => items.map((item) => item.id === responseId ? { ...item, content: item.content + text } : item));
        }
      });
      if (result.navigation !== undefined && !isCustomerAssistantView(result.navigation)) throw new AssistantStreamError('AI_INVALID_RESPONSE');
      if (result.highlight !== undefined) {
        const target = result.highlight;
        if (typeof target !== 'string') throw new AssistantStreamError('AI_INVALID_RESPONSE');
        const label = guidanceLabel('customer', target);
        if (!label || !pending.context.controls?.some((control) => control.id === target)) throw new AssistantStreamError('AI_INVALID_RESPONSE');
        highlight = { id: target, view: pending.context.view, label };
      }
      completed = true;
      if (version !== this.scopeVersion) return;
      this.pending = null;
      this.notice.set('aiCompleted');
      proposed = isCustomerAssistantView(result.navigation) ? result.navigation : null;
    } catch (error) {
      if (version !== this.scopeVersion) return;
      const cancelled = controller.signal.aborted;
      controller.abort();
      if (cancelled) this.notice.set('aiCancelled');
      else this.showError(error);
      this.retryAvailable.set(true);
    } finally {
      if (version === this.scopeVersion) {
        this.controller = null;
        this.sending.set(false);
        if (completed) {
          const selected = this.conversations().find((item) => item.id === pending.conversationId);
          if (selected) await this.select(selected);
          if (version === this.scopeVersion) await this.refresh();
          if (version === this.scopeVersion) this.proposedView.set(proposed);
          if (version === this.scopeVersion) this.proposedHighlight.set(highlight);
        }
      }
    }
  }

  private showError(error: unknown): void {
    const code = error instanceof AssistantStreamError ? error.code : error instanceof HttpErrorResponse ? error.error?.code : '';
    const known: Record<string, string> = {
      AI_QUOTA_EXCEEDED: 'aiQuotaExceeded', AI_GLOBAL_QUOTA_EXCEEDED: 'aiGlobalQuotaExceeded',
      AI_NOT_ENABLED: 'aiDisabled', AI_GLOBAL_NOT_ENABLED: 'aiDisabled', AI_NOT_CONFIGURED: 'aiUnavailable',
      AI_REQUEST_IN_PROGRESS: 'aiInProgress', AI_OUTCOME_UNKNOWN: 'aiUnknown', AI_RATE_LIMITED: 'aiRateLimited',
      AI_CONVERSATION_NOT_FOUND: 'aiConversationMissing'
    };
    this.error.set(known[code] ?? 'aiError');
  }

  balance(): string {
    const quota = this.quota();
    if (!quota?.monthlyLimitMicros) return '—';
    const value = BigInt(quota.monthlyLimitMicros) + BigInt(quota.topupMicros) - BigInt(quota.spentMicros) - BigInt(quota.reservedMicros);
    const positive = value > 0n ? value : 0n;
    return `$${positive / 1000000n}.${(positive % 1000000n).toString().padStart(6, '0')} USD`;
  }
}
