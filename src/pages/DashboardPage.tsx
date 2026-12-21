import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Download, Plus } from 'lucide-react';
import { apiFetch, ApiError, downloadCsv, formatCurrency, formatShortDate } from '../api';
import { ProductThumb } from '../components/ProductThumb';
import { ErrorState, TableSkeleton } from '../components/StateViews';
import type { AppRoute, DashboardReport } from '../types';
import { statusColorClass } from './OrdersPage';

interface DashboardPageProps {
  onNavigate: (route: AppRoute, id?: number) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const [data, setData] = useState<DashboardReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chartPeriod, setChartPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const report = await apiFetch<DashboardReport>('/api/reports/dashboard');
      setData(report);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white border border-slate-200 rounded-lg p-4 h-24 animate-pulse" />
          ))}
        </div>
        <TableSkeleton rows={5} />
      </div>
    );
  }

  if (error || !data) {
    return <ErrorState message={error || 'Unable to load dashboard.'} onRetry={loadDashboard} />;
  }

  const activeSeries =
    chartPeriod === 'weekly'
      ? data.weeklySeries
      : chartPeriod === 'monthly'
        ? data.monthlySeries
        : data.salesSeries;

  const maxSales = Math.max(...activeSeries.map((d) => d.salesCents), 100);
  const activeBar =
    hoveredIdx !== null && activeSeries[hoveredIdx]
      ? activeSeries[hoveredIdx]
      : activeSeries[activeSeries.length - 1];

  const maxCategoryUnits = Math.max(...data.inventoryOverview.map((c) => c.totalUnits), 1);

  return (
    <div className="space-y-6">
      {/* Atmospheric Operations Overview Banner */}
      <section className="relative overflow-hidden rounded-xl border border-slate-300 bg-slate-800 text-white shadow-sm sp-fade-up">
        <img
          src="/src/assets/images/hero_sunlit_storefront_1797648882297.jpg"
          alt="Sunlit StockPilot showroom and fulfillment desk"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover brightness-105 sp-bg-drift"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-900/80 via-slate-900/45 to-slate-900/12" />

        <div className="relative p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="max-w-xl">
            <p className="text-xs font-mono text-blue-300">Live Workspace · Store Overview</p>
            <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-white">
              Sales, fulfillment queue, and inventory health
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-300">
              Monitor daily revenue velocity, verify pending shipments, and act on low-stock alerts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('product-new')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-500 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('order-new')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Order</span>
            </button>
            <button
              type="button"
              onClick={() => downloadCsv('/api/reports/low-stock/export', 'stockpilot-low-stock.csv')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-900/75 border border-slate-600 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Low-Stock CSV</span>
            </button>
          </div>
        </div>
      </section>

      {/* 6 Summary KPI Cards in balanced 3-col layout */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sp-stagger-1">
        <div className="bg-white border border-slate-200 rounded-xl p-5 sp-card-lift">
          <p className="text-xs font-medium text-slate-500">Total Products</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {data.kpis.totalProducts}
          </p>
          <p className="mt-1 text-xs text-slate-500">Active catalog SKUs</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sp-card-lift">
          <p className="text-xs font-medium text-slate-500">Total Stock Units</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {data.kpis.totalStockUnits}
          </p>
          <p className="mt-1 text-xs text-slate-500">Across all variants</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sp-card-lift">
          <p className="text-xs font-medium text-slate-500">Today&apos;s Sales</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(data.kpis.dailySalesCents)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            30d: {formatCurrency(data.kpis.revenue30dCents)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sp-card-lift">
          <p className="text-xs font-medium text-slate-500">Total Orders</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {data.kpis.totalOrders}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {data.kpis.todayOrderCount} placed today
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sp-card-lift">
          <p className="text-xs font-medium text-slate-500">Pending Orders</p>
          <p className="mt-2 text-2xl font-bold text-indigo-700 font-mono tabular-nums">
            {data.kpis.pendingFulfillmentCount}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="mt-1 text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
          >
            <span>Open queue</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sp-card-lift">
          <p className="text-xs font-medium text-slate-500">Low Stock Products</p>
          <p
            className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
              data.kpis.lowStockCount > 0 ? 'text-amber-600' : 'text-emerald-600'
            }`}
          >
            {data.kpis.lowStockCount}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('restock')}
            className="mt-1 text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
          >
            <span>Restock Advisor</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Sales Chart (Daily / Weekly / Monthly) + Inventory Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sp-stagger-2">
        <section className="lg:col-span-8 bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="relative overflow-hidden bg-slate-800 text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <img
              src="/src/assets/images/section_analytics_desk_1797609399032.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover brightness-105"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-900/78 via-slate-900/48 to-slate-900/24" />
            <div className="relative">
              <h3 className="text-base font-semibold text-white">Sales Performance</h3>
              {activeBar && (
                <p className="text-xs text-slate-300 mt-0.5 font-mono tabular-nums">
                  {activeBar.label}:{' '}
                  <strong className="text-white">{formatCurrency(activeBar.salesCents)}</strong> ·{' '}
                  {activeBar.orderCount} {activeBar.orderCount === 1 ? 'order' : 'orders'}
                </p>
              )}
            </div>

            <div className="relative flex items-center gap-1 p-1 bg-slate-800/90 border border-slate-700 rounded-md self-start sm:self-auto">
              {(['daily', 'weekly', 'monthly'] as const).map((period) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => {
                    setChartPeriod(period);
                    setHoveredIdx(null);
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded capitalize transition-colors whitespace-nowrap ${
                    chartPeriod === period
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {period}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5">
            <div className="h-52 flex items-end gap-1.5 sm:gap-2.5">
              {activeSeries.map((point, idx) => {
                const pct = Math.max(4, Math.round((point.salesCents / maxSales) * 100));
                const isHovered = hoveredIdx === idx;
                return (
                  <div
                    key={point.day}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="flex-1 flex flex-col items-center justify-end h-full"
                  >
                    <div className="w-full flex-1 flex items-end">
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t transition-colors ${
                          point.salesCents === 0
                            ? 'bg-slate-200/80'
                            : isHovered
                              ? 'bg-indigo-600'
                              : 'bg-blue-600/90'
                        }`}
                        title={`${point.label}: ${formatCurrency(point.salesCents)} (${point.orderCount} orders)`}
                      />
                    </div>
                    <span className="mt-2 text-[10px] text-slate-500 font-mono tabular-nums truncate max-w-full">
                      {chartPeriod === 'daily' ? point.label.split(' ')[0] : point.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Inventory Overview by Category */}
        <section className="lg:col-span-4 bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="relative overflow-hidden bg-slate-800 text-white px-5 py-4">
            <img
              src="/src/assets/images/section_catalog_gallery_1797609397989.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover brightness-105"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-900/76 via-slate-900/48 to-slate-900/24" />
            <div className="relative">
              <h3 className="text-base font-semibold text-white">Inventory Overview</h3>
              <p className="text-xs text-slate-300 mt-0.5">Stock units by category</p>
            </div>
          </div>
          <div className="p-5 space-y-3.5">
            {data.inventoryOverview.map((cat) => {
              const pct = Math.max(4, Math.round((cat.totalUnits / maxCategoryUnits) * 100));
              return (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 truncate">{cat.category}</span>
                    <span className="font-mono tabular-nums text-slate-600 shrink-0">
                      {cat.totalUnits} units ({cat.productCount})
                    </span>
                  </div>
                  <div className="h-2 bg-slate-200/80 rounded-full overflow-hidden">
                    <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Top Products & Low Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sp-stagger-3">
        <section className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="relative overflow-hidden bg-slate-800 text-white px-5 py-4 flex items-center justify-between">
            <img
              src="/src/assets/images/section_catalog_gallery_1797609397989.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover brightness-105"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-900/76 via-slate-900/46 to-slate-900/20" />
            <div className="relative">
              <h3 className="text-base font-semibold text-white">Best-Selling Products (30 Days)</h3>
              <p className="text-xs text-slate-300 mt-0.5">Ranked by net sales revenue</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="relative text-xs font-medium text-blue-300 hover:text-white whitespace-nowrap"
            >
              All products
            </button>
          </div>

          {data.topProducts.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 text-center">No sales recorded in the last 30 days.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.topProducts.map((item) => (
                <div
                  key={item.productId}
                  onClick={() => onNavigate('product-edit', item.productId)}
                  className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-100/70 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductThumb
                      name={item.name}
                      category={item.category}
                      imageUrl={item.imageUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                      <p className="text-xs text-slate-500 truncate">
                        <span className="font-mono">{item.sku}</span> · {item.category}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                      {formatCurrency(item.revenueCents)}
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {item.unitsSold} sold
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="relative overflow-hidden bg-slate-800 text-white px-5 py-4 flex items-center justify-between">
            <img
              src="/src/assets/images/login_warehouse_backdrop_1797609397379.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover brightness-110"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-900/76 via-slate-900/46 to-slate-900/20" />
            <div className="relative">
              <h3 className="text-base font-semibold text-white">Low-Stock Alerts</h3>
              <p className="text-xs text-slate-300 mt-0.5">Products at or below threshold</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('restock')}
              className="relative text-xs font-medium text-blue-300 hover:text-white whitespace-nowrap"
            >
              Restock Advisor
            </button>
          </div>

          {data.lowStockProducts.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 text-center">
              All active products are above their low-stock limits.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.lowStockProducts.map((item) => {
                const isZero = item.totalStock === 0;
                return (
                  <div
                    key={item.id}
                    onClick={() => onNavigate('product-edit', item.id)}
                    className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-100/70 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                      <p className="text-xs text-slate-500 truncate">
                        <span className="font-mono">{item.sku}</span> · Limit {item.lowStockLimit} units
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <AlertCircle
                        className={`w-4 h-4 ${isZero ? 'text-red-600' : 'text-amber-600'}`}
                      />
                      <span
                        className={`text-xs font-medium font-mono tabular-nums ${
                          isZero ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {isZero ? 'Out of stock' : `${item.totalStock} left`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Recent Orders & Recent Stock Movements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sp-stagger-4">
        <section className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="relative overflow-hidden bg-slate-800 text-white px-5 py-4 flex items-center justify-between">
            <img
              src="/src/assets/images/process_packing_station_1797609394522.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover brightness-105"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-900/76 via-slate-900/46 to-slate-900/20" />
            <h3 className="relative text-base font-semibold text-white">Recent Orders</h3>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="relative text-xs font-medium text-blue-300 hover:text-white whitespace-nowrap"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentOrders.map((ord) => (
              <div
                key={ord.id}
                onClick={() => onNavigate('order-detail', ord.id)}
                className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-100/70 cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    <span className="font-mono text-blue-700">{ord.orderNumber}</span> · {ord.customerName}
                  </p>
                  <p className="text-xs text-slate-500 font-mono">{formatShortDate(ord.placedAt)}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-mono tabular-nums font-medium text-slate-900">
                    {formatCurrency(ord.totalCents)}
                  </p>
                  <p className={`text-xs font-semibold capitalize ${statusColorClass(ord.status)}`}>
                    {ord.status}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="relative overflow-hidden bg-slate-800 text-white px-5 py-4 flex items-center justify-between">
            <img
              src="/src/assets/images/hero_fulfillment_studio_1797609396747.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover brightness-105"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-900/76 via-slate-900/46 to-slate-900/20" />
            <h3 className="relative text-base font-semibold text-white">Recent Stock Movements</h3>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="relative text-xs font-medium text-blue-300 hover:text-white whitespace-nowrap"
            >
              Full ledger
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentMovements.map((mov) => (
              <div key={mov.id} className="px-5 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{mov.productName}</p>
                  <p className="text-xs text-slate-500 truncate">
                    <span className="font-mono">{mov.sku}</span> · {mov.userName} · {formatShortDate(mov.createdAt)}
                  </p>
                </div>
                <span
                  className={`text-sm font-mono tabular-nums font-semibold shrink-0 ${
                    mov.delta > 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {mov.delta > 0 ? `+${mov.delta}` : mov.delta}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
