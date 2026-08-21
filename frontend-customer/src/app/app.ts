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

  protected readonly isAuthenticated = this.authService.isAuthenticated;
  protected readonly mobileMenuOpen = signal(false);
  protected readonly nav = computed(() => [
    { label: this.locale.t('navDashboard'), path: '/dashboard' },
    { label: this.locale.t('navLabels'), path: '/labels' },
    { label: this.locale.t('navProducts'), path: '/products' },
    { label: this.locale.t('navStores'), path: '/stores' },
    { label: this.locale.t('navHandheld'), path: '/handheld' }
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
