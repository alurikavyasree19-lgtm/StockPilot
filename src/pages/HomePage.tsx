import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch, ApiError, formatCurrency, setAuthToken } from '../api';
import {
  FloatingScrollControls,
  InlineScrollTopButton,
  Reveal,
} from '../components/ScrollMotion';
import type { AppRoute, User } from '../types';

interface HomePageProps {
  user: User | null;
  onNavigate: (route: AppRoute, id?: number) => void;
  onDemoLogin: (user: User, targetRoute?: AppRoute) => void;
}

interface ProcessStep {
  number: string;
  title: string;
  screen: string;
  targetRoute: AppRoute;
  summary: string;
  checklist: string[];
  expectedOutcome: string;
  safeguardCheck: string;
}

interface ShowcaseItem {
  sku: string;
  name: string;
  category: string;
  priceCents: number;
  stockNote: string;
  image: string;
}

const SHOWCASE_ITEMS: ShowcaseItem[] = [
  {
    sku: 'AUD-101',
    name: 'Aethel Studio Wireless Headphones',
    category: 'Audio & Tech',
    priceCents: 24900,
    stockNote: '2 Variants · Low-Stock Alert',
    image: '/src/assets/images/prod_audio_headphones_1797606974258.jpg',
  },
  {
    sku: 'KIT-201',
    name: 'Stagg Matte Gooseneck Kettle',
    category: 'Kitchen & Brew',
    priceCents: 16500,
    stockNote: '2 Variants · Fast Mover',
    image: '/src/assets/images/prod_ceramic_kettle_1797606974304.jpg',
  },
  {
    sku: 'WRK-301',
    name: 'Keycraft 65% Aluminum Keyboard',
    category: 'Workspace',
    priceCents: 18900,
    stockNote: '2 Variants · Tracked Daily',
    image: '/src/assets/images/prod_mech_keyboard_1797606976501.jpg',
  },
  {
    sku: 'BAG-401',
    name: 'Northline Waxed Canvas Daypack',
    category: 'Carry & Travel',
    priceCents: 19500,
    stockNote: '2 Variants · Restock Watch',
    image: '/src/assets/images/prod_leather_pack_1797606974752.jpg',
  },
  {
    sku: 'LGT-501',
    name: 'Lumen Articulated LED Task Lamp',
    category: 'Lighting',
    priceCents: 14200,
    stockNote: 'In Stock · 19 Units',
    image: '/src/assets/images/prod_desk_lamp_1797606976398.jpg',
  },
  {
    sku: 'DRK-601',
    name: 'Equilibrium Insulated Flask 532ml',
    category: 'Drinkware & Home',
    priceCents: 3800,
    stockNote: 'High Volume · Core SKU',
    image: '/src/assets/images/prod_insulated_flask_1797606976559.jpg',
  },
];

const SCROLL_SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'showcase', label: 'Catalog Showcase' },
  { id: 'capabilities', label: 'Capabilities' },
  { id: 'how-to-check', label: 'How to Check' },
  { id: 'roles', label: 'Roles' },
  { id: 'demo-access', label: 'Demo Access' },
];

