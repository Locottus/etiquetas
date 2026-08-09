import { Component, EventEmitter, Input, Output } from '@angular/core';
import { NgClass } from '@angular/common';

@Component({
  selector: 'app-drawer',
  standalone: true,
  imports: [NgClass],
  template: `
    @if (open) {
      <div class="overlay" (click)="closed.emit()" aria-hidden="true"></div>
    }
    <aside class="drawer" [ngClass]="{ 'drawer--open': open }" role="dialog" [attr.aria-label]="title">
      <header class="drawer-header">
        <div>
          <p class="drawer-eyebrow">{{ eyebrow }}</p>
          <h3>{{ title }}</h3>
        </div>
        <button class="close-btn" (click)="closed.emit()" type="button" aria-label="Close">✕</button>
      </header>
      <div class="drawer-body">
        <ng-content />
      </div>
    </aside>
  `,
  styles: `
    .overlay {
      position: fixed; inset: 0;
      background: rgba(8, 22, 39, 0.4);
      z-index: 200;
      animation: fadeIn 160ms ease;
    }
    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
    .drawer {
      position: fixed; top: 0; right: 0; height: 100dvh;
      width: min(520px, 100vw);
      background: white;
      box-shadow: -10px 0 40px rgba(8, 22, 39, 0.15);
      z-index: 201;
      display: flex; flex-direction: column;
      transform: translateX(105%);
      transition: transform 260ms cubic-bezier(0.4, 0, 0.2, 1);
    }
    .drawer--open { transform: translateX(0); }
    .drawer-header {
      display: flex; justify-content: space-between; align-items: flex-start;
      padding: 1.25rem 1.5rem;
      border-bottom: 1px solid #cad8e1;
      background: linear-gradient(135deg, #f8fbfd, #edf3f7);
    }
    .drawer-eyebrow {
      margin: 0 0 0.2rem;
      text-transform: uppercase; letter-spacing: 0.1em;
      font-size: 0.7rem; color: #0fb3c8; font-weight: 700;
    }
    h3 { margin: 0; font-size: 1.1rem; color: #0f2238; }
    .close-btn {
      border: 1px solid #cad8e1; background: white;
      border-radius: 8px; padding: 0.4rem 0.6rem;
      cursor: pointer; color: #536273; font-size: 1rem;
      transition: background 140ms;
    }
    .close-btn:hover { background: #f0f6fa; color: #0f2238; }
    .drawer-body { flex: 1; overflow-y: auto; padding: 1.5rem; display: flex; flex-direction: column; gap: 1.2rem; }
  `
})
export class DrawerComponent {
  @Input() open = false;
  @Input() title = '';
  @Input() eyebrow = '';
  @Output() closed = new EventEmitter<void>();
}
