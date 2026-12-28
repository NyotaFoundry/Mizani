import { DOCUMENT } from '@angular/common';
import { Component, Injectable, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

export const MIZANI_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.mizani.money';

@Component({
  selector: 'mizani-site-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <a class="skip-link" href="#main-content" (click)="skipToContent($event)">Skip to content</a>
    <header class="site-header" (keydown.escape)="onEscape($event, menuButton)">
      <div class="header-inner">
        <a class="brand-lockup" routerLink="/" (click)="closeMenu()" aria-label="Mizani home">
          <img src="/assets/mizani-logo.png" alt="" width="36" height="36">
          <span>Mizani</span>
        </a>
        <button #menuButton class="menu-toggle" type="button" [attr.aria-expanded]="menuOpen()" aria-controls="main-nav" (click)="toggleMenu()">
          {{ menuOpen() ? 'Close menu' : 'Menu' }}
        </button>
        <nav id="main-nav" [class.mobile-menu-open]="menuOpen()" aria-label="Main navigation">
          <a routerLink="/" fragment="the-app" (click)="closeMenu()">The app</a>
          <a routerLink="/" fragment="offline-first" (click)="closeMenu()">Offline first</a>
          <a class="nav-report" routerLink="/analysis" routerLinkActive="nav-active" ariaCurrentWhenActive="page" (click)="closeMenu()">Report workspace</a>
        </nav>
      </div>
    </header>
  `,
})
export class SiteHeaderComponent {
  private readonly document = inject(DOCUMENT);
  readonly menuOpen = signal(false);

  skipToContent(event: Event): void {
    const content = this.document.getElementById('main-content');
    if (!content) return;
    event.preventDefault();
    this.closeMenu();
    content.focus();
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  onEscape(event: Event, button: HTMLButtonElement): void {
    if (!this.menuOpen()) return;
    event.preventDefault();
    this.closeMenu();
    button.focus();
  }
}

// The choice follows Angular navigation and is discarded when the page closes.
@Injectable({ providedIn: 'root' })
class SiteMotion {
  private readonly document = inject(DOCUMENT);
  readonly choice = signal('auto');

  constructor() {
    this.set('auto');
  }

  set(mode: string): void {
    const device = this.document.defaultView?.navigator as
      (Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }) | undefined;
    const conserve = device?.connection?.saveData || (device?.deviceMemory ?? Infinity) <= 2;
    this.choice.set(mode);
    this.document.documentElement.dataset['motion'] =
      mode === 'auto' && conserve ? 'reduced' : mode;
  }
}

@Component({
  selector: 'mizani-site-footer',
  standalone: true,
  imports: [RouterLink],
  template: `
    <footer class="site-footer">
      <div class="footer-inner">
        <a class="brand-lockup footer-brand" routerLink="/" aria-label="Mizani home">
          <img src="/assets/mizani-logo.png" alt="" width="36" height="36">
          <span>Mizani</span>
        </a>
        <nav aria-label="Legal and project links">
          <a [href]="playStoreUrl">Check Play availability</a>
          <a routerLink="/" fragment="faq">FAQs</a>
          <a href="/android-privacy.html">Android privacy</a>
          <a href="/android-terms.html">Android terms</a>
          <a routerLink="/terms">Website terms</a>
          <a routerLink="/privacy">Website privacy</a>
          <a href="https://github.com/NyotaFoundry/Mizani">Source on GitHub</a>
        </nav>
        <div class="footer-note">
          <span>© 2026 Mizani</span>
          <label>Motion in this tab
            <select #mode [value]="motion.choice()" (change)="motion.set(mode.value)">
              <option value="auto">Auto</option>
              <option value="full">Full</option>
              <option value="reduced">Reduced</option>
              <option value="off">Off</option>
            </select>
          </label>
          <span>A product of <a href="https://github.com/NyotaFoundry">Nyota Foundry</a></span>
        </div>
      </div>
    </footer>
  `,
})
export class SiteFooterComponent {
  readonly motion = inject(SiteMotion);
  readonly playStoreUrl = MIZANI_PLAY_STORE_URL;
}
