import { useCallback, useEffect, useState } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import { apiFetch, ApiError, downloadCsv, formatCurrency, formatDateTime } from '../api';
import { PaginationBar } from '../components/PaginationBar';
import { SectionBanner } from '../components/SectionBanner';
import { EmptyOrdersState, ErrorState, TableSkeleton } from '../components/StateViews';
import type { AppRoute, OrderStatus, OrderSummary } from '../types';

interface OrdersPageProps {
  onNavigate: (route: AppRoute, id?: number) => void;
}

const PAGE_SIZE = 12;

const STATUS_TABS: Array<{ value: 'all' | OrderStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'placed', label: 'Placed' },
  { value: 'packed', label: 'Packed' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function statusColorClass(status: OrderStatus): string {
  switch (status) {
    case 'delivered':
      return 'text-emerald-700';
    case 'shipped':
      return 'text-blue-700';
    case 'packed':
      return 'text-amber-700';
    case 'cancelled':
      return 'text-red-700';
    case 'placed':
    default:
      return 'text-slate-800';
  }
}

export function OrdersPage({ onNavigate }: OrdersPageProps) {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiFetch<{ orders: OrderSummary[] }>(`/api/orders?${params.toString()}`);
      setOrders(res.orders);
      setPage(1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load orders.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadOrders();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadOrders]);

  const pagedOrders = orders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <SectionBanner
        kicker="Fulfillment Queue"
        title="Orders & Dispatch"
        subtitle="Create atomic stock-locked orders, track status timelines, and process reversible cancellations."
        imageUrl="/src/assets/images/process_packing_station_1797609394522.jpg"
        actions={
          <>
            <button
              type="button"
              onClick={() => downloadCsv('/api/reports/orders/export', 'stockpilot-orders.csv')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-900/75 border border-slate-600 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Orders CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('order-new')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-500 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Order</span>
            </button>
          </>
        }
      />

      <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => downloadCsv('/api/reports/orders/export', 'stockpilot-orders.csv')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Orders CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('order-new')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Order</span>
            </button>
          </div>
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order number, customer name, email, or phone..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
          />
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={loadOrders} />}
      {!error && loading && <TableSkeleton rows={8} />}
      {!error && !loading && orders.length === 0 && (
        <EmptyOrdersState onCreateOrder={() => onNavigate('order-new')} />
      )}

      {!error && !loading && orders.length > 0 && (
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900 text-xs font-medium text-slate-300">
                  <th className="py-3 px-4">Order</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Placed</th>
                  <th className="py-3 px-4 text-right">Items</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {pagedOrders.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => onNavigate('order-detail', order.id)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-medium text-blue-700 whitespace-nowrap">
                      {order.orderNumber}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{order.customerName}</p>
                      <p className="text-xs text-slate-500">
                        {order.customerEmail || 'Walk-in / Manual'}
                        {order.customerPhone ? ` · ${order.customerPhone}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {formatDateTime(order.placedAt)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {order.itemCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatCurrency(order.totalCents)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold capitalize ${statusColorClass(order.status)}`}
                      >
                        {order.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={orders.length}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
