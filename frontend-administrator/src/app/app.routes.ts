import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { DashboardPageComponent } from './pages/dashboard.page';
import { LabelsPageComponent } from './pages/labels.page';
import { ProductsPageComponent } from './pages/products.page';
import { TemplatesPageComponent } from './pages/templates.page';
import { AccessPointsPageComponent } from './pages/access-points.page';
import { DepartmentsPageComponent } from './pages/departments.page';
import { UsersPageComponent } from './pages/users.page';
import { CompaniesPageComponent } from './pages/companies.page';
import { FilesPageComponent } from './pages/files.page';
import { AuditPageComponent } from './pages/audit.page';
import { SettingsPageComponent } from './pages/settings.page';
import { UiTextCustomizationPageComponent } from './pages/ui-text-customizations.page';
import { FieldVisibilityPageComponent } from './pages/field-visibility.page';
import { LoginPageComponent } from './pages/login.page';
import { NotFoundPageComponent } from './pages/not-found.page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'login', component: LoginPageComponent },
  { path: 'dashboard', component: DashboardPageComponent, canActivate: [authGuard] },
  { path: 'labels', component: LabelsPageComponent, canActivate: [authGuard] },
  { path: 'products', component: ProductsPageComponent, canActivate: [authGuard] },
  { path: 'templates', component: TemplatesPageComponent, canActivate: [authGuard] },
  { path: 'stores', redirectTo: 'companies', pathMatch: 'full' },
  { path: 'access-points', component: AccessPointsPageComponent, canActivate: [authGuard] },
  { path: 'departments', component: DepartmentsPageComponent, canActivate: [authGuard] },
  { path: 'companies', component: CompaniesPageComponent, canActivate: [authGuard] },
  { path: 'users', component: UsersPageComponent, canActivate: [authGuard] },
  { path: 'files', component: FilesPageComponent, canActivate: [authGuard] },
  { path: 'audit', component: AuditPageComponent, canActivate: [authGuard] },
  { path: 'settings', component: SettingsPageComponent, canActivate: [authGuard] },
  { path: 'ui-text-customizations', component: UiTextCustomizationPageComponent, canActivate: [authGuard] },
  { path: 'field-visibility', component: FieldVisibilityPageComponent, canActivate: [authGuard] },
  { path: '**', component: NotFoundPageComponent }
];
