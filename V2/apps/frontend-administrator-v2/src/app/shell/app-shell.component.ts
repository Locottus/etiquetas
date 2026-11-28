import { afterRenderEffect, Component, computed, ElementRef, HostListener, inject, signal, viewChild } from '@angular/core';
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
import { DemoAdminService, RoutedLabel } from '../core/demo-admin.service';
import { LoginComponent } from '../auth/login.component';
import { V2AuthService } from '../auth/v2-auth.service';
import { LocalizationService } from '../core/localization.service';
import { UsersComponent } from '../users/users.component';
import { CompaniesComponent } from '../companies/companies.component';
import { ProviderSetupComponent } from '../providers/provider-setup.component';

import { ProviderConnectionsComponent } from '../provider-connections/provider-connections.component';

import { AccessPointsComponent } from '../provider-resources/access-points.component';
import { ProviderTemplatesComponent } from '../provider-resources/provider-templates.component';
import { ProviderMediaComponent } from '../provider-resources/provider-media.component';
import { ProviderImportComponent } from '../provider-resources/provider-import.component';
import { OperationsComponent } from '../operations/operations.component';
import { PricesComponent } from '../prices/prices.component';
import { AiAdminComponent } from '../ai/ai-admin.component';
import { AiChatComponent } from '../ai/ai-chat.component';

const adminRoutes = {
  operations: '#/admin/operations',
  providerImport: '#/admin/import',
  providerConnections: '#/admin/provider-connections',
  prices: '#/admin/prices',
  accessPoints: '#/admin/access-points',
  providerTemplates: '#/admin/templates',
  providerMedia: '#/admin/media'
};
function routedView(): AdminView {
  return (Object.entries(adminRoutes).find(([, path]) => path === window.location.hash)?.[0] as AdminView) ?? 'overview';
}

type AdminView = 'aiTitle' | 'providerImport' | 'accessPoints' | 'providerTemplates' | 'providerMedia' | 'providerConnections' | 'prices' | 'overview' | 'companies' | 'providers' | 'connections' | 'routing' | 'operations' | 'users';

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
    UsersComponent,
    CompaniesComponent,
    ProviderSetupComponent,
    ProviderConnectionsComponent,
    AccessPointsComponent,
    ProviderTemplatesComponent,
    ProviderMediaComponent,
    ProviderImportComponent,
    OperationsComponent,
    PricesComponent,
    AiAdminComponent,
    AiChatComponent
  ],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.css'
})
export class AppShellComponent {
  readonly status: BackendStatusService;
  readonly demo: DemoAdminService;
  readonly auth: V2AuthService;
  readonly locale = inject(LocalizationService);
  readonly activeView = signal<AdminView>(routedView());
  readonly mobileMenuOpen = signal(false);
  readonly assistantOpen = signal(false);
  readonly assistantMinimized = signal(false);
  readonly searchQuery = signal('');
  readonly providerFilter = signal('');
  readonly displayLimit = signal(50);
  readonly routeTargets = signal<Partial<Record<string, string>>>({});
  readonly routeIdentities = signal<Partial<Record<string, string>>>({});
  private readonly navigation = viewChild<ElementRef<HTMLElement>>('navigation');
  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly content = viewChild<ElementRef<HTMLElement>>('content');
  private restoreMenuFocus = false;
  private focusContent = false;
  readonly filteredProviders = computed(() => this.demo.providers().filter((provider) =>
    this.matchesSearch([provider.displayName, provider.code, provider.adapterKey])));
  readonly filteredConnections = computed(() => this.demo.connections().filter((connection) =>
    (!this.providerFilter() || connection.providerCode === this.providerFilter()) &&
    this.matchesSearch([connection.name, connection.providerName, connection.adapterKey])));
  readonly filteredLabels = computed(() => this.demo.labels().filter((label) =>
    (!this.providerFilter() || label.providerCode === this.providerFilter()) &&
    this.matchesSearch([label.displayCode, label.providerName, label.connectionName, label.suggestedProductTitle])));
  readonly resultCount = computed(() => this.activeView() === 'providers' ? this.filteredProviders().length :
    this.activeView() === 'connections' ? this.filteredConnections().length : this.filteredLabels().length);

