import { useEffect, useState, type ReactNode } from 'react';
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
  const { theme, toggleTheme } = useTheme();
  const { canAccess, pinUser, effectiveRole, lockSession } = useAppSession();
  const currentItem = getNavItemById(activeRoute);
  const compactSidebar = desktopCollapsed && !mobileMenuOpen;

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleSelectRoute = (id: RouteId) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className={`flex h-full flex-col border-r border-white/10 bg-[#0b1220] text-slate-200 ${compactSidebar ? 'items-center' : ''}`}>
      <div className={`flex h-14 shrink-0 items-center border-b border-white/10 ${compactSidebar ? 'w-full justify-center px-1' : 'justify-between px-4'}`}>
        {compactSidebar ? (
          <span className="font-display text-sm font-bold tracking-wide text-gold" title="Cost Intelligence OS">CI</span>
        ) : (
          <span className="truncate font-display text-sm font-bold tracking-tight text-white">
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
            className="hidden h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold lg:inline-flex"
          >
            {desktopCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup menu navigasi"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <nav className={`flex-1 space-y-5 overflow-y-auto py-4 ${compactSidebar ? 'w-full px-1.5' : 'px-2.5'}`} aria-label="Navigasi Utama">
        {NAV_GROUPS.map((group) => (
          <div key={group.id}>
            <p className={`mb-1.5 px-2.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-500 ${compactSidebar ? 'sr-only' : ''}`}>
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
                          ? 'border-gold/30 bg-gold/10 text-gold'
                          : 'border-transparent text-slate-400 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span className={`flex min-w-0 items-center ${compactSidebar ? '' : 'gap-2.5'}`}>
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {!compactSidebar && <span className="truncate">{item.label}</span>}
                      </span>
                      {!compactSidebar && !permitted && (
                        <Lock className="h-3 w-3 shrink-0 text-slate-500" aria-label="Akses dibatasi untuk role saat ini" />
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
    <div className="min-h-screen flex bg-canvas text-ink-primary">
      {/* Desktop Sidebar */}
      <aside
        className="sticky top-0 hidden h-screen shrink-0 transition-[width] duration-200 lg:block"
        style={{ width: desktopCollapsed ? 68 : 230 }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup menu navigasi"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Navigasi utama"
            className="relative z-10 h-full w-72 max-w-[85vw]"
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-subtle bg-surface/95 px-3 backdrop-blur-sm sm:gap-4 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-ink-secondary hover:bg-elevated hover:text-ink-primary lg:hidden"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-xs min-w-0">
              <span className="text-ink-secondary truncate hidden sm:inline">
                {currentItem.groupLabel}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-ink-muted shrink-0 hidden sm:inline" aria-hidden="true" />
              <span className="font-medium text-ink-primary truncate">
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
              aria-label="Kunci sesi dan ganti user PIN"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Kunci PIN</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
