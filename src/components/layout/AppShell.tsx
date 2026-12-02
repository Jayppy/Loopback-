import React, {useEffect, useState} from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Clock,
  History,
  LayoutDashboard,
  Menu,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react';
import {AppRoute} from '../../types/commitment';
import {Button} from '../ui/Button';
import {OfflineBanner} from './OfflineBanner';
import {PWAInstallButton} from './PWAInstallButton';

interface AppShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  counts: {
    promisedOpen: number;
    waitingOnOpen: number;
    attentionNeeded: number;
    unreadNotifications: number;
  };
  accountEmail?: string | null;
  children: React.ReactNode;
}

interface NavItemConfig {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{className?: string}>;
  count?: number;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeRoute,
  onNavigate,
  searchQuery,
  onSearchChange,
  counts,
  accountEmail,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const primaryNav: NavItemConfig[] = [
    {id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard},
    {id: 'promised', label: 'Promised', icon: ArrowUpRight, count: counts.promisedOpen},
    {id: 'waiting-on', label: 'Waiting On', icon: ArrowDownLeft, count: counts.waitingOnOpen},
    {id: 'follow-up', label: 'Follow Up', icon: Clock, count: counts.attentionNeeded},
    {id: 'history', label: 'History', icon: History},
  ];

  const utilityNav: NavItemConfig[] = [
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      count: counts.unreadNotifications,
    },
    {id: 'settings', label: 'Settings', icon: Settings},
  ];

  const handleNavSelect = (route: AppRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  const routeTitleMap: Record<AppRoute, string> = {
    dashboard: 'Dashboard',
    promised: 'Promised',
    'waiting-on': 'Waiting On',
    'follow-up': 'Follow Up',
    create: 'New Commitment',
    history: 'History',
    notifications: 'Notifications',
    settings: 'Settings',
  };

  const isMenuRouteActive =
    activeRoute === 'follow-up' ||
    activeRoute === 'history' ||
    activeRoute === 'notifications' ||
    activeRoute === 'settings';

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <OfflineBanner />

      <div className="flex min-h-dvh">
        {/* Desktop Sidebar (>= 1024px) */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex h-16 items-center gap-3 px-6 border-b border-slate-200 dark:border-slate-800">
            <img src="/icon.svg" alt="Loopback" className="h-8 w-8 rounded-lg shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap">
              Loopback
            </span>
          </div>

          <div className="p-4">
            <Button
              variant="primary"
              fullWidth
              onClick={() => handleNavSelect('create')}
              aria-current={activeRoute === 'create' ? 'page' : undefined}
            >
              <Plus className="h-4 w-4" />
              <span>New Commitment</span>
            </Button>
          </div>

          <nav aria-label="Main navigation" className="flex-1 space-y-1 px-3 overflow-y-auto">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const active = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavSelect(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full min-h-[44px] items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-200 p-3 space-y-1 dark:border-slate-800">
            {utilityNav.map((item) => {
              const Icon = item.icon;
              const active = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavSelect(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full min-h-[44px] items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="text-xs font-mono tabular-nums text-blue-700 dark:text-blue-300">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
            <div className="pt-2 space-y-2">
              <PWAInstallButton />
              {accountEmail && (
                <button
                  type="button"
                  onClick={() => handleNavSelect('settings')}
                  title={`Signed in as ${accountEmail}`}
                  className="flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <span className="truncate">{accountEmail}</span>
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
          {/* Desktop Top Bar (3-zone contract) */}
          <header className="hidden lg:flex h-16 items-center justify-between gap-8 border-b border-slate-200 bg-white px-8 dark:border-slate-800 dark:bg-slate-900">
            <span className="text-sm font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
              {routeTitleMap[activeRoute]}
            </span>

            <div className="relative w-full max-w-md">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  if (
                    activeRoute !== 'dashboard' &&
                    activeRoute !== 'promised' &&
                    activeRoute !== 'waiting-on' &&
                    activeRoute !== 'follow-up' &&
                    activeRoute !== 'history'
                  ) {
                    onNavigate('dashboard');
                  }
                }}
                placeholder="Search commitments or people..."
                aria-label="Search commitments or people"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500 dark:focus:bg-slate-900"
              />
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleNavSelect('notifications')}
                aria-current={activeRoute === 'notifications' ? 'page' : undefined}
              >
                <Bell className="h-4 w-4" />
                <span>Alerts</span>
                {counts.unreadNotifications > 0 && (
                  <span className="font-mono tabular-nums text-blue-700 dark:text-blue-300">
                    {counts.unreadNotifications}
                  </span>
                )}
              </Button>
            </div>
          </header>

          {/* Mobile / Tablet Compact Top Bar (non-sticky to preserve >= 85% scroll viewport) */}
          <header className="flex lg:hidden items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => handleNavSelect('dashboard')}
              aria-label="Go to Dashboard"
              aria-current={activeRoute === 'dashboard' ? 'page' : undefined}
              className="flex items-center gap-2.5 min-h-[44px] rounded-xl px-1 -ml-1 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
            >
              <img src="/icon.svg" alt="Loopback" className="h-7 w-7 rounded-lg shrink-0" />
              <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Loopback
              </span>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={() => handleNavSelect('notifications')}
                aria-current={activeRoute === 'notifications' ? 'page' : undefined}
                aria-label={
                  counts.unreadNotifications > 0
                    ? `Notifications (${counts.unreadNotifications} unread)`
                    : 'Notifications'
                }
                className="relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Bell className="h-5 w-5" />
                {counts.unreadNotifications > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-700 px-1 font-mono text-[10px] font-semibold tabular-nums text-white dark:bg-blue-500">
                    {counts.unreadNotifications > 9 ? '9+' : counts.unreadNotifications}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleNavSelect('settings')}
                aria-current={activeRoute === 'settings' ? 'page' : undefined}
                aria-label="Settings"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Settings className="h-5 w-5" />
              </button>
            </div>
          </header>

          {/* Page Viewport */}
          <main className="flex-1 px-4 py-6 pb-safe-main sm:px-6 lg:px-8 lg:py-8 lg:pb-10">
            <div className="mx-auto w-full max-w-6xl">{children}</div>
          </main>
        </div>
      </div>

      {/* Mobile / Tablet Bottom Thumb Navigation Bar (< 1024px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center h-15 px-1">
          <button
            type="button"
            onClick={() => handleNavSelect('dashboard')}
            aria-current={activeRoute === 'dashboard' ? 'page' : undefined}
            className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
              activeRoute === 'dashboard'
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <LayoutDashboard className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">Home</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavSelect('promised')}
            aria-current={activeRoute === 'promised' ? 'page' : undefined}
            className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
              activeRoute === 'promised'
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <ArrowUpRight className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">Promised</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavSelect('create')}
            aria-label="Create Commitment"
            aria-current={activeRoute === 'create' ? 'page' : undefined}
            className="flex min-h-[44px] min-w-0 flex-col items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
          >
            <span
              className={`flex h-10 w-12 items-center justify-center rounded-xl transition-colors ${
                activeRoute === 'create'
                  ? 'bg-blue-800 text-white dark:bg-blue-500'
                  : 'bg-blue-700 text-white dark:bg-blue-600'
              }`}
            >
              <Plus className="h-5 w-5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNavSelect('waiting-on')}
            aria-current={activeRoute === 'waiting-on' ? 'page' : undefined}
            className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
              activeRoute === 'waiting-on'
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <ArrowDownLeft className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">Waiting On</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-expanded={mobileMenuOpen}
            aria-haspopup="dialog"
            className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
              isMenuRouteActive || mobileMenuOpen
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Menu className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Bottom Sheet for remaining core sections */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-slate-950/50 backdrop-blur-xs lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="More navigation sections"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="max-h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border-t border-slate-200 bg-white p-5 pb-safe-modal dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                All Sections
              </h2>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 space-y-1">
              {[
                {id: 'follow-up' as AppRoute, label: 'Follow Up', icon: Clock, count: counts.attentionNeeded},
                {id: 'history' as AppRoute, label: 'History', icon: History},
                {
                  id: 'notifications' as AppRoute,
                  label: 'Notifications',
                  icon: Bell,
                  count: counts.unreadNotifications,
                },
                {id: 'settings' as AppRoute, label: 'Settings', icon: Settings},
              ].map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavSelect(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full min-h-[48px] items-center justify-between rounded-xl px-4 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
                      active
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-5 w-5" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {accountEmail && (
              <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 truncate dark:border-slate-800 dark:text-slate-400">
                Signed in as {accountEmail}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
