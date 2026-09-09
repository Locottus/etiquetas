import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from './core/services/auth.service';
import { LanguageCode, LocalizationService } from './core/services/localization.service';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly locale = inject(LocalizationService);

  protected readonly title = signal('Pagina Administrador');
  protected readonly isAuthenticated = this.authService.isAuthenticated;
  protected readonly mobileMenuOpen = signal(false);
  protected readonly nav = computed(() => [
    { label: this.locale.t('navDashboard'), path: '/dashboard' },
    { label: this.locale.t('navLabels'), path: '/labels' },
    { label: this.locale.t('navProducts'), path: '/products' },
    { label: this.locale.t('navTemplates'), path: '/templates' },
    { label: this.locale.t('navFiles'), path: '/files' },
    { label: this.locale.t('navAccessPoints'), path: '/access-points' },
    { label: this.locale.t('navCompanies'), path: '/companies' },
    { label: this.locale.t('navUsers'), path: '/users' },
    { label: this.locale.t('navSettings'), path: '/settings' },
    { label: 'Textos UI', path: '/ui-text-customizations' },
    { label: 'Campos visibles', path: '/field-visibility' }
  ]);

  protected toggleMobileMenu(): void {
    this.mobileMenuOpen.update((current) => !current);
  }

  protected closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  protected logout(): void {
    this.closeMobileMenu();
    this.authService.logout();
    void this.router.navigate(['/login']);
  }

  protected changeLanguage(language: string): void {
    this.locale.setLanguage(language as LanguageCode);
  }
}
