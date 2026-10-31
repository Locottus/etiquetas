import { Component, inject, input, output, signal } from '@angular/core';
import { LocalizationService } from '../core/localization.service';
import { StatusChange } from '../core/lifecycle.service';

// Two-step, inline status change: deactivation requires a reason that is stored in the audit log.
@Component({
  selector: 'app-status-toggle',
  template: `
    <span class="status-pill" [class.inactive]="!active()">{{ locale.t(active() ? 'entityActive' : 'entityInactive') }}</span>
    @if (confirming()) {
      <div class="status-confirm" role="group" [attr.aria-label]="locale.t(active() ? 'deactivateConfirm' : 'reactivateConfirm') + ' ' + name()">
        <p>{{ locale.t(active() ? 'deactivateHelp' : 'reactivateHelp') }} <strong>{{ name() }}</strong></p>
        <label>{{ locale.t(active() ? 'deactivateReason' : 'reactivateReason') }}
          <textarea rows="2" maxlength="500" [value]="reason()" (input)="reason.set($any($event.target).value)"></textarea>
        </label>
        <div class="status-actions">
          <button type="button" class="danger" [disabled]="busy() || (active() && reason().trim().length < 3)" (click)="confirm()">
            {{ locale.t(active() ? 'deactivate' : 'reactivate') }}
          </button>
          <button type="button" [disabled]="busy()" (click)="cancel()">{{ locale.t('cancel') }}</button>
        </div>
      </div>
    } @else {
      <button type="button" class="status-button" [disabled]="busy() || disabled()" [attr.aria-label]="locale.t(active() ? 'deactivate' : 'reactivate') + ' ' + name()" (click)="confirming.set(true)">
        {{ locale.t(active() ? 'deactivate' : 'reactivate') }}
      </button>
    }
  `,
  styles: [`
    :host { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: flex-end; }
    .status-pill { padding: 3px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; background: var(--v2-lime, #d9f99d); color: var(--v2-ink, #111); }
    .status-pill.inactive { background: #f3f4f6; color: var(--v2-coral, #c2410c); }
    .status-confirm { flex-basis: 100%; display: grid; gap: 8px; padding: 12px; border: 1px solid var(--v2-line, #ddd); border-radius: 4px; background: #fffbeb; }
    .status-confirm p { margin: 0; }
    label { display: grid; gap: 6px; }
    textarea { width: 100%; padding: 6px; border: 1px solid var(--v2-line, #ddd); border-radius: 4px; font: inherit; }
    .status-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    button { padding: 7px 12px; border: 1px solid var(--v2-line, #ddd); border-radius: 4px; background: white; cursor: pointer; }
    button.danger { background: #fee2e2; }
    button:disabled { opacity: .5; cursor: default; }
  `]
})
export class StatusToggleComponent {
  readonly locale = inject(LocalizationService);
  readonly active = input.required<boolean>();
  readonly name = input.required<string>();
  readonly busy = input(false);
  readonly disabled = input(false);
  readonly changed = output<StatusChange>();
  readonly confirming = signal(false);
  readonly reason = signal('');

  confirm(): void {
    const reason = this.reason().trim();
    this.changed.emit({ active: !this.active(), reason: reason || null });
    this.cancel();
  }

  cancel(): void {
    this.confirming.set(false);
    this.reason.set('');
  }
}
