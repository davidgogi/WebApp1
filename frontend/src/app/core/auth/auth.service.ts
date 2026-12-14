import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { GuardsCheckStart, NavigationCancel, NavigationEnd, NavigationError, Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { API_BASE_URL } from '../api';
import { I18nService } from '../i18n/i18n.service';
import { inModule, moduleOfUrl } from './access';
import { AccessModule, Session, SessionUser } from './auth.model';

const STORAGE_KEY = 'webapp1.session';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  private readonly session = signal<Session | null>(loadSession());

  private readonly currentModule = signal<AccessModule | null>(moduleOfUrl(location.pathname));

  readonly sessionUser = computed<SessionUser | null>(() => this.session()?.user ?? null);
  readonly user = computed<SessionUser | null>(() => {
    const user = this.sessionUser();
    return inModule(user, this.currentModule()) ?? user;
  });

  constructor() {
    this.router.events.subscribe((event) => {
      if (event instanceof GuardsCheckStart) {
        this.currentModule.set(moduleOfUrl(event.urlAfterRedirects));
      } else if (event instanceof NavigationEnd) {
        this.currentModule.set(moduleOfUrl(event.urlAfterRedirects));
      } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
        this.currentModule.set(moduleOfUrl(this.router.url));
      }
    });
  }
  readonly token = computed(() => this.session()?.token ?? null);

  login(username: string, password: string): Observable<Session> {
    return this.http
      .post<Session>(`${API_BASE_URL}/auth/login`, { username, password })
      .pipe(tap((session) => this.setSession(session)));
  }

  superadminLogin(username: string, password: string): Observable<Session> {
    return this.http
      .post<Session>(`${API_BASE_URL}/auth/superadmin-login`, { username, password })
      .pipe(tap((session) => this.setSession(session)));
  }

  refresh(): void {
    if (!this.session() || this.user()?.role === 'superuser') {
      return;
    }
    this.http.get<SessionUser>(`${API_BASE_URL}/auth/me`).subscribe({
      next: (user) => {
        const session = this.session();
        if (session && JSON.stringify(session.user) !== JSON.stringify(user)) {
          this.setSession({ ...session, user });
        }
      },
      error: () => undefined,
    });
  }

  saveLanguage(language: string): void {
    const session = this.session();
    if (!session) {
      return;
    }
    this.setSession({ ...session, user: { ...session.user, language } });
    this.http.patch(`${API_BASE_URL}/auth/language`, { language }).subscribe({ error: () => undefined });
  }

  logout(): void {
    const wasSuperuser = this.user()?.role === 'superuser';
    this.setSession(null);
    void this.router.navigateByUrl(wasSuperuser ? '/superadmin/login' : '/login');
  }

  private setSession(session: Session | null): void {
    this.session.set(session);
    if (session?.user.language) {
      this.i18n.use(session.user.language);
    }
    try {
      if (session) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
    }
  }
}

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
