import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppShellComponent } from './app/shell/app-shell.component';

bootstrapApplication(AppShellComponent, appConfig).catch((error: unknown) => {
  console.error(error);
});