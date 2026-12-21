import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Lock, Mail } from 'lucide-react';
import { apiFetch, ApiError, setAuthToken } from '../api';
import type { User } from '../types';

interface LoginPageProps {
  onLoginSuccess: (user: User) => void;
  onBackHome: () => void;
}

const LOGIN_BG = '/src/assets/images/login_warehouse_backdrop_1797609397379.jpg';

export function LoginPage({ onLoginSuccess, onBackHome }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const performLogin = async (loginEmail: string, loginPassword: string) => {
    setError(null);
    if (!loginEmail.trim() || !loginPassword) {
      setError('Enter both your email address and password.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      setAuthToken(data.token);
      onLoginSuccess(data.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await performLogin(email, password);
  };

  const launchDemo = async (role: 'admin' | 'staff') => {
    const demoEmail = role === 'admin' ? 'admin@stockpilot.demo' : 'staff@stockpilot.demo';
    const demoPass = role === 'admin' ? 'AdminPass123!' : 'StaffPass123!';
    setEmail(demoEmail);
    setPassword(demoPass);
    await performLogin(demoEmail, demoPass);
  };

  return (
    <div className="relative min-h-screen bg-slate-800 flex flex-col justify-center overflow-hidden px-3 sm:px-6 lg:px-8 py-8 sm:py-12">
      {/* Full-bleed atmospheric warehouse backdrop */}
      <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
        <img
          src={LOGIN_BG}
          alt="StockPilot warehouse dispatch counter at dawn"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover sp-bg-drift brightness-110 saturate-105"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-900/52 via-slate-900/30 to-slate-900/45" />
      </div>

      <div className="relative w-full">
        <div className="mb-6">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home &amp; Process Guide</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Editorial Operations Panel */}
          <div className="lg:col-span-6 rounded-xl border border-white/25 bg-slate-900/58 backdrop-blur-md p-6 sm:p-10 text-white flex flex-col justify-between sp-fade-up">
            <div>
              <p className="text-xs font-mono text-blue-300">StockPilot Store Operations</p>
              <h1
                className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-white"
                style={{ textWrap: 'balance' }}
              >
                Inventory, order fulfillment, and restock math in one place.
              </h1>
              <p className="mt-4 text-sm text-slate-300 leading-relaxed">
                Sign in with your administrator or store staff credentials, or launch either demo
                account directly to inspect the 32 seeded products, 58 historical orders, and
                30-day restock planner.
              </p>
            </div>

            <div className="mt-8 pt-6 border-t border-white/15 space-y-3 text-xs text-slate-300">
              <div className="flex items-center justify-between gap-4">
                <span>Administrator demo</span>
                <span className="font-mono text-slate-100">admin@stockpilot.demo</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Store staff demo</span>
                <span className="font-mono text-slate-100">staff@stockpilot.demo</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Session security</span>
                <span className="font-mono text-slate-100">scrypt + HMAC token</span>
              </div>
            </div>
          </div>

          {/* Right Sign-In Form Card */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 sm:p-10 shadow-xl sp-stagger-1">
            <h2 className="text-xl font-bold text-slate-900">Sign in to workspace</h2>
            <p className="mt-1 text-xs text-slate-500">
              Enter your email and password or start a one-click demo session below.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@stockpilot.demo"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 rounded-md hover:from-blue-500 hover:to-indigo-500 shadow-sm disabled:opacity-50 sp-btn-sheen"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-200">
              <p className="text-xs font-medium text-slate-700 mb-3">One-click demo sign-in</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void launchDemo('admin')}
                  className="text-left px-3.5 py-2.5 border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-blue-300 transition-colors disabled:opacity-50 sp-card-lift"
                >
                  <span className="flex items-center justify-between text-xs font-semibold text-slate-900">
                    <span>Admin Demo</span>
                    <ArrowRight className="w-3.5 h-3.5 text-blue-600" />
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-500 font-mono truncate">
                    admin@stockpilot.demo
                  </span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void launchDemo('staff')}
                  className="text-left px-3.5 py-2.5 border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-indigo-300 transition-colors disabled:opacity-50 sp-card-lift"
                >
                  <span className="flex items-center justify-between text-xs font-semibold text-slate-900">
                    <span>Staff Demo</span>
                    <ArrowRight className="w-3.5 h-3.5 text-indigo-600" />
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-500 font-mono truncate">
                    staff@stockpilot.demo
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
