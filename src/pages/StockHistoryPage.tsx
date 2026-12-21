import { useCallback, useEffect, useState } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import { apiFetch, ApiError, downloadCsv, formatDateTime } from '../api';
import { PaginationBar } from '../components/PaginationBar';
import { SectionBanner } from '../components/SectionBanner';
import { ErrorState, NoResultsState, TableSkeleton } from '../components/StateViews';
import { StockAdjustModal, type StockAdjustTarget } from '../components/StockAdjustModal';
import type { AppRoute, Product, StockMovement } from '../types';

interface StockHistoryPageProps {
  onNavigate: (route: AppRoute, id?: number) => void;
}

const PAGE_SIZE = 15;

const REASON_LABELS: Record<string, string> = {
  order_placed: 'Order placed',
  order_cancelled: 'Order cancelled',
  restock_received: 'Restock received',
  manual_adjustment: 'Manual adjustment',
  initial_stock: 'Initial stock',
};

export function StockHistoryPage({ onNavigate }: StockHistoryPageProps) {
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('all');
  const [page, setPage] = useState(1);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState<number | ''>('');
  const [adjustTarget, setAdjustTarget] = useState<StockAdjustTarget | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (reason !== 'all') params.set('reason', reason);

      const [movRes, prodRes] = await Promise.all([
        apiFetch<{ movements: StockMovement[] }>(`/api/inventory/history?${params.toString()}`),
        apiFetch<{ products: Product[] }>('/api/products'),
      ]);
      setMovements(movRes.movements);
      setProducts(prodRes.products);
      setPage(1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load stock history.');
    } finally {
      setLoading(false);
    }
  }, [search, reason]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadData]);

  const handleOpenPicker = () => {
    setSelectedVariantId('');
    setPickerOpen(true);
  };

  const handleConfirmPicker = () => {
    if (!selectedVariantId) return;
    for (const p of products) {
      const v = p.variants.find((item) => item.id === Number(selectedVariantId));
      if (v && v.id) {
        setPickerOpen(false);
        setAdjustTarget({
          variantId: v.id,
          productName: p.name,
          variantName: v.name,
          sku: v.sku,
          currentStock: v.stock,
        });
        return;
      }
    }
  };

  const pagedMovements = movements.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <SectionBanner
        kicker="Audit Ledger"
        title="Inventory & Stock History"
        subtitle="Track every incoming restock, order reservation, cancellation return, and manual count adjustment."
        imageUrl="/src/assets/images/login_warehouse_backdrop_1797609397379.jpg"
        actions={
          <>
            <button
              type="button"
              onClick={() => downloadCsv('/api/reports/stock/export', 'stockpilot-stock.csv')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-900/75 border border-slate-600 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleOpenPicker}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-500 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Stock In / Adjust</span>
            </button>
          </>
        }
      />

      <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, product, staff, order #..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label="Filter by movement reason"
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
          >
            <option value="all">All reasons</option>
            <option value="order_placed">Order placed</option>
            <option value="order_cancelled">Order cancelled</option>
            <option value="restock_received">Restock received</option>
            <option value="manual_adjustment">Manual adjustment</option>
            <option value="initial_stock">Initial stock</option>
          </select>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={loadData} />}
      {!error && loading && <TableSkeleton rows={8} />}
      {!error && !loading && movements.length === 0 && (
        <NoResultsState
          title="No stock movements found"
          description="Every order, cancellation, restock, and manual count adjustment appears here with a full audit trail."
          onReset={() => {
            setSearch('');
            setReason('all');
          }}
        />
      )}

      {!error && !loading && movements.length > 0 && (
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900 text-xs font-medium text-slate-300">
                  <th className="py-3 px-4">When</th>
                  <th className="py-3 px-4">Product & Variant</th>
                  <th className="py-3 px-4">Reason & Note</th>
                  <th className="py-3 px-4 text-right">Delta</th>
                  <th className="py-3 px-4 text-right">Stock Level</th>
                  <th className="py-3 px-4">Logged By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {pagedMovements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {formatDateTime(m.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{m.productName}</p>
                      <p className="text-xs text-slate-500">
                        {m.variantName} · <span className="font-mono">{m.sku}</span>
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-medium text-slate-800">
                        {REASON_LABELS[m.reason] || m.reason}
                      </p>
                      <p className="text-xs text-slate-500">
                        {m.referenceOrderId && m.orderNumber ? (
                          <button
                            type="button"
                            onClick={() => onNavigate('order-detail', m.referenceOrderId!)}
                            className="text-blue-600 hover:underline font-mono"
                          >
                            {m.orderNumber}
                          </button>
                        ) : (
                          m.note || '—'
                        )}
                      </p>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        m.delta > 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {m.delta > 0 ? `+${m.delta}` : m.delta}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {m.previousStock} → <strong className="text-slate-900">{m.newStock}</strong>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {m.userName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={movements.length}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Variant Picker Modal */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Select Variant to Adjust</h3>
            <select
              value={selectedVariantId}
              onChange={(e) => setSelectedVariantId(e.target.value ? Number(e.target.value) : '')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="">Choose a product variant...</option>
              {products.map((p) =>
                p.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {p.name} — {v.name} ({v.sku}) · {v.stock} in stock
                  </option>
                )),
              )}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedVariantId}
                onClick={handleConfirmPicker}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}

      {adjustTarget && (
        <StockAdjustModal
          target={adjustTarget}
          onClose={() => setAdjustTarget(null)}
          onSuccess={() => {
            setAdjustTarget(null);
            void loadData();
          }}
        />
      )}
    </div>
  );
}