const PROCESS_STEPS: ProcessStep[] = [
  {
    number: '01',
    title: 'Inspect Live Store Baseline',
    screen: 'Dashboard',
    targetRoute: 'dashboard',
    summary:
      'Start on the Store Overview immediately after signing in to review active catalog volume, today’s revenue, pending fulfillment counts, and category stock distribution.',
    checklist: [
      'Review the 6 KPI summary cards: Total Products (32 seeded), Total Stock Units, Today’s Sales, Total Orders (58 seeded), Pending Orders, and Low Stock Products.',
      'Switch the Sales Performance chart between Daily (14 days), Weekly (4 weeks), and Monthly (6 months) views and hover individual bars for exact order counts.',
      'Check Low-Stock Alerts and Recent Stock Movements to spot SKUs near their threshold before opening orders.',
    ],
    expectedOutcome:
      'Every KPI, category bar, and recent movement row reflects live SQLite totals with tabular numeric alignment.',
    safeguardCheck:
      'Confirmed via GET /api/dashboard/summary; figures automatically exclude cancelled orders from revenue totals.',
  },
  {
    number: '02',
    title: 'Create a Product & Test AI Copy',
    screen: 'Products → Add Product',
    targetRoute: 'product-new',
    summary:
      'Build multi-variant catalog records with verified product photography and structured AI merchandising copy that staff inspect and edit before saving.',
    checklist: [
      'Enter Product Name, Category, SKU, Price, Low-Stock Limit, and optional Features, Target Audience, and Keywords.',
      'Upload a product photo (up to 5 MB); the backend verifies real PNG, JPEG, or WebP magic bytes before storing.',
      'Click Generate AI Copy to produce a refined title, short summary, detailed description, tags, and SEO keywords, adjust them if needed, and save.',
    ],
    expectedOutcome:
      'The new product appears immediately in Product Catalog with variant stock rows and an initial stock movement entry.',
    safeguardCheck:
      'If GEMINI_API_KEY is unavailable or slow, the form retains manual editing so staff are never blocked.',
  },
  {
    number: '03',
    title: 'Place an Order & Verify Stock Locking',
    screen: 'Orders → Create Order',
    targetRoute: 'order-new',
    summary:
      'Select customer contact details and one or more SKU variants while atomic database transactions prevent overselling the final remaining unit.',
    checklist: [
      'Add a line item, verify the live available stock badge next to the variant selector, and test entering a quantity higher than available stock.',
      'Submit a valid quantity with customer name, email, and phone number to reserve stock immediately.',
      'Open the newly created order to confirm its line items, calculated subtotal, and initial "placed" entry in the status history log.',
    ],
    expectedOutcome:
      'Variant stock drops immediately by the ordered quantity, and a negative order_placed movement is written with your user name and timestamp.',
    safeguardCheck:
      'Two concurrent orders competing for the last unit execute inside BEGIN IMMEDIATE transactions; the second receives 409 Conflict with zero negative stock.',
  },
  {
    number: '04',
    title: 'Advance Fulfillment & Test Safe Cancellation',
    screen: 'Orders → Order Detail',
    targetRoute: 'orders',
    summary:
      'Track each order across placed, packed, shipped, and delivered states while enforcing strict rules around cancellations and stock restoration.',
    checklist: [
      'On a placed or packed order, click Cancel Order and confirm in the dialog; verify stock returns to every variant.',
      'Attempt to cancel that same order a second time, or open any shipped/delivered order and check cancellation availability.',
      'Advance an active order from Placed → Packed → Shipped → Delivered and watch the timestamped status timeline update.',
    ],
    expectedOutcome:
      'Cancelling a placed or packed order restores stock exactly once with an order_cancelled movement; shipped and delivered orders cannot be cancelled.',
    safeguardCheck:
      'Products with historical orders are archived (not permanently deleted) so past order receipts remain intact.',
  },
  {
    number: '05',
    title: 'Audit Ledger, Restock Math & CSV Exports',
    screen: 'Inventory & Stock · Restock Advisor',
    targetRoute: 'restock',
    summary:
      'Review every stock adjustment in the audit ledger, compute reorder quantities from 30-day sales velocity, and export clean CSV spreadsheets.',
    checklist: [
      'Open Inventory & Stock to filter every manual stock-in, adjustment, order deduction, and cancellation return by user and reason.',
      'Open Restock Advisor and toggle Target Coverage between 15 and 30 days to watch daysLeft and recommendedReorderQty recalculate live.',
      'Scroll to zero-sale items to verify they display "Not enough sales data", and download Orders, Full Stock, and Low-Stock CSV reports.',
    ],
    expectedOutcome:
      'Formulas compute avgDailySales = sold30d / 30 and reorderQty = max(0, ceil(avgDailySales * coverageDays) - currentStock) with clear plain-English explanations.',
    safeguardCheck:
      'Admins can also open Staff Management to add, edit, reset passwords, or deactivate staff accounts while staff accounts receive 403 on admin routes.',
  },
];

