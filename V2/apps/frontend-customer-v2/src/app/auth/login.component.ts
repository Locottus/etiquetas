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
  readonly sessionNotice = computed(() => {
    const reason = this.auth.endReason();
    return reason ? this.locale.t(reason === 'revoked' ? 'sessionRevoked' : 'sessionExpired') : null;
  });
  readonly activeHeroImage = signal(0);
  readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(12)] })
  });

  constructor(private readonly auth: V2AuthService, destroyRef: DestroyRef) {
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
}