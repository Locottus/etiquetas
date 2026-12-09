import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LoginComponent } from './login.component';
import { V2AuthService } from './v2-auth.service';

describe('LoginComponent portal identification', () => {
  beforeEach(async () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [{
        provide: V2AuthService,
        useValue: {
          endReason: signal(null),
          login: vi.fn(),
          requestPasswordReset: vi.fn().mockResolvedValue(undefined),
          resetPassword: vi.fn().mockResolvedValue(undefined),
        }
      }]
    }).compileComponents();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('identifies the administrator portal and V2 in every supported language', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const expectedLabels = {
      en: 'Administrator portal',
      es: 'Portal de administradores',
      fr: 'Portail des administrateurs',
      pt: 'Portal de administradores'
    };
    for (const language of fixture.componentInstance.locale.availableLanguages) {
      fixture.componentInstance.locale.setLanguage(language.code);
      fixture.detectChanges();
      const badge = (fixture.nativeElement as HTMLElement).querySelector('.portal-badge');
      expect(badge?.querySelector('span')?.textContent).toBe(expectedLabels[language.code]);
      expect(badge?.querySelector('strong')?.textContent).toBe('V2');
    }
    fixture.destroy();
  });
});
