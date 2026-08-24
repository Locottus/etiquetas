import { Component, inject } from '@angular/core';

import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-welcome-page',
  standalone: true,
  template: `
    <section class="welcome" aria-label="Bienvenida Fast Price ESL">
      <article class="hero-copy">
        <p class="eyebrow">{{ locale.t('welcomeEyebrow') }}</p>
        <h1>{{ locale.t('welcomeTitle') }}</h1>
        <p>{{ locale.t('welcomeMessage') }}</p>

        <div class="value-chips" aria-label="Beneficios principales">
          <span>{{ locale.t('welcomeChipRealtime') }}</span>
          <span>{{ locale.t('welcomeChipRetailReady') }}</span>
          <span>{{ locale.t('welcomeChipCentralized') }}</span>
        </div>
      </article>

      <footer class="contact-card" aria-label="Contacto">
        <h2>{{ locale.t('welcomeContactTitle') }}</h2>

        <a class="contact-row" href="https://wa.me/18097906828" target="_blank" rel="noreferrer" aria-label="Abrir chat de WhatsApp">
          <span class="contact-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <path d="M12 2a10 10 0 0 0-8.72 14.9L2 22l5.24-1.24A10 10 0 1 0 12 2Zm0 18a7.98 7.98 0 0 1-4.08-1.12l-.29-.17-3.11.74.74-3.03-.19-.31A8 8 0 1 1 12 20Zm4.37-5.73c-.24-.12-1.42-.7-1.64-.78-.22-.08-.38-.12-.55.12-.16.24-.63.78-.77.94-.14.16-.28.18-.52.06-.24-.12-1.01-.37-1.93-1.17-.71-.63-1.2-1.41-1.34-1.64-.14-.24-.02-.37.1-.49.11-.11.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.55-1.32-.75-1.81-.2-.47-.4-.41-.55-.41h-.47c-.16 0-.42.06-.63.3-.22.24-.84.82-.84 2 0 1.18.86 2.32.98 2.48.12.16 1.69 2.57 4.09 3.61.57.25 1.01.4 1.36.51.57.18 1.09.15 1.5.09.46-.07 1.42-.58 1.62-1.14.2-.56.2-1.04.14-1.14-.06-.1-.22-.16-.46-.28Z"/>
            </svg>
          </span>
          <span>
            <small>WhatsApp</small>
            <strong>+1 (809) 790-6828</strong>
          </span>
        </a>

        <a class="contact-row" href="mailto:juanpablo@aldananegocios.com" aria-label="Enviar correo electronico">
          <span class="contact-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <path d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm0 2v.51l9 5.4 9-5.4V7l-9 5.4L3 7Zm18 10V9.84l-8.48 5.09a1 1 0 0 1-1.04 0L3 9.84V17h18Z"/>
            </svg>
          </span>
          <span>
            <small>Email</small>
            <strong>juanpablo@aldananegocios.com</strong>
          </span>
        </a>
      </footer>
    </section>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
    }

    .welcome {
      --brand-ink: #081627;
      --brand-blue: #0f2238;
      --brand-cyan: #0fb3c8;
      --surface-border: #cad8e1;
      --surface-bg: #ffffff;

      display: grid;
      gap: 1rem;
      width: 100%;
    }

    .hero-copy,
    .contact-card {
      border: 1px solid var(--surface-border);
      border-radius: 18px;
      background: linear-gradient(160deg, var(--surface-bg), #f4fafc);
      box-shadow: 0 14px 28px rgba(8, 22, 39, 0.09);
    }

    .hero-copy {
      padding: clamp(1.1rem, 2vw, 1.8rem);
      display: grid;
      align-content: center;
      gap: 0.95rem;
      position: relative;
      overflow: hidden;
      isolation: isolate;
    }

    .hero-copy::before,
    .hero-copy::after {
      content: '';
      position: absolute;
      border-radius: 999px;
      z-index: -1;
      pointer-events: none;
    }

    .hero-copy::before {
      inset: -90px auto auto -60px;
      width: 220px;
      height: 220px;
      background: radial-gradient(circle, rgba(15, 179, 200, 0.18) 0%, rgba(15, 179, 200, 0) 72%);
    }

    .hero-copy::after {
      inset: auto -70px -90px auto;
      width: 260px;
      height: 260px;
      background: radial-gradient(circle, rgba(8, 22, 39, 0.13) 0%, rgba(8, 22, 39, 0) 72%);
    }

    .eyebrow {
      margin: 0;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      font-size: 0.76rem;
      color: #0f7d8c;
      font-weight: 700;
    }

    h1 {
      margin: 0;
      font-size: clamp(1.45rem, 2.4vw, 2.2rem);
      color: var(--brand-ink);
      line-height: 1.12;
      text-wrap: balance;
    }

    .hero-copy > p:last-of-type {
      margin: 0;
      color: #35506a;
      max-width: 65ch;
      line-height: 1.55;
      text-wrap: pretty;
    }

    .value-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      margin-top: 0.25rem;
    }

    .value-chips span {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      border: 1px solid #bde8ee;
      border-radius: 999px;
      padding: 0.34rem 0.65rem;
      font-size: 0.8rem;
      color: var(--brand-blue);
      background: rgba(169, 236, 244, 0.26);
      font-weight: 600;
    }

    .value-chips span::before {
      content: '';
      width: 0.42rem;
      height: 0.42rem;
      border-radius: 999px;
      background: var(--brand-cyan);
    }

    .contact-card {
      padding: clamp(0.95rem, 1.5vw, 1.2rem);
      display: grid;
      gap: 0.6rem;
      animation: fadeUp 380ms ease both;
    }

    .contact-card h2 {
      margin: 0 0 0.2rem;
      font-size: 1rem;
      color: var(--brand-blue);
    }

    .contact-row {
      margin: 0;
      text-decoration: none;
      border: 1px solid #d4e4ec;
      border-radius: 12px;
      padding: 0.65rem 0.75rem;
      display: flex;
      align-items: center;
      gap: 0.7rem;
      color: var(--brand-ink);
      background: rgba(255, 255, 255, 0.74);
      transition: transform 160ms ease, border-color 160ms ease, box-shadow 180ms ease;
    }

    .contact-row:hover {
      transform: translateY(-1px);
      border-color: #9ecfdd;
      box-shadow: 0 8px 16px rgba(15, 34, 56, 0.1);
    }

    .contact-icon {
      display: inline-grid;
      place-items: center;
      width: 2.2rem;
      height: 2.2rem;
      border-radius: 10px;
      background: linear-gradient(140deg, #0f2238, #0fb3c8);
      color: white;
      flex: 0 0 auto;
    }

    .contact-icon svg {
      width: 1.1rem;
      height: 1.1rem;
      fill: currentColor;
    }

    .contact-row small {
      display: block;
      margin-bottom: 0.1rem;
      color: #47607a;
      font-size: 0.74rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      font-weight: 700;
    }

    .contact-row strong {
      display: block;
      color: var(--brand-blue);
      font-size: 0.95rem;
      line-height: 1.35;
    }

    @keyframes fadeUp {
      from {
        opacity: 0;
        transform: translateY(10px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @media (max-width: 960px) {
      .hero-copy {
        padding: 1.15rem;
      }
    }

    @media (max-width: 640px) {
      .hero-copy,
      .contact-card {
        padding: 0.9rem;
      }

      .value-chips span {
        font-size: 0.76rem;
      }

      .contact-row {
        padding: 0.6rem;
      }

      .contact-row strong {
        font-size: 0.9rem;
        word-break: break-word;
      }
    }
  `
})
export class WelcomePageComponent {
  protected readonly locale = inject(LocalizationService);
}
