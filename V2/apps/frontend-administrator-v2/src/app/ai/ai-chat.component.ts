import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { V2AuthService } from '../auth/v2-auth.service';
import { LocalizationService } from '../core/localization.service';
import { AssistantStreamError, streamAssistant } from '../../../../../packages/shared-ui/src/assistant-stream';
import { AdminAssistantView, isAdminAssistantView } from '../../../../../packages/shared-ui/src/assistant-navigation';
import { GuidanceControl, clearGuidance, guidanceControls, guidanceLabel, highlightGuidance } from '../../../../../packages/shared-ui/src/assistant-guidance';

interface Conversation { id: string; title: string }
interface Message { id: string; role: 'user' | 'assistant'; content: string; status?: string }
interface Quota { enabled: boolean; monthlyLimitMicros: string | null; spentMicros: string; reservedMicros: string; topupMicros?: string }
interface Context { portal?: 'admin'; view: string; controls?: GuidanceControl[] }
interface Pending { conversationId: string; message: string; key: string; context: Context }

@Component({
  selector: 'app-ai-chat',
  imports: [FormsModule],
  templateUrl: './ai-chat.component.html',
  styleUrl: './ai-chat.component.css'
})
export class AiChatComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) apiBase = '';
  @Input() context: Context = { view: 'overview' };
  @Output() readonly navigate = new EventEmitter<AdminAssistantView>();
  @Output() readonly guidanceShown = new EventEmitter<void>();
  private readonly http = inject(HttpClient);
  private readonly auth = inject(V2AuthService);
  private readonly document = inject(DOCUMENT);
  readonly locale = inject(LocalizationService);
  readonly quota = signal<Quota | null>(null);
  readonly conversations = signal<Conversation[]>([]);
  readonly messages = signal<Message[]>([]);
  readonly busy = signal(false);
  readonly sending = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly retryAvailable = signal(false);
  readonly proposedView = signal<AdminAssistantView | null>(null);
  readonly proposedHighlight = signal<{ id: string; view: string; label: string } | null>(null);
  selected = '';
  title = '';
  draft = '';
  private version = 0;
  private controller: AbortController | null = null;
  private pending: Pending | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['context'] && changes['context'].previousValue?.view !== this.context.view) {
      clearGuidance();
      this.proposedHighlight.set(null);
    }
    if (!changes['apiBase']) return;
    this.version++;
    this.controller?.abort();
    this.controller = null;
    this.pending = null;
    this.proposedView.set(null);
    this.proposedHighlight.set(null);
    clearGuidance();
    this.selected = '';
    this.title = '';
    this.draft = '';
    this.quota.set(null);
    this.conversations.set([]);
    this.messages.set([]);
    this.busy.set(false);
    this.sending.set(false);
    this.error.set('');
    this.notice.set('');
    this.retryAvailable.set(false);
    if (this.apiBase) void this.refresh();
  }

  ngOnDestroy(): void {
    this.version++;
    this.controller?.abort();
    clearGuidance();
  }

  private showError(error: unknown): void {
    const code = error instanceof AssistantStreamError ? error.code : error instanceof HttpErrorResponse ? error.error?.code : '';
    const messages: Record<string, string> = {
      AI_GLOBAL_QUOTA_EXCEEDED: 'aiGlobalExhausted', AI_QUOTA_EXCEEDED: 'aiChatQuota',
      AI_OUTCOME_UNKNOWN: 'aiChatUnknown', AI_REQUEST_IN_PROGRESS: 'aiChatPending',
      AI_NOT_CONFIGURED: 'aiNotConfigured', AI_GLOBAL_NOT_ENABLED: 'aiChatDisabled', AI_NOT_ENABLED: 'aiChatDisabled'
    };
    this.error.set(messages[code] ?? 'aiError');
  }

  async refresh(): Promise<void> {
    if (this.busy() || this.sending()) return;
    const version = this.version;
    this.busy.set(true);
    this.error.set('');
    try {
      const [quota, list] = await Promise.all([
        firstValueFrom(this.http.get<Quota>(`${this.apiBase}/quota`)),
        firstValueFrom(this.http.get<{ conversations: Conversation[] }>(`${this.apiBase}/conversations`))
      ]);
      if (version !== this.version) return;
      this.quota.set(quota);
      this.conversations.set(list.conversations);
    } catch (error) { if (version === this.version) this.showError(error); }
    finally { if (version === this.version) this.busy.set(false); }
  }

  async create(): Promise<void> {
    if (this.busy() || this.sending()) return;
    const version = this.version;
    this.busy.set(true);
    this.error.set('');
    this.proposedView.set(null);
    this.proposedHighlight.set(null);
    try {
      const conversation = await firstValueFrom(this.http.post<Conversation>(`${this.apiBase}/conversations`, {}));
      if (version !== this.version) return;
      this.conversations.update((items) => [conversation, ...items]);
      this.selected = conversation.id;
      this.title = conversation.title;
      this.messages.set([]);
      this.pending = null;
      this.retryAvailable.set(false);
    } catch (error) { if (version === this.version) this.showError(error); }
    finally { if (version === this.version) this.busy.set(false); }
  }

  async select(id: string): Promise<void> {
    if (!id || this.busy() || this.sending()) return;
    const version = this.version;
    this.busy.set(true);
    this.error.set('');
    this.proposedView.set(null);
    this.proposedHighlight.set(null);
    try {
      const result = await firstValueFrom(this.http.get<{ conversation: Conversation; messages: Message[] }>(
        `${this.apiBase}/conversations/${encodeURIComponent(id)}`));
      if (version !== this.version) return;
      this.selected = result.conversation.id;
      this.title = result.conversation.title;
      this.messages.set(result.messages);
      this.pending = null;
      this.retryAvailable.set(false);
    } catch (error) { if (version === this.version) this.showError(error); }
    finally { if (version === this.version) this.busy.set(false); }
  }

  async rename(): Promise<void> {
    const id = this.selected;
    const title = this.title.trim();
    if (!id || !title || this.busy() || this.sending()) return;
    const version = this.version;
    this.busy.set(true);
    this.error.set('');
    try {
      const updated = await firstValueFrom(this.http.patch<Conversation>(`${this.apiBase}/conversations/${encodeURIComponent(id)}`, { title }));
      if (version !== this.version) return;
      this.title = updated.title;
      this.conversations.update((items) => items.map((item) => item.id === id ? updated : item));
    } catch (error) { if (version === this.version) this.showError(error); }
    finally { if (version === this.version) this.busy.set(false); }
  }

  async remove(): Promise<void> {
    const id = this.selected;
    if (!id || this.busy() || this.sending() || !window.confirm(this.locale.t('aiChatDeleteConfirm'))) return;
    const version = this.version;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.http.delete(`${this.apiBase}/conversations/${encodeURIComponent(id)}`));
      if (version !== this.version) return;
      this.conversations.update((items) => items.filter((item) => item.id !== id));
      this.selected = '';
      this.title = '';
      this.messages.set([]);
      this.pending = null;
      this.retryAvailable.set(false);
    } catch (error) { if (version === this.version) this.showError(error); }
    finally { if (version === this.version) this.busy.set(false); }
  }

  send(): void {
    const message = this.draft.trim();
    if (!message || message.length > 4000 || !this.selected || this.busy() || this.sending()) return;
    this.proposedView.set(null);
    this.proposedHighlight.set(null);
    clearGuidance();
    const context = structuredClone(this.context);
    if (context.portal) context.controls = guidanceControls(this.document, context.portal, context.view);
    this.pending = { conversationId: this.selected, message, key: crypto.randomUUID(), context };
    this.draft = '';
    this.messages.update((items) => [...items, { id: this.pending!.key, role: 'user', content: message }]);
    void this.stream(this.pending);
  }

  retry(): void { if (this.pending && !this.busy() && !this.sending()) void this.stream(this.pending); }
  cancel(): void { this.controller?.abort(); }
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
    if (this.context.view !== proposed.view || !highlightGuidance(this.document, 'admin', proposed.view, proposed.id)) {
      this.error.set('aiHighlightUnavailable');
      this.proposedHighlight.set(null);
      return;
    }
    this.notice.set('aiHighlightShown');
    this.proposedHighlight.set(null);
    this.guidanceShown.emit();
  }
  resumeChat(): void { clearGuidance(); }

  private async stream(pending: Pending): Promise<void> {
    const token = this.auth.getToken();
    if (!token) { this.error.set('aiChatSession'); return; }
    const version = this.version;
    const controller = new AbortController();
    this.controller = controller;
    this.sending.set(true);
    this.error.set('');
    this.notice.set('');
    this.retryAvailable.set(false);
    const responseId = `assistant-${pending.key}`;
    this.messages.update((items) => [...items.filter((item) => item.id !== responseId), { id: responseId, role: 'assistant', content: '' }]);
    let completed = false;
    let proposed: AdminAssistantView | null = null;
    let highlight: { id: string; view: string; label: string } | null = null;
    try {
      const result = await streamAssistant({
        url: `${this.apiBase}/conversations/${encodeURIComponent(pending.conversationId)}/messages`,
        token, key: pending.key, signal: controller.signal, body: { message: pending.message, context: pending.context },
        onUnauthorized: (code) => { if (version === this.version) this.auth.logout(code === 'AUTH_SESSION_REVOKED' ? 'revoked' : 'expired'); },
        onDelta: (text) => {
          if (version === this.version) this.messages.update((items) => items.map((item) => item.id === responseId ? { ...item, content: item.content + text } : item));
        }
      });
      if (result.navigation !== undefined && !isAdminAssistantView(result.navigation)) throw new AssistantStreamError('AI_INVALID_RESPONSE');
      if (result.highlight !== undefined) {
        const target = result.highlight;
        if (typeof target !== 'string') throw new AssistantStreamError('AI_INVALID_RESPONSE');
        const label = guidanceLabel('admin', target);
        if (!label || !pending.context.controls?.some((control) => control.id === target)) throw new AssistantStreamError('AI_INVALID_RESPONSE');
        highlight = { id: target, view: pending.context.view, label };
      }
      if (version !== this.version) return;
      completed = true;
      this.pending = null;
      this.notice.set('aiChatCompleted');
      proposed = isAdminAssistantView(result.navigation) ? result.navigation : null;
    } catch (error) {
      if (version !== this.version) return;
      const cancelled = controller.signal.aborted;
      controller.abort();
      if (cancelled) this.notice.set('aiChatCancelled');
      else this.showError(error);
      this.retryAvailable.set(true);
    } finally {
      if (version === this.version) {
        this.controller = null;
        this.sending.set(false);
        if (completed) {
          await this.select(pending.conversationId);
          if (version === this.version) await this.refresh();
          if (version === this.version) this.proposedView.set(proposed);
          if (version === this.version) this.proposedHighlight.set(highlight);
        }
      }
    }
  }

  balance(): string {
    const quota = this.quota();
    if (!quota?.monthlyLimitMicros) return '—';
    const amount = BigInt(quota.monthlyLimitMicros) + BigInt(quota.topupMicros ?? '0') - BigInt(quota.spentMicros) - BigInt(quota.reservedMicros);
    const value = amount > 0n ? amount : 0n;
    return `$${value / 1000000n}.${(value % 1000000n).toString().padStart(6, '0')} USD`;
  }
}
