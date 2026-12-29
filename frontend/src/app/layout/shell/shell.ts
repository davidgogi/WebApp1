import { Component, DestroyRef, WritableSignal, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { canAccessModule, inModule, isAtLeast, landingUrl, rolesOf } from '../../core/auth/access';
import { AccessModule, AppModule, MODULE_LABELS, ROLE_LABELS } from '../../core/auth/auth.model';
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
  Handshake,
} from 'lucide-angular';
import { MyTasks } from '../../shared/my-tasks/my-tasks';
import { LanguageSwitch } from '../../shared/language-switch/language-switch';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';

const SESSION_REFRESH_MS = 30_000;
const MODULE_PATHS: AccessModule[] = ['hr', 'rs', 'counterparties', 'wms', 'store', 'restaurant', 'projects'];

@Component({
  selector: 'app-shell',
  imports: [TranslatePipe, LanguageSwitch, MyTasks, RouterLink, RouterLinkActive, RouterOutlet, LucideAngularModule],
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
  protected readonly CounterpartiesIcon = Handshake;

  protected readonly isSidebarOpen = signal(true);
  protected readonly isHrExpanded = signal(false);
  protected readonly isRsExpanded = signal(false);
  protected readonly isParametersExpanded = signal(false);
  protected readonly isWmsExpanded = signal(false);
  protected readonly isStoreExpanded = signal(false);
  protected readonly isRestaurantExpanded = signal(false);
  protected readonly isProjectsExpanded = signal(false);
  private readonly expandedByPath: Record<string, WritableSignal<boolean>> = {
    hr: this.isHrExpanded,
    rs: this.isRsExpanded,
    parameters: this.isParametersExpanded,
    wms: this.isWmsExpanded,
    store: this.isStoreExpanded,
    restaurant: this.isRestaurantExpanded,
    projects: this.isProjectsExpanded,
  };

  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  protected readonly user = this.auth.sessionUser;
  protected readonly showHr = computed(() => canAccessModule(this.user(), 'hr'));
  protected readonly showRs = computed(() => canAccessModule(this.user(), 'rs'));
  protected readonly showCounterparties = computed(() => canAccessModule(this.user(), 'counterparties'));
  protected readonly showProjectParameters = computed(
    () => this.showProjects() && isAtLeast(inModule(this.user(), 'projects'), 'manager'),
  );
  protected readonly isCounterpartiesAdmin = computed(() =>
    isAtLeast(inModule(this.user(), 'counterparties'), 'module_admin'),
  );
  protected readonly showParameters = computed(() => this.showProjectParameters() || this.isCounterpartiesAdmin());
  protected readonly showWms = computed(() => canAccessModule(this.user(), 'wms'));
  protected readonly showStore = computed(() => canAccessModule(this.user(), 'store'));
  protected readonly showRestaurant = computed(() => canAccessModule(this.user(), 'restaurant'));
  protected readonly showProjects = computed(() => canAccessModule(this.user(), 'projects'));
  protected readonly isSystemAdmin = computed(() => this.user()?.role === 'system_admin');
  protected readonly isWmsAdmin = computed(() => isAtLeast(inModule(this.user(), 'wms'), 'module_admin'));
  protected readonly isProjectsAdmin = computed(() => isAtLeast(inModule(this.user(), 'projects'), 'module_admin'));
  protected readonly isStoreManager = computed(() => isAtLeast(inModule(this.user(), 'store'), 'manager'));
  protected readonly worksARegister = computed(() => isAtLeast(inModule(this.user(), 'store'), 'cashier'));
  protected readonly roleLabel = computed(() => {
    const user = this.user();
    if (!user) {
      return '';
    }
    const roles = rolesOf(user);
    const modules = (Object.keys(roles) as AppModule[]).filter((module) => roles[module]);
    return modules.length > 0 && user.role !== 'system_admin'
      ? modules
          .map((module) =>
            this.i18n.t('{module} {role}', {
              module: this.i18n.t(MODULE_LABELS[module]),
              role: this.i18n.t(ROLE_LABELS[roles[module]!].toLowerCase()),
            }),
          )
          .join(' · ')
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
      const path = this.currentUrl().split(/[/?#]/)[1];
      untracked(() => this.expandedByPath[path]?.set(true));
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
