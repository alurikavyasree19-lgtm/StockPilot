import { useCallback, useEffect, useState } from 'react';
import { PackagePlus, Search, Sparkles } from 'lucide-react';
import { apiFetch, ApiError } from '../api';
import { PaginationBar } from '../components/PaginationBar';
import { ProductThumb } from '../components/ProductThumb';
import { SectionBanner } from '../components/SectionBanner';
import { ErrorState, NoResultsState, TableSkeleton } from '../components/StateViews';
import { StockAdjustModal, type StockAdjustTarget } from '../components/StockAdjustModal';
import type { AppRoute, RestockInsights, RestockRecommendation } from '../types';

interface RestockAdvisorPageProps {
  onNavigate: (route: AppRoute, id?: number) => void;
}

const PAGE_SIZE = 12;

export function RestockAdvisorPage({ onNavigate }: RestockAdvisorPageProps) {
  const [items, setItems] = useState<RestockRecommendation[]>([]);
  const [coverageDays, setCoverageDays] = useState(15);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<'all' | 'needs_reorder' | 'insufficient_data'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [insights, setInsights] = useState<RestockInsights | null>(null);

  const [adjustTarget, setAdjustTarget] = useState<StockAdjustTarget | null>(null);

  const loadRecommendations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        coverageDays: number;
        recommendations: RestockRecommendation[];
      }>(`/api/inventory/restock-advisor?coverageDays=${coverageDays}`);
      setItems(res.recommendations);
      setPage(1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load restock forecast.');
    } finally {
      setLoading(false);
    }
  }, [coverageDays]);

  useEffect(() => {
    void loadRecommendations();
  }, [loadRecommendations]);

  const handleGenerateBriefing = async () => {
    setAiError(null);
    setAiLoading(true);
    try {
      const actionable = items.filter((i) => i.status !== 'insufficient_data');
      const res = await apiFetch<RestockInsights>('/api/ai/restock-insights', {
        method: 'POST',
        body: JSON.stringify({
          items: (actionable.length > 0 ? actionable : items).slice(0, 12),
        }),
      });
      setInsights(res);
    } catch (err) {
      setAiError(
        err instanceof ApiError
          ? err.message
          : 'AI purchasing briefing is currently unavailable. Use the forecast table below.',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const filtered = items.filter((item) => {
    if (filter === 'needs_reorder' && item.recommendedReorderQty <= 0) return false;
    if (filter === 'insufficient_data' && item.status !== 'insufficient_data') return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const urgentCount = items.filter(
    (i) => i.status === 'out_of_stock' || i.status === 'critical',
  ).length;
  const warningCount = items.filter((i) => i.status === 'warning').length;
  const noDataCount = items.filter((i) => i.status === 'insufficient_data').length;

  const statusTextClass = (status: RestockRecommendation['status']) => {
    switch (status) {
      case 'out_of_stock':
      case 'critical':
        return 'text-red-700 font-semibold';
      case 'warning':
        return 'text-amber-700 font-semibold';
      case 'healthy':
        return 'text-emerald-700 font-medium';
      case 'insufficient_data':
      default:
        return 'text-slate-500 font-medium';
    }
  };

  if (loading) return <TableSkeleton rows={8} />;
  if (error) return <ErrorState message={error} onRetry={loadRecommendations} />;

  return (
    <div className="space-y-5">
      <SectionBanner
        kicker="30-Day Velocity Forecast"
        title="Restock Advisor"
        subtitle="Calculate daily sales pace, days of stock remaining, and target reorder quantities across active SKUs."
        imageUrl="/src/assets/images/section_analytics_desk_1797609399032.jpg"
        actions={
          <button
            type="button"
            onClick={handleGenerateBriefing}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-md hover:bg-indigo-500 disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{aiLoading ? 'Analyzing 30d Velocity...' : 'AI Purchasing Briefing'}</span>
          </button>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-4 shadow-xs sp-card-lift">
          <p className="text-xs font-medium text-slate-500">Critical Stock Risk</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-red-700">
            {urgentCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Out of stock or &le; 5 days coverage</p>
        </div>

        <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-4 shadow-xs sp-card-lift">
          <p className="text-xs font-medium text-slate-500">Low Stock (Below Target)</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {warningCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Below {coverageDays}-day coverage target</p>
        </div>

        <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-4 shadow-xs sp-card-lift">
          <p className="text-xs font-medium text-slate-500">Not Enough Sales Data</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-700">
            {noDataCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Zero sales in the past 30 days</p>
        </div>
      </div>

      {/* Controls & Target Coverage Input */}
      <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-4 space-y-4 shadow-xs">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  filter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                All ({items.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilter('needs_reorder');
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  filter === 'needs_reorder'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Needs Reorder ({urgentCount + warningCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilter('insufficient_data');
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  filter === 'insufficient_data'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                No Sales Data ({noDataCount})
              </button>
            </div>

            <div className="relative w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter by product or SKU..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-700">
              <label htmlFor="coverage-days" className="font-medium whitespace-nowrap">
                Target Coverage:
              </label>
              <select
                id="coverage-days"
                value={coverageDays}
                onChange={(e) => setCoverageDays(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
              >
                <option value={7}>7 days</option>
                <option value={15}>15 days (Default)</option>
                <option value={30}>30 days</option>
                <option value={45}>45 days</option>
                <option value={60}>60 days</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerateBriefing}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100 disabled:opacity-50 whitespace-nowrap shrink-0 self-start xl:self-auto"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{aiLoading ? 'Analyzing 30d Velocity...' : 'AI Purchasing Briefing'}</span>
          </button>
        </div>

        {aiError && (
          <div className="p-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md">
            {aiError}
          </div>
        )}

        {insights && (
          <div className="p-4 bg-slate-50 border border-indigo-200 rounded-md space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-xs font-semibold text-indigo-800">AI Restock Summary</h3>
              <button
                type="button"
                onClick={() => setInsights(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Dismiss
              </button>
            </div>
            <p className="text-sm text-slate-800">{insights.summary}</p>
            {insights.priorities.length > 0 && (
              <div className="divide-y divide-slate-200 border-t border-slate-200 pt-2">
                {insights.priorities.map((p, idx) => (
                  <div key={idx} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono font-semibold text-slate-900">{p.sku}</span>{' '}
                      <span className="text-slate-700 font-medium">— {p.action}</span>
                    </div>
                    <span className="text-slate-500">{p.rationale}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Forecast Table */}
      {filtered.length === 0 ? (
        <NoResultsState
          title="No products in this view"
          description="Try switching the filter tab or clearing your search query."
          onReset={() => {
            setFilter('all');
            setSearch('');
          }}
        />
      ) : (
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900 text-xs font-medium text-slate-300">
                  <th className="py-3 px-4">Product & Explanation</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">30d Sold</th>
                  <th className="py-3 px-4 text-right">Avg / Day</th>
                  <th className="py-3 px-4 text-right">Days Left</th>
                  <th className="py-3 px-4 text-right">Reorder Qty</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paged.map((item) => (
                  <tr key={item.productId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-start gap-3 min-w-[260px] max-w-md">
                        <ProductThumb
                          name={item.name}
                          category={item.category}
                          imageUrl={item.imageUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onNavigate('product-edit', item.productId)}
                            className="font-medium text-slate-900 hover:text-blue-600 text-left truncate block max-w-xs"
                          >
                            {item.name}
                          </button>
                          <p className="text-xs text-slate-500 font-mono">
                            {item.sku} · Limit {item.lowStockLimit}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">{item.explanation}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {item.currentStock}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {item.sold30d}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {item.status === 'insufficient_data' ? '—' : item.avgDailySales.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {item.daysLeft === null ? '—' : `${item.daysLeft}d`}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-blue-700 whitespace-nowrap">
                      {item.recommendedReorderQty > 0 ? `+${item.recommendedReorderQty}` : '0'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`text-xs ${statusTextClass(item.status)}`}>
                        {item.statusLabel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {item.lowestVariant && (
                        <button
                          type="button"
                          onClick={() =>
                            setAdjustTarget({
                              variantId: item.lowestVariant!.id,
                              productName: item.name,
                              variantName: item.lowestVariant!.name,
                              sku: item.lowestVariant!.sku,
                              currentStock: item.lowestVariant!.stock,
                              suggestedQty:
                                item.recommendedReorderQty > 0 ? item.recommendedReorderQty : 15,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                        >
                          <PackagePlus className="w-3.5 h-3.5 text-slate-500" />
                          <span>Restock</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={filtered.length}
            onPageChange={setPage}
          />
        </div>
      )}

      {adjustTarget && (
        <StockAdjustModal
          target={adjustTarget}
          onClose={() => setAdjustTarget(null)}
          onSuccess={() => {
            setAdjustTarget(null);
            void loadRecommendations();
          }}
        />
      )}
    </div>
  );
}
