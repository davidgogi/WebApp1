import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { canAccessModule, isAtLeast, landingUrl } from '../../core/auth/access';
import { AccessModule, MODULE_LABELS, ROLE_LABELS } from '../../core/auth/auth.model';
import { AuthService } from '../../core/auth/auth.service';
import {
  LucideAngularModule,
  Menu,
  ChevronDown,
  ChevronRight,
  Users,
  Boxes,
  Store,
  Utensils,
  FolderKanban,
  LogOut,
  FileText,
  Settings,
} from 'lucide-angular';
import { LanguageSwitch } from '../../shared/language-switch/language-switch';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';

const SESSION_REFRESH_MS = 30_000;
const MODULE_PATHS: AccessModule[] = ['hr', 'rs', 'parameters', 'wms', 'store', 'restaurant', 'projects'];

@Component({
  selector: 'app-shell',
  imports: [TranslatePipe, LanguageSwitch, RouterLink, RouterLinkActive, RouterOutlet, LucideAngularModule],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
})
export class Shell {
  protected readonly MenuIcon = Menu;
  protected readonly ChevronDownIcon = ChevronDown;
  protected readonly ChevronRightIcon = ChevronRight;
  protected readonly UsersIcon = Users;
  protected readonly BoxesIcon = Boxes;
  protected readonly StoreIcon = Store;
  protected readonly UtensilsIcon = Utensils;
  protected readonly ProjectsIcon = FolderKanban;
  protected readonly LogOutIcon = LogOut;
  protected readonly RsIcon = FileText;
  protected readonly ParametersIcon = Settings;

  protected readonly isSidebarOpen = signal(true);
  protected readonly isHrExpanded = signal(true);
  protected readonly isRsExpanded = signal(true);
  protected readonly isParametersExpanded = signal(true);
  protected readonly isWmsExpanded = signal(true);
  protected readonly isStoreExpanded = signal(true);
  protected readonly isRestaurantExpanded = signal(true);
  protected readonly isProjectsExpanded = signal(true);

  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  protected readonly user = this.auth.user;
  protected readonly showHr = computed(() => canAccessModule(this.user(), 'hr'));
  protected readonly showRs = computed(() => canAccessModule(this.user(), 'rs'));
  protected readonly showParameters = computed(() => canAccessModule(this.user(), 'parameters'));
  protected readonly showWms = computed(() => canAccessModule(this.user(), 'wms'));
  protected readonly showStore = computed(() => canAccessModule(this.user(), 'store'));
  protected readonly showRestaurant = computed(() => canAccessModule(this.user(), 'restaurant'));
  protected readonly showProjects = computed(() => canAccessModule(this.user(), 'projects'));
  protected readonly isSystemAdmin = computed(() => this.user()?.role === 'system_admin');
  protected readonly isAdmin = computed(() => isAtLeast(this.user(), 'module_admin'));
  protected readonly isManagerOrAbove = computed(() => isAtLeast(this.user(), 'manager'));
  protected readonly worksARegister = computed(() => isAtLeast(this.user(), 'cashier'));
  protected readonly roleLabel = computed(() => {
    const user = this.user();
    if (!user) {
      return '';
    }
    return user.module && user.role !== 'system_admin'
      ? this.i18n.t('{module} {role}', {
          module: this.i18n.t(MODULE_LABELS[user.module]),
          role: this.i18n.t(ROLE_LABELS[user.role].toLowerCase()),
        })
      : this.i18n.t(ROLE_LABELS[user.role]);
  });
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly isHrActive = computed(() => this.currentUrl().startsWith('/hr'));
  protected readonly isRsActive = computed(() => this.currentUrl().startsWith('/rs'));
  protected readonly isParametersActive = computed(() => this.currentUrl().startsWith('/parameters'));
  protected readonly isWmsActive = computed(() => this.currentUrl().startsWith('/wms'));
  protected readonly isStoreActive = computed(() => this.currentUrl().startsWith('/store'));
  protected readonly isRestaurantActive = computed(() =>
    this.currentUrl().startsWith('/restaurant'),
  );
  protected readonly isProjectsActive = computed(() => this.currentUrl().startsWith('/projects'));

  constructor() {
    this.auth.refresh();
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        this.auth.refresh();
      }
    };
    const timer = setInterval(refresh, SESSION_REFRESH_MS);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    });

    effect(() => {
      const user = this.user();
      const module = this.currentUrl().split(/[/?#]/)[1] as AccessModule;
      if (user && MODULE_PATHS.includes(module) && !canAccessModule(user, module)) {
        void this.router.navigateByUrl(landingUrl(user));
      }
    });
  }

  toggleSidebar(): void {
    this.isSidebarOpen.update((value) => !value);
  }

  toggleHrMenu(): void {
    if (!this.isSidebarOpen()) {
      this.isSidebarOpen.set(true);
      this.isHrExpanded.set(true);
      return;
    }

    this.isHrExpanded.update((value) => !value);
  }

  toggleRsMenu(): void {
    if (!this.isSidebarOpen()) {
      this.isSidebarOpen.set(true);
      this.isRsExpanded.set(true);
      return;
    }

    this.isRsExpanded.update((value) => !value);
  }

  toggleParametersMenu(): void {
    if (!this.isSidebarOpen()) {
      this.isSidebarOpen.set(true);
      this.isParametersExpanded.set(true);
      return;
    }

    this.isParametersExpanded.update((value) => !value);
  }

  toggleWmsMenu(): void {
    if (!this.isSidebarOpen()) {
      this.isSidebarOpen.set(true);
      this.isWmsExpanded.set(true);
      return;
    }

    this.isWmsExpanded.update((value) => !value);
  }

  toggleStoreMenu(): void {
    if (!this.isSidebarOpen()) {
      this.isSidebarOpen.set(true);
      this.isStoreExpanded.set(true);
      return;
    }

    this.isStoreExpanded.update((value) => !value);
  }

  toggleRestaurantMenu(): void {
    if (!this.isSidebarOpen()) {
      this.isSidebarOpen.set(true);
      this.isRestaurantExpanded.set(true);
      return;
    }

    this.isRestaurantExpanded.update((value) => !value);
  }

  toggleProjectsMenu(): void {
    if (!this.isSidebarOpen()) {
      this.isSidebarOpen.set(true);
      this.isProjectsExpanded.set(true);
      return;
    }

    this.isProjectsExpanded.update((value) => !value);
  }

  count = signal(0);
  doubled = computed(() => this.count() * 2);

  increment() {
    this.count.update((c) => c + 1);
  }
}
