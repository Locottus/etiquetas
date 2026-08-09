import { Component, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { AuthService } from '../core/services/auth.service';
import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <section class="login-card">
      <div>
        <p class="eyebrow">{{ locale.t('secureAccess') }}</p>
        <h1>{{ locale.t('signInTitle') }}</h1>
        <p>{{ locale.t('signInHint') }}</p>
      </div>

      <form [formGroup]="form" (ngSubmit)="submit()">
        <label>
          {{ locale.t('email') }}
          <input type="email" formControlName="email" placeholder="you@company.com" />
        </label>

        <label>
          {{ locale.t('password') }}
          <input type="password" formControlName="password" placeholder="your password" />
        </label>

        @if (errorMessage()) {
          <p class="error">{{ errorMessage() }}</p>
        }

        <button type="submit" [disabled]="form.invalid">{{ locale.t('submitLogin') }}</button>
      </form>
    </section>
  `,
  styles: `
    :host { display: grid; place-items: center; min-height: 100%; }
    .login-card { width: min(100%, 420px); display: grid; gap: 1rem; border: 1px solid #cad8e1; border-radius: 16px; padding: 1.25rem; background: rgba(255, 255, 255, 0.94); }
    .eyebrow { margin: 0; text-transform: uppercase; letter-spacing: 0.12em; color: #0fb3c8; font-size: 0.78rem; }
    h1 { margin: 0.2rem 0; }
    p { margin: 0; color: #536273; }
    form { display: grid; gap: 0.9rem; }
    label { display: grid; gap: 0.35rem; font-weight: 600; color: #0f2238; }
    input { border: 1px solid #cad8e1; border-radius: 10px; padding: 0.8rem 0.9rem; font: inherit; }
    button { border: 0; border-radius: 10px; padding: 0.9rem 1rem; background: linear-gradient(120deg, #0f2238, #0fb3c8); color: white; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    .error { color: #c53030; font-weight: 600; }
  `
})
export class LoginPageComponent {
  private readonly formBuilder = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  protected readonly locale = inject(LocalizationService);
  private readonly router = inject(Router);

  protected readonly errorMessage = signal('');
  protected readonly form = this.formBuilder.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]]
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const result = await this.authService.login({
      email: this.form.controls.email.value ?? '',
      password: this.form.controls.password.value ?? ''
    }, { requireAdministrator: true });

    if (!result.success) {
      this.errorMessage.set(result.message || this.locale.t('invalidCredentials'));
      return;
    }

    this.errorMessage.set('');
    void this.router.navigate(['/dashboard']);
  }
}