  constructor(status: BackendStatusService, demo: DemoAdminService, auth: V2AuthService) {
    this.status = status;
    this.demo = demo;
    this.auth = auth;
    afterRenderEffect(() => {
      this.activeView();
      if (this.mobileMenuOpen()) {
        this.navigation()?.nativeElement.querySelector<HTMLButtonElement>('button')?.focus();
      } else if (this.restoreMenuFocus) {
        this.menuButton()?.nativeElement.focus();
        this.restoreMenuFocus = false;
      } else if (this.focusContent) {
        this.content()?.nativeElement.focus();
        this.focusContent = false;
      }
    });
    if (this.auth.isAuthenticated()) void this.demo.load();
  }

  setView(view: AdminView): void {
    this.assistantMinimized.set(false);
    this.focusContent = true;
    this.activeView.set(view);
    window.history.replaceState(null, '', adminRoutes[view as keyof typeof adminRoutes] ?? window.location.pathname + window.location.search);
    this.mobileMenuOpen.set(false);
    this.clearFilters();
  }

  @HostListener('window:hashchange')
  onRouteChange(): void {
    const view = routedView();
    if (view !== 'overview' || this.activeView() in adminRoutes) this.setView(view);
  }

  closeNavigation(): void {
    this.restoreMenuFocus = true;
    this.mobileMenuOpen.set(false);
  }

  @HostListener('window:resize')
  onViewportResize(): void {
    if (window.innerWidth > 640 && this.mobileMenuOpen()) {
      this.focusContent = true;
      this.mobileMenuOpen.set(false);
    }
  }

  trapNavigation(event: KeyboardEvent): void {
    if (!this.mobileMenuOpen() || event.key !== 'Tab') return;
    const buttons = Array.from(this.navigation()?.nativeElement.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    if ((event.shiftKey && event.target === buttons[0]) || (!event.shiftKey && event.target === buttons.at(-1))) {
      event.preventDefault();
      (event.shiftKey ? buttons.at(-1) : buttons[0])?.focus();
    }
  }

  clearFilters(): void {
    this.searchQuery.set('');
    this.providerFilter.set('');
    this.displayLimit.set(50);
  }

  chooseRoute(labelId: string, connectionId: string): void {
    this.routeTargets.update((targets) => ({ ...targets, [labelId]: connectionId }));
    this.routeIdentities.update((identities) => ({ ...identities, [labelId]: '' }));
  }

  setRouteIdentity(labelId: string, externalId: string): void {
    this.routeIdentities.update((identities) => ({ ...identities, [labelId]: externalId }));
  }

  async confirmRoute(label: RoutedLabel): Promise<void> {
    const connectionId = this.routeTargets()[label.id];
    const externalId = this.routeIdentities()[label.id]?.trim();
    if (!connectionId || connectionId === label.connectionId || !externalId || label.hasActiveBinding) return;
    if (await this.demo.enrollAndRouteLabel(label.id, connectionId, externalId)) {
      this.chooseRoute(label.id, connectionId);
    }
  }

  showMore(): void {
    this.displayLimit.update((limit) => limit + 50);
  }

  private matchesSearch(values: (string | null)[]): boolean {
    const query = this.searchQuery().trim().toLocaleLowerCase();
    return values.some((value) => value?.toLocaleLowerCase().includes(query));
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
    this.mobileMenuOpen.set(false);
    this.assistantOpen.set(false);
    this.assistantMinimized.set(false);
    this.clearFilters();
    this.routeTargets.set({});
    this.routeIdentities.set({});
  }

  changeLanguage(language: string): void {
    this.locale.setLanguage(language);
  }
}