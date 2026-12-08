import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideArrowRight, LucideShieldCheck } from '@lucide/angular';
import { V2AuthService } from './v2-auth.service';
import { LocalizationService } from '../core/localization.service';

@Component({
  selector: 'app-customer-login',
  standalone: true,
  imports: [ReactiveFormsModule, LucideArrowRight, LucideShieldCheck],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent {
  readonly locale = inject(LocalizationService);
  readonly authenticated = output<void>();
  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly recoveryMode = signal(false);
  readonly resetToken = signal<string | null>(null);
  readonly recoverySent = signal(false);
  readonly passwordReset = signal(false);
  readonly sessionNotice = computed(() => {
    const reason = this.auth.endReason();
    return reason ? this.locale.t(reason === 'revoked' ? 'sessionRevoked' : 'sessionExpired') : null;
  });
  readonly activeHeroImage = signal(0);
  readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(12)] })
  });
  readonly recoveryForm = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(254)] }),
  });
  readonly resetForm = new FormGroup({
    newPassword: new FormControl('', { nonNullable: true, validators: [
      Validators.required,
      Validators.minLength(12),
      Validators.maxLength(72),
      (control) => new TextEncoder().encode(control.value ?? '').length > 72 ? { maxBytes: true } : null,
    ] }),
    confirmation: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  constructor(private readonly auth: V2AuthService, destroyRef: DestroyRef) {
    if (typeof window !== 'undefined') {
      const token = new URLSearchParams(window.location.search).get('resetToken');
      if (token) {
        this.resetToken.set(token);
        this.recoveryMode.set(true);
      }
    }
    if (typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const timer = window.setInterval(() => this.activeHeroImage.update((image) => (image + 1) % 3), 10_000);
      destroyRef.onDestroy(() => window.clearInterval(timer));
    }
  }

  async submit(): Promise<void> {
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    const result = await this.auth.login(this.form.controls.email.value, this.form.controls.password.value);
    this.loading.set(false);
    if (!result.success) {
      this.errorMessage.set(result.failure === 'network' ? this.locale.t('networkError')
        : result.failure === 'rateLimited' ? this.locale.t('loginRateLimited')
        : result.message?.toLowerCase().includes('not assigned') ? this.locale.t('unauthorized')
        : this.locale.t('loginError'));
      return;
    }

    this.authenticated.emit();
  }

  startRecovery(): void {
    this.errorMessage.set(null);
    this.recoverySent.set(false);
    this.recoveryMode.set(true);
  }

  async requestReset(): Promise<void> {
    if (this.recoveryForm.invalid || this.loading()) {
      this.recoveryForm.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      await this.auth.requestPasswordReset(this.recoveryForm.controls.email.value.trim());
      this.recoverySent.set(true);
    } catch {
      this.errorMessage.set(this.locale.t('networkError'));
    } finally {
      this.loading.set(false);
    }
  }

  async submitReset(): Promise<void> {
    if (this.resetForm.invalid || this.loading() || this.resetForm.controls.newPassword.value !== this.resetForm.controls.confirmation.value) {
      this.resetForm.markAllAsTouched();
      return;
    }
    const token = this.resetToken();
    if (!token) {
      this.errorMessage.set(this.locale.t('resetLinkInvalid'));
      return;
    }
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      await this.auth.resetPassword(token, this.resetForm.controls.newPassword.value);
      this.passwordReset.set(true);
      this.resetToken.set(null);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('resetToken');
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch (error) {
      this.errorMessage.set(error instanceof HttpErrorResponse && error.status === 0
        ? this.locale.t('networkError')
        : this.locale.t('resetLinkInvalid'));
    } finally {
      this.loading.set(false);
    }
  }

  backToSignIn(): void {
    this.passwordReset.set(false);
    this.recoveryMode.set(false);
    this.recoverySent.set(false);
    this.errorMessage.set(null);
    this.resetForm.reset({ newPassword: '', confirmation: '' });
  }
}