import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { DashboardPageComponent } from './pages/dashboard.page';
import { LabelsPageComponent } from './pages/labels.page';
import { ProductsPageComponent } from './pages/products.page';
import { StoresPageComponent } from './pages/stores.page';
import { UsersPageComponent } from './pages/users.page';
import { FilesPageComponent } from './pages/files.page';
import { AuditPageComponent } from './pages/audit.page';
import { SettingsPageComponent } from './pages/settings.page';
import { LoginPageComponent } from './pages/login.page';
import { NotFoundPageComponent } from './pages/not-found.page';
import { WelcomePageComponent } from './pages/welcome.page';

export const routes: Routes = [
  { path: '', component: WelcomePageComponent },
  { path: 'login', component: LoginPageComponent },
  { path: 'dashboard', component: DashboardPageComponent, canActivate: [authGuard] },
  { path: 'labels', component: LabelsPageComponent, canActivate: [authGuard] },
  { path: 'products', component: ProductsPageComponent, canActivate: [authGuard] },
  { path: 'stores', component: StoresPageComponent, canActivate: [authGuard] },
  { path: 'users', component: UsersPageComponent, canActivate: [authGuard] },
  { path: 'files', component: FilesPageComponent, canActivate: [authGuard] },
  { path: 'audit', component: AuditPageComponent, canActivate: [authGuard] },
  {
    path: 'handheld',
    loadComponent: () => import('./pages/handheld.page').then((m) => m.HandheldPageComponent),
    canActivate: [authGuard]
  },
  { path: 'settings', component: SettingsPageComponent, canActivate: [authGuard] },
  { path: '**', component: NotFoundPageComponent }
];
