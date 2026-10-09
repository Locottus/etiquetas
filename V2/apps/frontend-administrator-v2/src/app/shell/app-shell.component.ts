import { Component, inject, signal } from '@angular/core';
import {
  LucideActivity,
  LucideBoxes,
  LucideBuilding2,
  LucideCable,
  LucideCircleHelp,
  LucideLayoutDashboard,
  LucideLogOut,
  LucideRefreshCw,
  LucideScanLine
} from '@lucide/angular';
import { BackendStatusService } from '../core/backend-status.service';
import { DemoAdminService } from '../core/demo-admin.service';
import { LoginComponent } from '../auth/login.component';
import { V2AuthService } from '../auth/v2-auth.service';
import { LocalizationService } from '../core/localization.service';
import { UsersComponent } from '../users/users.component';

type AdminView = 'overview' | 'companies' | 'providers' | 'connections' | 'routing' | 'operations' | 'users';

@Component({
  selector: 'app-root',
  imports: [
    LucideActivity,
    LucideBoxes,
    LucideBuilding2,
    LucideCable,
    LucideCircleHelp,
    LucideLayoutDashboard,
    LucideLogOut,
    LucideRefreshCw,
    LucideScanLine,
    LoginComponent,
    UsersComponent
  ],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.css'
})
export class AppShellComponent {
  readonly status: BackendStatusService;
  readonly demo: DemoAdminService;
  readonly auth: V2AuthService;
  readonly locale = inject(LocalizationService);
  readonly activeView = signal<AdminView>('overview');
  readonly mobileMenuOpen = signal(false);

  constructor(status: BackendStatusService, demo: DemoAdminService, auth: V2AuthService) {
    this.status = status;
    this.demo = demo;
    this.auth = auth;
    if (this.auth.isAuthenticated()) void this.demo.load();
  }

  setView(view: AdminView): void {
    this.activeView.set(view);
    this.mobileMenuOpen.set(false);
    if (view !== 'users' && this.auth.isAuthenticated()) void this.demo.load();
  }

  refresh(): void {
    void this.status.refresh();
    if (this.auth.isAuthenticated()) void this.demo.load();
  }

  onAuthenticated(): void {
    this.activeView.set('overview');
    void this.demo.load();
  }

  logout(): void {
    this.auth.logout();
    this.demo.clear();
  }

  changeLanguage(language: string): void {
    this.locale.setLanguage(language);
  }
}