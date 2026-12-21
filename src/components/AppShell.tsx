import { useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ClipboardList,
  Home,
  LogOut,
  Menu,
  Plus,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { FloatingScrollControls } from './ScrollMotion';
import type { AppRoute, User } from '../types';

interface AppShellProps {
  user: User;
  activeRoute: AppRoute;
  breadcrumb: string;
  onNavigate: (route: AppRoute) => void;
  onLogout: () => void;
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
  children: ReactNode;
}

interface NavItem {
  route: AppRoute;
  label: string;
  icon: typeof BarChart3;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { route: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { route: 'products', label: 'Products', icon: Boxes },
  { route: 'orders', label: 'Orders', icon: ClipboardList },
  { route: 'stock', label: 'Inventory & Stock', icon: ArrowLeftRight },
  { route: 'restock', label: 'Restock Advisor', icon: Sparkles },
  { route: 'staff', label: 'Staff Management', icon: Users, adminOnly: true },
];

export function AppShell({
  user,
  activeRoute,
  breadcrumb,
  onNavigate,
  onLogout,
  primaryAction,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || user.role === 'admin');

  const isRouteActive = (navRoute: AppRoute) => {
    if (navRoute === 'products') {
      return (
        activeRoute === 'products' ||
        activeRoute === 'product-new' ||
        activeRoute === 'product-edit'
      );
    }
    if (navRoute === 'orders') {
      return (
        activeRoute === 'orders' ||
        activeRoute === 'order-detail' ||
        activeRoute === 'order-new'
      );
    }
    return activeRoute === navRoute;
  };

  const renderNav = (closeMobile = false) => (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100">
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-800">
        <button
          type="button"
          onClick={() => {
            onNavigate('dashboard');
            if (closeMobile) setMobileOpen(false);
          }}
          className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          StockPilot
        </button>
        {closeMobile && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 text-slate-400 hover:text-white rounded-md"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(item.route);
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => {
                onNavigate(item.route);
                if (closeMobile) setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-950/30 translate-x-0.5'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/90 hover:translate-x-0.5'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-slate-800 space-y-1">
          <button
            type="button"
            onClick={() => {
              onNavigate('order-new');
              if (closeMobile) setMobileOpen(false);
            }}
            className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeRoute === 'order-new'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0 text-slate-400" />
            <span>Create Order</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('home');
              if (closeMobile) setMobileOpen(false);
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 text-slate-300 hover:text-white hover:bg-slate-800"
          >
            <Home className="w-4 h-4 shrink-0 text-slate-400" />
            <span>Home &amp; Guide</span>
          </button>
        </div>
      </nav>

      <div className="p-4 border-t border-slate-800 bg-slate-950/50">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">{user.name}</p>
            <p className="text-xs text-slate-400 truncate">
              {user.role === 'admin' ? 'Administrator' : 'Store Staff'} · {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            aria-label="Sign out"
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Dark Navy Sidebar */}
      <aside className="hidden lg:block w-64 bg-slate-900 border-r border-slate-800 shrink-0 sticky top-0 h-screen">
        {renderNav(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[85vw] bg-slate-900 h-full border-r border-slate-800 z-10">
            {renderNav(true)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="relative flex-1 min-w-0 flex flex-col bg-slate-100">
        <div className="pointer-events-none fixed inset-0 lg:left-64 z-0 overflow-hidden" aria-hidden="true">
          <img
            src="/src/assets/images/hero_sunlit_storefront_1797648882297.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-[0.20] brightness-105"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-white/75 via-slate-100/70 to-slate-100/82" />
        </div>

        <header className="h-14 bg-white/92 backdrop-blur-md border-b border-slate-200/90 px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 shadow-[0_1px_12px_-6px_rgba(15,23,42,0.12)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">StockPilot</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{breadcrumb}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {primaryAction && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-gradient-to-r from-blue-600 to-indigo-600 rounded-md hover:from-blue-500 hover:to-indigo-500 shadow-sm whitespace-nowrap shrink-0 sp-btn-sheen"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{primaryAction.label}</span>
              </button>
            )}
          </div>
        </header>

        <main className="relative z-10 flex-1 w-full px-3 sm:px-5 lg:px-6 py-4 sm:py-6 sp-fade-up">
          {children}
        </main>

        <FloatingScrollControls showProgressBar={true} />
      </div>
    </div>
  );
}
