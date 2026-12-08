import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LoginComponent } from './login.component';
import { V2AuthService } from './v2-auth.service';

describe('LoginComponent portal identification', () => {
  const auth = {
    endReason: signal(null),
    requestPasswordReset: vi.fn().mockResolvedValue(undefined),
    resetPassword: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    auth.requestPasswordReset.mockClear();
    auth.resetPassword.mockClear();
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [{ provide: V2AuthService, useValue: auth }]
    }).compileComponents();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('identifies the customer portal and V2 in every supported language', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    for (const language of fixture.componentInstance.locale.availableLanguages) {
      fixture.componentInstance.locale.setLanguage(language.code);
      fixture.detectChanges();
      const badge = (fixture.nativeElement as HTMLElement).querySelector('.portal-badge');
      expect(badge?.textContent).toContain(fixture.componentInstance.locale.t('portal'));
      expect(badge?.querySelector('strong')?.textContent).toBe('V2');
    }
    fixture.destroy();
  });

  it('submits a recovery request and shows the generic acknowledgement', async () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    component.recoveryForm.controls.email.setValue('customer@example.com');
    component.startRecovery();
    await component.requestReset();
    fixture.detectChanges();

    expect(auth.requestPasswordReset).toHaveBeenCalledWith('customer@example.com');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(component.locale.t('recoveryRequestAccepted'));
    fixture.destroy();
  });

  it('submits a valid reset and returns to sign in after success', async () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    component.resetToken.set('single-use-token');
    component.resetForm.setValue({ newPassword: 'new-secure-password', confirmation: 'new-secure-password' });
    await component.submitReset();

    expect(auth.resetPassword).toHaveBeenCalledWith('single-use-token', 'new-secure-password');
    expect(component.passwordReset()).toBe(true);
    component.backToSignIn();
    expect(component.passwordReset()).toBe(false);
    expect(component.recoveryMode()).toBe(false);
    fixture.destroy();
  });
});
