import { useCallback, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from './api';
import { AppShell } from './components/AppShell';
import { CreateOrderPage } from './pages/CreateOrderPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { OrderDetailPage } from './pages/OrderDetailPage';
import { OrdersPage } from './pages/OrdersPage';
import { ProductFormPage } from './pages/ProductFormPage';
import { ProductsPage } from './pages/ProductsPage';
import { RestockAdvisorPage } from './pages/RestockAdvisorPage';
import { SecurityPage } from './pages/SecurityPage';
import { StaffManagementPage } from './pages/StaffManagementPage';
import { StockHistoryPage } from './pages/StockHistoryPage';
import type { AppRoute, User } from './types';

interface RouteState {
  route: AppRoute;
  id?: number;
}

function parseHash(): RouteState {
  const raw = window.location.hash.replace(/^#\/?/, '');
  if (!raw || raw === 'home') return { route: 'home' };
  if (raw === 'login') return { route: 'login' };
  if (raw === 'dashboard') return { route: 'dashboard' };
  if (raw === 'products') return { route: 'products' };
  if (raw === 'products/new') return { route: 'product-new' };
  if (raw.startsWith('products/')) {
    const id = Number(raw.split('/')[1]);
    if (Number.isInteger(id) && id > 0) return { route: 'product-edit', id };
  }
  if (raw === 'orders') return { route: 'orders' };
  if (raw === 'orders/new') return { route: 'order-new' };
  if (raw.startsWith('orders/')) {
    const id = Number(raw.split('/')[1]);
    if (Number.isInteger(id) && id > 0) return { route: 'order-detail', id };
  }
  if (raw === 'stock') return { route: 'stock' };
  if (raw === 'restock') return { route: 'restock' };
  if (raw === 'staff') return { route: 'staff' };
  if (raw === 'security') return { route: 'security' };
  return { route: 'home' };
}

function toHash(route: AppRoute, id?: number): string {
  switch (route) {
    case 'home':
      return '#/home';
    case 'login':
      return '#/login';
    case 'products':
      return '#/products';
    case 'product-new':
      return '#/products/new';
    case 'product-edit':
      return `#/products/${id ?? ''}`;
    case 'orders':
      return '#/orders';
    case 'order-new':
      return '#/orders/new';
    case 'order-detail':
      return `#/orders/${id ?? ''}`;
    case 'stock':
      return '#/stock';
    case 'restock':
      return '#/restock';
    case 'staff':
      return '#/staff';
    case 'security':
      return '#/security';
    case 'dashboard':
    default:
      return '#/dashboard';
  }
}

function getBreadcrumb(route: AppRoute, id?: number): string {
  switch (route) {
    case 'home':
      return 'Home';
    case 'login':
      return 'Sign In';
    case 'dashboard':
      return 'Dashboard';
    case 'products':
      return 'Product Catalog';
    case 'product-new':
      return 'Add Product';
    case 'product-edit':
      return `Edit Product #${id ?? ''}`;
    case 'stock':
      return 'Stock History';
    case 'orders':
      return 'Orders';
    case 'order-new':
      return 'Create Order';
    case 'order-detail':
      return `Order #${id ?? ''}`;
    case 'restock':
      return 'Restock Advisor';
    case 'staff':
      return 'Staff Management';
    case 'security':
      return 'Account Security';
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [navState, setNavState] = useState<RouteState>(() => parseHash());
  const [alertsRefreshKey, setAlertsRefreshKey] = useState(0);

  useEffect(() => {
    const onHashChange = () => {
      setNavState(parseHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<{ user: User }>('/api/auth/me')
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const navigate = useCallback((route: AppRoute, id?: number) => {
    window.location.hash = toHash(route, id);
    setNavState({ route, id });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local state regardless
    }
    setAuthToken(null);
    setUser(null);
    navigate('home');
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Loading StockPilot...</div>
      </div>
    );
  }

  // Dedicated Home page (accessible before login and anytime via #/home)
  if (navState.route === 'home') {
    return <HomePage user={user} onNavigate={navigate} />;
  }

  if (!user || navState.route === 'login') {
    return (
      <LoginPage
        onLoginSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          navigate('dashboard');
        }}
        onBackHome={() => navigate('home')}
      />
    );
  }

  const primaryAction =
    navState.route === 'products'
      ? { label: 'Add Product', onClick: () => navigate('product-new') }
      : navState.route === 'order-new'
        ? undefined
        : { label: 'New Order', onClick: () => navigate('order-new') };

  return (
    <AppShell
      user={user}
      activeRoute={navState.route}
      breadcrumb={getBreadcrumb(navState.route, navState.id)}
      onNavigate={(route) => navigate(route)}
      onLogout={handleLogout}
      alertsRefreshKey={alertsRefreshKey}
      primaryAction={primaryAction}
    >
      {navState.route === 'dashboard' && <DashboardPage onNavigate={navigate} />}
      {navState.route === 'products' && <ProductsPage onNavigate={navigate} />}
      {navState.route === 'product-new' && <ProductFormPage onNavigate={navigate} />}
      {navState.route === 'product-edit' && (
        <ProductFormPage productId={navState.id} onNavigate={navigate} />
      )}
      {navState.route === 'stock' && <StockHistoryPage onNavigate={navigate} />}
      {navState.route === 'orders' && <OrdersPage onNavigate={navigate} />}
      {navState.route === 'order-new' && <CreateOrderPage onNavigate={navigate} />}
      {navState.route === 'order-detail' && navState.id && (
        <OrderDetailPage orderId={navState.id} onNavigate={navigate} />
      )}
      {navState.route === 'restock' && <RestockAdvisorPage onNavigate={navigate} />}
      {navState.route === 'staff' && (
        <StaffManagementPage
          currentUser={user}
          onReturnDashboard={() => navigate('dashboard')}
        />
      )}
      {navState.route === 'security' && (
        <SecurityPage onAlertsChanged={() => setAlertsRefreshKey((k) => k + 1)} />
      )}
    </AppShell>
  );
}