const HERO_IMG = '/src/assets/images/hero_sunlit_storefront_1797648882297.jpg';
const CATALOG_IMG = '/src/assets/images/section_catalog_gallery_1797609397989.jpg';
const ANALYTICS_IMG = '/src/assets/images/section_analytics_desk_1797609399032.jpg';
const PROCESS_IMG = '/src/assets/images/process_packing_station_1797609394522.jpg';
const LOGIN_BACKDROP_IMG = '/src/assets/images/login_warehouse_backdrop_1797609397379.jpg';

export function HomePage({ user, onNavigate, onDemoLogin }: HomePageProps) {
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [demoLoading, setDemoLoading] = useState<'admin' | 'staff' | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const showcaseRef = useRef<HTMLDivElement>(null);

  const currentStep = PROCESS_STEPS[activeStepIdx];

  const scrollShowcase = (direction: 'left' | 'right') => {
    const el = showcaseRef.current;
    if (!el) return;
    const distance = Math.max(300, Math.round(el.clientWidth * 0.72));
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  const scrollToElement = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleInstantDemo = async (role: 'admin' | 'staff', targetRoute: AppRoute = 'dashboard') => {
    setDemoError(null);
    if (user) {
      onNavigate(targetRoute);
      return;
    }

    setDemoLoading(role);
    try {
      const credentials =
        role === 'admin'
          ? { email: 'admin@stockpilot.demo', password: 'AdminPass123!' }
          : { email: 'staff@stockpilot.demo', password: 'StaffPass123!' };

      const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(credentials),
      });
      setAuthToken(res.token);
      onDemoLogin(res.user, targetRoute);
    } catch (err) {
      setDemoError(
        err instanceof ApiError
          ? err.message
          : 'Could not launch demo session right now. Use Sign In instead.',
      );
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: [Brand] — [4 clean nav links] — [1 primary action] */}
      <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-slate-200/90 shadow-[0_2px_16px_-10px_rgba(15,23,42,0.18)]">
        <div className="sp-container h-16 flex items-center justify-between gap-8">
          <a
            href="#/home"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            StockPilot
          </a>

          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
            aria-label="Primary"
          >
            <button
              type="button"
              onClick={() => scrollToElement('showcase')}
              className="sp-nav-link hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Showcase
            </button>
            <button
              type="button"
              onClick={() => scrollToElement('capabilities')}
              className="sp-nav-link hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </button>
            <button
              type="button"
              onClick={() => scrollToElement('how-to-check')}
              className="sp-nav-link hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              How to Check
            </button>
            <button
              type="button"
              onClick={() => scrollToElement('roles')}
              className="sp-nav-link hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Roles
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(user ? 'dashboard' : 'login')}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-gradient-to-r from-slate-900 to-blue-900 rounded-md hover:from-blue-700 hover:to-indigo-700 shadow-sm whitespace-nowrap shrink-0 sp-btn-sheen"
            >
              {user ? 'Open Workspace' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      {/* Section 1: Full-width Hero Banner with bright sunlit storefront photography */}
      <section
        id="overview"
        className="relative overflow-hidden bg-slate-800 text-white border-b border-slate-300"
      >
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          <img
            src={HERO_IMG}
            alt="Sunlit StockPilot showroom and fulfillment counter"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center sp-bg-drift brightness-[1.03] saturate-[1.06]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-900/78 via-slate-900/46 to-slate-900/12" />
          <div className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-slate-900/65 to-transparent" />
        </div>

        <div className="relative sp-container py-16 sm:py-24 lg:py-28">
          <div className="max-w-3xl sp-fade-up">
            <p className="text-xs font-medium tracking-wide text-blue-200">
              Store Inventory · Order Fulfillment · Restock Forecasting
            </p>
            <h1
              className="mt-3 font-bold tracking-tight text-white leading-[1.06]"
              style={{
                fontSize: 'clamp(2.25rem, 4.2vw, 3.75rem)',
                textWrap: 'balance',
              }}
            >
              Control every SKU, order, and restock decision in one workspace.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-100 leading-relaxed max-w-2xl">
              StockPilot keeps store teams aligned from product creation through delivery. Track
              multi-variant inventory, lock stock atomically at checkout, audit every unit change,
              and calculate 30-day reorder targets without spreadsheets.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => void handleInstantDemo('admin', 'dashboard')}
                disabled={demoLoading !== null}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 rounded-md hover:from-blue-500 hover:to-indigo-500 shadow-lg shadow-blue-950/30 whitespace-nowrap shrink-0 disabled:opacity-60 sp-btn-sheen"
              >
                <span>
                  {user
                    ? 'Enter Live Dashboard'
                    : demoLoading === 'admin'
                      ? 'Opening Demo...'
                      : 'Launch Admin Demo'}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => scrollToElement('how-to-check')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-slate-900/65 backdrop-blur border border-white/30 rounded-md hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 sp-btn-sheen"
              >
                <span>Read Process Guide</span>
              </button>
            </div>

            {demoError && (
              <p role="alert" className="mt-3 text-xs text-red-200">
                {demoError}
              </p>
            )}
          </div>

          {/* Grounded Operational Baseline Strip anchored below hero */}
          <div className="mt-14 pt-8 border-t border-white/25 grid grid-cols-2 lg:grid-cols-4 gap-6 sp-stagger-2">
            <div>
              <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">32</p>
              <p className="mt-1 text-xs text-slate-200">Seeded multi-variant products</p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">58</p>
              <p className="mt-1 text-xs text-slate-200">Historical 30-day orders</p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">
                15 Days
              </p>
              <p className="mt-1 text-xs text-slate-200">Default restock coverage target</p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">Zero</p>
              <p className="mt-1 text-xs text-slate-200">Negative stock via atomic locks</p>
            </div>
          </div>

          {/* Animated Scroll-Down Explore Button */}
          <div className="mt-10 flex justify-center">
            <button
              type="button"
              onClick={() => scrollToElement('showcase')}
              className="group inline-flex flex-col items-center gap-1 text-xs font-medium text-white/90 hover:text-white transition-colors sp-float-bounce"
              aria-label="Scroll to catalog showcase"
            >
              <span>Scroll to explore</span>
              <span className="w-9 h-9 rounded-full bg-white/15 backdrop-blur border border-white/35 flex items-center justify-center group-hover:bg-blue-600 group-hover:border-blue-500 transition-colors">
                <ChevronDown className="w-4 h-4" />
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Section 2: Animated Horizontal Product Showcase Rail with Left/Right Scroll Buttons */}
      <section
        id="showcase"
        className="py-12 sm:py-16 bg-gradient-to-b from-white to-slate-50 border-b border-slate-200"
      >
        <div className="sp-container">
          <Reveal>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-blue-700">Live Seeded Inventory</p>
                <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Explore featured SKUs inside the demo catalog
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Scroll sideways with the animated controls to preview real seeded items priced in
                  Indian Rupees.
                </p>
              </div>

              {/* Animated Horizontal Scroll Controls */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => scrollShowcase('left')}
                  aria-label="Scroll products left"
                  title="Scroll left"
                  className="w-11 h-11 rounded-full bg-white border border-slate-300 text-slate-800 hover:bg-blue-600 hover:text-white hover:border-blue-600 shadow-sm flex items-center justify-center sp-scroll-btn"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollShowcase('right')}
                  aria-label="Scroll products right"
                  title="Scroll right"
                  className="w-11 h-11 rounded-full bg-slate-900 border border-slate-900 text-white hover:bg-blue-600 hover:border-blue-600 shadow-sm flex items-center justify-center sp-scroll-btn"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </Reveal>

          <Reveal delay={1}>
            <div
              ref={showcaseRef}
              className="mt-7 flex gap-5 overflow-x-auto snap-x snap-mandatory pb-4 sp-no-scrollbar scroll-smooth"
            >
              {SHOWCASE_ITEMS.map((item) => (
                <article
                  key={item.sku}
                  onClick={() => void handleInstantDemo('admin', 'products')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleInstantDemo('admin', 'products');
                    }
                  }}
                  className="group snap-start shrink-0 w-[290px] sm:w-[330px] lg:w-[360px] rounded-xl overflow-hidden bg-white border border-slate-200 cursor-pointer sp-card-lift"
                >
                  <div className="relative h-52 overflow-hidden bg-slate-100">
                    <img
                      src={item.image}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-900/45 via-transparent to-transparent opacity-80" />
                    <span className="absolute bottom-3 left-3 text-xs font-mono font-medium text-white">
                      {item.sku} · {item.category}
                    </span>
                  </div>
                  <div className="p-4 sm:p-5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 truncate group-hover:text-blue-700 transition-colors">
                        {item.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">{item.stockNote}</p>
                    </div>
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900 shrink-0">
                      {formatCurrency(item.priceCents)}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* Section 3: Core Capabilities Bento Grid with full-width edge-to-edge rhythm */}
      <section id="capabilities" className="py-14 sm:py-20 border-b border-slate-200 bg-white">
        <div className="sp-container">
          <Reveal>
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-blue-700">Platform Architecture</p>
                <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Built for daily warehouse speed and clean audit trails.
                </h2>
                <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                  Every screen connects directly to server-validated REST APIs so product counts,
                  order statuses, and restock forecasts stay accurate across desktop and mobile.
                </p>
              </div>
              <button
                type="button"
                onClick={() => scrollToElement('how-to-check')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-600 hover:text-white border border-blue-200 rounded-md transition-colors whitespace-nowrap shrink-0 sp-btn-sheen"
              >
                <span>Jump to Step-by-Step Guide</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </Reveal>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Bento 1 */}
            <Reveal className="lg:col-span-7" delay={1}>
              <article className="h-full relative overflow-hidden rounded-xl border border-slate-200 bg-slate-800 text-white min-h-[320px] flex flex-col justify-end sp-card-lift">
                <img
                  src={CATALOG_IMG}
                  alt="Curated catalog products on travertine and slate display shelving"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover brightness-105 transition-transform duration-700 ease-out hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/84 via-slate-900/38 to-transparent" />
                <div className="relative p-6 sm:p-8 pointer-events-none">
                  <p className="text-xs font-mono text-blue-300">01. Catalog &amp; AI Copy Studio</p>
                  <h3 className="mt-2 text-xl font-semibold text-white">
                    Multi-variant SKUs with reviewed AI product copy
                  </h3>
                  <p className="mt-2 text-sm text-slate-200 leading-relaxed max-w-2xl">
                    Manage categories, SKUs, per-variant pricing, low-stock thresholds, and 5 MB
                    image uploads. Generate structured title, summary, description, tags, and SEO
                    keywords from the backend and edit every field before publishing.
                  </p>
                  <div className="mt-4 pt-4 border-t border-white/15 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-200 font-mono">
                    <span>Magic-byte upload guard</span>
                    <span aria-hidden="true">·</span>
                    <span>Strict JSON validation</span>
                    <span aria-hidden="true">·</span>
                    <span>Safe archive protection</span>
                  </div>
                </div>
              </article>
            </Reveal>

            {/* Bento 2 */}
            <Reveal className="lg:col-span-5" delay={2}>
              <article className="h-full rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-blue-50/40 p-6 sm:p-8 flex flex-col justify-between sp-card-lift">
                <div>
                  <p className="text-xs font-mono text-indigo-700">
                    02. Order &amp; Stock Integrity
                  </p>
                  <h3 className="mt-2 text-xl font-semibold text-slate-900">
                    Concurrent-safe checkout and reversible cancellations
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Orders move cleanly from Placed to Packed, Shipped, and Delivered with full
                    timestamped status history.
                  </p>
                </div>

                <div className="mt-6 space-y-2.5 pt-5 border-t border-slate-200 text-xs text-slate-700">
                  <div className="flex items-center justify-between">
                    <span>Concurrent last-item protection</span>
                    <span className="font-mono font-semibold text-slate-900">409 Conflict</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Double-cancel prevention</span>
                    <span className="font-mono font-semibold text-slate-900">400 Guarded</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Post-shipment cancel lock</span>
                    <span className="font-mono font-semibold text-slate-900">Enforced</span>
                  </div>
                </div>
              </article>
            </Reveal>

            {/* Bento 3 */}
            <Reveal className="lg:col-span-5" delay={2}>
              <article className="h-full rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 p-6 sm:p-8 flex flex-col justify-between sp-card-lift">
                <div>
                  <p className="text-xs font-mono text-indigo-700">
                    03. Restock Velocity Advisor
                  </p>
                  <h3 className="mt-2 text-xl font-semibold text-slate-900">
                    Transparent 30-day reorder math
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Calculates daily velocity from non-cancelled sales over the past 30 days, flags
                    items running low within your target window, and marks zero-sale SKUs clearly as
                    &ldquo;Not enough sales data&rdquo;.
                  </p>
                </div>

                <div className="mt-6 p-3.5 rounded-lg bg-slate-900 text-blue-200 border border-slate-800 font-mono text-xs space-y-1">
                  <p>avgDailySales = sold30d / 30</p>
                  <p>daysLeft = currentStock / avgDailySales</p>
                  <p>reorder = max(0, ceil(avg * days) - stock)</p>
                </div>
              </article>
            </Reveal>

            {/* Bento 4 */}
            <Reveal className="lg:col-span-7" delay={3}>
              <article className="h-full relative overflow-hidden rounded-xl border border-slate-200 bg-slate-800 text-white min-h-[320px] flex flex-col justify-end sp-card-lift">
                <img
                  src={ANALYTICS_IMG}
                  alt="Operations desk overlooking modern warehouse fulfillment floor"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover brightness-105 transition-transform duration-700 ease-out hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/84 via-slate-900/38 to-transparent" />
                <div className="relative p-6 sm:p-8 pointer-events-none">
                  <p className="text-xs font-mono text-blue-300">
                    04. Sales Analytics &amp; Ledger
                  </p>
                  <h3 className="mt-2 text-xl font-semibold text-white">
                    Daily, weekly, and monthly trends with instant CSV exports
                  </h3>
                  <p className="mt-2 text-sm text-slate-200 leading-relaxed max-w-2xl">
                    Inspect top-selling items, category unit depth, every historical stock delta
                    with who/when/why accountability, and download Orders, Full Stock, or Low-Stock
                    CSV reports in one click.
                  </p>
                  <div className="mt-4 pt-4 border-t border-white/15 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-200 font-mono">
                    <span>Orders CSV</span>
                    <span aria-hidden="true">·</span>
                    <span>Stock Inventory CSV</span>
                    <span aria-hidden="true">·</span>
                    <span>Low-Stock Watchlist CSV</span>
                  </div>
                </div>
              </article>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Section 4: Detailed "How to Check the Process" Interactive Guide */}
      <section
        id="how-to-check"
        className="relative overflow-hidden py-16 sm:py-22 bg-slate-800 text-white border-b border-slate-300"
      >
        <div className="absolute inset-0" aria-hidden="true">
          <img
            src={PROCESS_IMG}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-75 brightness-105"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-900/68 via-slate-900/52 to-slate-900/70" />
        </div>

        <div className="relative sp-container">
          <Reveal>
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-blue-300">Operational Verification Guide</p>
                <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  How to check the full StockPilot workflow step by step
                </h2>
                <p className="mt-3 text-sm sm:text-base text-slate-200 leading-relaxed">
                  Select any stage below to review the exact screen to open, what actions to test,
                  what database updates occur, and which edge-case protections to verify.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveStepIdx((i) => Math.max(0, i - 1))}
                  disabled={activeStepIdx === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900/80 border border-white/25 rounded-md hover:bg-blue-600 hover:border-blue-500 disabled:opacity-40 whitespace-nowrap sp-scroll-btn"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveStepIdx((i) => Math.min(PROCESS_STEPS.length - 1, i + 1))
                  }
                  disabled={activeStepIdx === PROCESS_STEPS.length - 1}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 border border-blue-500 rounded-md hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap sp-scroll-btn"
                >
                  <span>Next</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </Reveal>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Step Selector List */}
            <div className="lg:col-span-5 space-y-2.5">
              {PROCESS_STEPS.map((step, idx) => {
                const active = idx === activeStepIdx;
                return (
                  <button
                    key={step.number}
                    type="button"
                    onClick={() => setActiveStepIdx(idx)}
                    className={`w-full text-left p-4 rounded-xl border transition-all duration-200 ${
                      active
                        ? 'bg-white text-slate-900 border-white shadow-xl translate-x-1'
                        : 'bg-slate-900/72 backdrop-blur text-slate-100 border-white/15 hover:border-white/40 hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className={`text-xs font-mono font-semibold ${
                          active ? 'text-blue-700' : 'text-blue-300'
                        }`}
                      >
                        Step {step.number} · {step.screen}
                      </span>
                      <ChevronRight
                        className={`w-4 h-4 shrink-0 transition-transform ${
                          active ? 'text-blue-700 translate-x-0.5' : 'text-slate-400'
                        }`}
                      />
                    </div>
                    <p
                      className={`mt-1 text-sm font-semibold ${
                        active ? 'text-slate-900' : 'text-white'
                      }`}
                    >
                      {step.title}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Active Step Detail Card */}
            <div
              key={currentStep.number}
              className="lg:col-span-7 bg-white/98 text-slate-900 rounded-xl border border-white/60 shadow-2xl p-6 sm:p-8 sp-fade-up"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-xs font-mono text-blue-700">
                    Stage {currentStep.number} of 05 · {currentStep.screen}
                  </p>
                  <h3 className="mt-1 text-xl font-bold text-slate-900">{currentStep.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => void handleInstantDemo('admin', currentStep.targetRoute)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 rounded-md hover:from-blue-500 hover:to-indigo-500 shadow-sm whitespace-nowrap shrink-0 sp-btn-sheen"
                >
                  <span>{user ? `Open ${currentStep.screen}` : 'Try This Step in Demo'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="mt-4 text-sm text-slate-600 leading-relaxed">{currentStep.summary}</p>

              <div className="mt-6">
                <h4 className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Verification Actions</span>
                </h4>
                <ol className="mt-3 space-y-2.5">
                  {currentStep.checklist.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-3 text-sm text-slate-700">
                      <span className="w-5 h-5 rounded-md bg-blue-50 text-blue-700 font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-xs font-semibold text-slate-900">Expected Outcome</p>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    {currentStep.expectedOutcome}
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-blue-50/50 border border-blue-200/70">
                  <p className="text-xs font-semibold text-slate-900">Safeguard Verified</p>
                  <p className="mt-1.5 text-xs text-slate-700 leading-relaxed">
                    {currentStep.safeguardCheck}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 5: Role Permissions & Direct Demo Launch */}
      <section
        id="roles"
        className="relative overflow-hidden py-14 sm:py-20 bg-slate-100 border-b border-slate-200"
      >
        <div className="sp-container">
          <Reveal>
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-blue-700">Server-Enforced Access Control</p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Dedicated permissions for Administrators and Store Staff
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                Permissions are validated on every Express route via signed session tokens, not only
                hidden in the interface.
              </p>
            </div>
          </Reveal>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-5">
            <Reveal delay={1}>
              <div className="h-full bg-white border border-slate-200 rounded-xl p-6 sm:p-8 sp-card-lift">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900">Administrator</h3>
                  <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0" />
                </div>
                <p className="mt-1.5 text-xs text-slate-500 font-mono">
                  admin@stockpilot.demo · Full Store Governance
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                  {[
                    'Full sales analytics, category inventory overview, and KPI dashboard',
                    'Create, edit, archive, and delete-guard products and variants',
                    'Run AI product descriptions and AI executive restock briefings',
                    'Create staff accounts, reset passwords, and activate/deactivate access',
                    'Download Orders, Full Stock, and Low-Stock CSV reports',
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>

            <Reveal delay={2}>
              <div className="h-full bg-white border border-slate-200 rounded-xl p-6 sm:p-8 sp-card-lift">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900">Store Staff</h3>
                  <Lock className="w-5 h-5 text-indigo-600 shrink-0" />
                </div>
                <p className="mt-1.5 text-xs text-slate-500 font-mono">
                  staff@stockpilot.demo · Fulfillment &amp; Catalog
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                  {[
                    'View live dashboard KPIs, alerts, and recent stock movements',
                    'Add and update catalog products, stock adjustments, and AI copy drafts',
                    'Create customer orders with real-time variant stock verification',
                    'Advance fulfillment stages (placed → packed → shipped → delivered)',
                    'Blocked with HTTP 403 from Staff Management and admin-only endpoints',
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          </div>

          {/* Demo Access Banner with architectural warehouse backdrop */}
          <Reveal delay={2}>
            <div
              id="demo-access"
              className="mt-10 relative overflow-hidden rounded-xl border border-slate-300 bg-slate-800 text-white shadow-lg"
            >
              <img
                src={LOGIN_BACKDROP_IMG}
                alt=""
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover brightness-105 sp-bg-drift"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-slate-900/80 via-slate-900/48 to-slate-900/20" />

              <div className="relative p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="max-w-xl">
                  <p className="text-xs font-mono text-blue-300">Ready to Inspect</p>
                  <h3 className="mt-2 text-2xl font-bold text-white">
                    Jump directly into a seeded demo workspace
                  </h3>
                  <p className="mt-2 text-sm text-slate-200 leading-relaxed">
                    Test both roles right away with 32 seeded products, 58 historical orders, and
                    live restock velocity calculations, or sign in with custom credentials.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleInstantDemo('admin', 'dashboard')}
                    disabled={demoLoading !== null}
                    className="px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 rounded-md hover:from-blue-500 hover:to-indigo-500 shadow-md whitespace-nowrap disabled:opacity-60 sp-btn-sheen"
                  >
                    {demoLoading === 'admin' ? 'Signing in...' : 'Open Admin Demo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleInstantDemo('staff', 'dashboard')}
                    disabled={demoLoading !== null}
                    className="px-4 py-2.5 text-sm font-semibold text-slate-900 bg-white rounded-md hover:bg-slate-100 whitespace-nowrap disabled:opacity-60 sp-btn-sheen"
                  >
                    {demoLoading === 'staff' ? 'Signing in...' : 'Open Staff Demo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(user ? 'dashboard' : 'login')}
                    className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900/50 backdrop-blur border border-white/35 rounded-md hover:bg-white/20 transition-colors whitespace-nowrap"
                  >
                    {user ? 'Go to Dashboard' : 'Sign In Form'}
                  </button>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Quiet Footer with inline animated Back to Top button */}
      <footer className="bg-white py-7 border-t border-slate-200">
        <div className="sp-container flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-semibold text-slate-900">StockPilot</span>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            <span>Inventory, Order Fulfillment &amp; 30-Day Restock Advisor</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => scrollToElement('showcase')}
              className="hover:text-slate-900 transition-colors"
            >
              Showcase
            </button>
            <button
              type="button"
              onClick={() => scrollToElement('capabilities')}
              className="hover:text-slate-900 transition-colors"
            >
              Capabilities
            </button>
            <button
              type="button"
              onClick={() => scrollToElement('how-to-check')}
              className="hover:text-slate-900 transition-colors"
            >
              Process Guide
            </button>
            <button
              type="button"
              onClick={() => scrollToElement('roles')}
              className="hover:text-slate-900 transition-colors"
            >
              Roles
            </button>
            <InlineScrollTopButton />
          </div>
        </div>
      </footer>

      {/* Animated scroll progress bar, right-edge section jumper, and floating scroll up/down buttons */}
      <FloatingScrollControls sections={SCROLL_SECTIONS} showProgressBar={true} />
    </div>
  );
}
