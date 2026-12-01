import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Building2,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  FileText,
  History,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  PieChart,
  Receipt,
  Settings2,
  ShieldCheck,
  Sun,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { NAV_GROUPS, getNavItemById } from '../config/navigation.ts';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { LiveStatusIcon } from '../../components/ui/LiveStatusIcon.tsx';
import type { RouteId } from '../../types/domain.ts';

const NAV_ICONS: Partial<Record<RouteId, LucideIcon>> = {
  'executive-overview': LayoutDashboard,
  revenue: TrendingUp,
  expenses: Receipt,
  vendors: Truck,
  transactions: ArrowLeftRight,
  'financial-reports': FileText,
  'cost-structure': PieChart,
  'cost-centers': Building2,
  'cost-allocation': BarChart3,
  'unit-economics': Activity,
  budget: Wallet,
  forecast: TrendingUp,
  'variance-analysis': BarChart3,
  scenarios: Activity,
  analytics: BarChart3,
  'industry-benchmark': PieChart,
  'economic-intelligence': TrendingUp,
  'ai-analyst': Activity,
  'cost-detective': CircleDot,
  'strategic-insights': Activity,
  organization: Building2,
  'users-roles': Users,
  integrations: CircleDot,
  'system-control-center': ShieldCheck,
  settings: Settings2,
  'audit-logs': History,
};

export interface TerminalShellProps {
  activeRoute: RouteId;
  onNavigate: (routeId: RouteId) => void;
  children: ReactNode;
}

export function TerminalShell({
  activeRoute,
  onNavigate,
  children,
}: TerminalShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const mobileDrawerRef = useRef<HTMLElement>(null);
  const { theme, toggleTheme } = useTheme();
  const { canAccess, pinUser, effectiveRole, lockSession } = useAppSession();
  const currentItem = getNavItemById(activeRoute);
  const compactSidebar = desktopCollapsed && !mobileMenuOpen;

  useEffect(() => {
    document.title = `${currentItem.label} | Cost Intelligence OS`;
  }, [currentItem.label]);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const drawer = mobileDrawerRef.current;
    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const focusableElements = () =>
      Array.from(
        drawer?.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter((element) => element.offsetParent !== null);

    drawer?.querySelector<HTMLElement>('[data-mobile-menu-close]')?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        return;
      }

      if (event.key !== 'Tab') return;
      const focusable = focusableElements();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        event.preventDefault();
        drawer?.focus();
      } else if (event.shiftKey && (document.activeElement === first || !drawer?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !drawer?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && previouslyFocused.offsetParent !== null) {
        previouslyFocused?.focus();
      } else {
        document.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
      }
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const desktopLayout = window.matchMedia('(min-width: 64rem)');
    const closeOnDesktop = () => {
      if (desktopLayout.matches) setMobileMenuOpen(false);
    };
    desktopLayout.addEventListener('change', closeOnDesktop);
    return () => desktopLayout.removeEventListener('change', closeOnDesktop);
  }, [mobileMenuOpen]);

  const handleSelectRoute = (id: RouteId) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className={`flex h-full flex-col border-r border-subtle bg-surface text-ink-primary ${compactSidebar ? 'items-center' : ''}`}>
      <div className={`flex h-14 shrink-0 items-center border-b border-subtle ${compactSidebar ? 'w-full justify-center px-1' : 'justify-between px-4'}`}>
        {compactSidebar ? (
          <span className="font-display text-sm font-bold tracking-wide text-gold" title="Cost Intelligence OS">CI</span>
        ) : (
          <span className="truncate font-display text-sm font-bold tracking-tight text-ink-primary">
            Cost Intelligence OS
          </span>
        )}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDesktopCollapsed((collapsed) => !collapsed)}
            aria-label={desktopCollapsed ? 'Perluas navigasi' : 'Ciutkan navigasi'}
            aria-expanded={!desktopCollapsed}
            title={desktopCollapsed ? 'Perluas navigasi' : 'Ciutkan navigasi'}
            className="hidden h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-elevated hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold lg:inline-flex"
          >
            {desktopCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup menu navigasi"
            data-mobile-menu-close
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-elevated hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <nav className={`flex-1 space-y-5 overflow-y-auto overscroll-contain py-4 ${compactSidebar ? 'w-full px-1.5' : 'px-2.5'}`} aria-label="Navigasi Utama">
        {NAV_GROUPS.map((group) => (
          <div key={group.id}>
            <p className={`mb-1.5 px-2.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-ink-muted ${compactSidebar ? 'sr-only' : ''}`}>
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = item.id === activeRoute;
                const permitted = canAccess(item.requiredPermission);
                const Icon = NAV_ICONS[item.id] ?? CircleDot;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectRoute(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={compactSidebar ? item.label : undefined}
                      title={item.label}
                      className={`flex w-full items-center gap-2 rounded-md border text-xs font-medium transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                        compactSidebar ? 'justify-center px-1.5 py-2.5' : 'justify-between px-2.5 py-2'
                      } ${
                        isActive
                          ? 'border-gold/50 border-l-4 bg-gold/10 text-gold'
                          : 'border-transparent text-ink-secondary hover:bg-elevated hover:text-ink-primary'
                      }`}
                    >
                      <span className={`flex min-w-0 items-center ${compactSidebar ? '' : 'gap-2.5'}`}>
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {!compactSidebar && <span className="truncate">{item.label}</span>}
                      </span>
                      {!compactSidebar && !permitted && (
                        <Lock className="h-3 w-3 shrink-0 text-ink-muted" aria-label="Akses dibatasi untuk role saat ini" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div className="min-h-dvh flex bg-canvas text-ink-primary">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:text-ink-primary focus:ring-2 focus:ring-accent"
      >
        Lewati ke konten utama
      </a>
      {/* Desktop Sidebar */}
      <aside
        inert={mobileMenuOpen}
        className="sticky top-0 hidden h-dvh shrink-0 transition-[width] duration-200 lg:block"
        style={{ width: desktopCollapsed ? 68 : 230 }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            id="mobile-navigation-drawer"
            ref={mobileDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigasi utama"
            tabIndex={-1}
            className="relative z-10 h-dvh w-72 max-w-[85vw]"
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div inert={mobileMenuOpen} className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-subtle bg-surface/95 px-3 backdrop-blur-sm sm:gap-4 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              aria-expanded={mobileMenuOpen}
              aria-controls={mobileMenuOpen ? 'mobile-navigation-drawer' : undefined}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-ink-secondary hover:bg-elevated hover:text-ink-primary lg:hidden"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-xs min-w-0">
              <span className="text-ink-secondary truncate hidden sm:inline">
                {currentItem.groupLabel}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-ink-muted shrink-0 hidden sm:inline" aria-hidden="true" />
              <span className="hidden font-medium text-ink-primary truncate min-[480px]:inline">
                {currentItem.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LiveStatusIcon compact />

            <Button
              size="sm"
              variant="ghost"
              onClick={toggleTheme}
              aria-label={`Ubah ke ${theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}`}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
              </span>
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={() => onNavigate('settings')}
              aria-label={pinUser ? `${pinUser.displayName} (${effectiveRole})` : 'User & PIN'}
            >
              <span className="hidden max-w-40 truncate sm:inline">
                {pinUser ? `${pinUser.displayName} (${effectiveRole})` : 'User & PIN'}
              </span>
              <Users className="h-4 w-4 sm:hidden" aria-hidden="true" />
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={lockSession}
              aria-label="Kunci PIN dan ganti user"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Kunci PIN</span>
            </Button>
          </div>
        </header>

        <main id="app-main" tabIndex={-1} className="flex-1 p-3 sm:p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
