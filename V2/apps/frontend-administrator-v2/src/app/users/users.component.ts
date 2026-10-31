import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { LocalizationService } from '../core/localization.service';
import { V2AuthService } from '../auth/v2-auth.service';
import { LifecycleService, StatusChange } from '../core/lifecycle.service';
import { StatusToggleComponent } from '../shared/status-toggle.component';

interface ManagedUser {
  id: string;
  email: string;
  displayName: string;
  role: 'platform_admin' | 'customer';
  companyId: string | null;
  companyName: string | null;
  active: boolean;
}

function passwordValidator(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && control.value.length >= 12 &&
    new TextEncoder().encode(control.value).length <= 72 ? null : { password: true };
}

function matchingPasswords(control: AbstractControl): ValidationErrors | null {
  return control.get('newPassword')?.value === control.get('confirmation')?.value ? null : { mismatch: true };
}

function passwordForm(own: boolean) {
  return new FormGroup({
    currentPassword: new FormControl('', { nonNullable: true, validators: own ? [Validators.required] : [] }),
    newPassword: new FormControl('', { nonNullable: true, validators: [passwordValidator] }),
    confirmation: new FormControl('', { nonNullable: true, validators: [Validators.required] })
  }, { validators: matchingPasswords });
}

@Component({
  selector: 'app-users',
  imports: [ReactiveFormsModule, StatusToggleComponent],
  templateUrl: './users.component.html',
  styleUrl: './users.component.css'
})
export class UsersComponent {
  readonly locale = inject(LocalizationService);
  readonly auth = inject(V2AuthService);
  private readonly http = inject(HttpClient);
  private readonly lifecycle = inject(LifecycleService);
  private readonly destroyRef = inject(DestroyRef);
  readonly users = signal<ManagedUser[]>([]);
  readonly companies = signal<{ id: string; name: string }[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly offset = signal(0);
  readonly hasMore = signal(false);
  readonly selectedUser = signal<ManagedUser | null>(null);
  readonly createForm = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(254)] }),
    displayName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(180)] }),
    role: new FormControl<'platform_admin' | 'customer'>('customer', { nonNullable: true }),
    companyId: new FormControl('', { nonNullable: true }),
    newPassword: new FormControl('', { nonNullable: true, validators: [passwordValidator] }),
    confirmation: new FormControl('', { nonNullable: true, validators: [Validators.required] })
  }, { validators: matchingPasswords });
  readonly resetForm = passwordForm(false);
  readonly ownForm = passwordForm(true);

  constructor() {
    void this.load();
  }

  async load(offset = this.offset()): Promise<void> {
    if (this.loading() || this.saving()) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [users, companies] = await Promise.all([
        firstValueFrom(this.http.get<{ users: ManagedUser[]; hasMore: boolean }>('/api/v2/admin/users', { params: { offset } })),
        firstValueFrom(this.http.get<{ companies: { id: string; name: string }[] }>('/api/v2/admin/users/companies'))
      ]);
      if (this.destroyRef.destroyed) return;
      this.users.set(users.users);
      this.companies.set(companies.companies);
      this.hasMore.set(users.hasMore);
      this.offset.set(offset);
    } catch (error) {
      if (!this.destroyRef.destroyed) this.setError(error);
    } finally {
      this.loading.set(false);
    }
  }

  selectUser(user: ManagedUser): void {
    this.selectedUser.set(user);
    this.resetForm.reset();
    this.message.set(null);
    this.error.set(null);
  }

  async createUser(): Promise<void> {
    if (this.createForm.invalid || this.saving() || this.loading()) {
      this.createForm.markAllAsTouched();
      return;
    }
    const value = this.createForm.getRawValue();
    if (!value.displayName.trim() || (value.role === 'customer' && !value.companyId)) {
      this.error.set(this.locale.t('userCompanyRequired'));
      return;
    }
    await this.mutate(async () => {
      await firstValueFrom(this.http.post('/api/v2/admin/users', {
        email: value.email.trim(), displayName: value.displayName.trim(), role: value.role,
        companyId: value.role === 'customer' ? value.companyId : null, password: value.newPassword
      }));
      this.createForm.reset();
      this.message.set(this.locale.t('userCreated'));
    });
    if (!this.error() && !this.destroyRef.destroyed) await this.load(0);
  }

  async changePassword(own: boolean): Promise<void> {
    const form = own ? this.ownForm : this.resetForm;
    if (form.invalid || this.saving() || this.loading()) {
      form.markAllAsTouched();
      return;
    }
    const user = this.selectedUser();
    if (!own && !user) return;
    const value = form.getRawValue();
    await this.mutate(async () => {
      await firstValueFrom(this.http.patch(
        own ? '/api/v2/auth/password' : `/api/v2/admin/users/${user?.id}/password`,
        own ? { currentPassword: value.currentPassword, newPassword: value.newPassword } : { newPassword: value.newPassword }
      ));
      form.reset();
      this.selectedUser.set(null);
      this.message.set(this.locale.t('passwordUpdated'));
      if (own || user?.id === this.auth.user()?.id) this.auth.logout();
    });
  }

  async changeStatus(user: ManagedUser, change: StatusChange): Promise<void> {
    if (this.saving() || this.loading()) return;
    await this.mutate(async () => {
      const updated = await this.lifecycle.setUserStatus(user.id, change);
      this.users.update((users) => users.map((item) => (item.id === user.id ? { ...item, active: updated.active } : item)));
      this.message.set(this.locale.t(updated.active ? 'userReactivated' : 'userDeactivated'));
    });
  }

  private async mutate(action: () => Promise<void>): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    try {
      await action();
    } catch (error) {
      this.setError(error);
    } finally {
      this.saving.set(false);
    }
  }

  private setError(error: unknown): void {
    const body = error instanceof HttpErrorResponse ? error.error as { code?: unknown; title?: unknown } | null : null;
    const known = typeof body?.code === 'string' ? this.locale.t(`lifecycle_${body.code}`) : '';
    if (known && typeof body?.code === 'string' && known !== `lifecycle_${body.code}`) {
      this.error.set(known);
      return;
    }
    const title: unknown = body?.title;
    this.error.set(typeof title === 'string' ? title : this.locale.t('userRequestFailed'));
  }
}
