import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Circle, XCircle } from 'lucide-react';
import { apiFetch, ApiError, formatCurrency, formatDateTime } from '../api';
import { SectionBanner } from '../components/SectionBanner';
import { ErrorState, TableSkeleton } from '../components/StateViews';
import type { AppRoute, OrderDetail, OrderItem, OrderStatus, StockMovement } from '../types';
import { statusColorClass } from './OrdersPage';

interface OrderDetailPageProps {
  orderId: number;
  onNavigate: (route: AppRoute, id?: number) => void;
}

export function OrderDetailPage({ orderId, onNavigate }: OrderDetailPageProps) {
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        order: OrderDetail;
        items: OrderItem[];
        movements: StockMovement[];
      }>(`/api/orders/${orderId}`);
      setOrder(res.order);
      setItems(res.items);
      setMovements(res.movements);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load order details.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const handleStatusChange = async (nextStatus: OrderStatus) => {
    setActionError(null);
    setUpdating(true);
    try {
      if (nextStatus === 'cancelled') {
        await apiFetch(`/api/orders/${orderId}/cancel`, { method: 'POST' });
      } else {
        await apiFetch(`/api/orders/${orderId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        });
      }
      setConfirmCancel(false);
      await loadOrder();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Status update failed.');
    } finally {
      setUpdating(false);
    }
  };

  if (loading) return <TableSkeleton rows={6} />;
  if (error || !order) {
    return <ErrorState message={error || 'Order not found.'} onRetry={loadOrder} />;
  }

  const timelineSteps: Array<{
    key: string;
    label: string;
    timestamp: string | null;
    reached: boolean;
  }> = [
    { key: 'placed', label: 'Order Placed', timestamp: order.placedAt, reached: true },
    {
      key: 'packed',
      label: 'Packed',
      timestamp: order.packedAt,
      reached: Boolean(order.packedAt),
    },
    {
      key: 'shipped',
      label: 'Shipped',
      timestamp: order.shippedAt,
      reached: Boolean(order.shippedAt),
    },
    {
      key: 'delivered',
      label: 'Delivered',
      timestamp: order.deliveredAt,
      reached: Boolean(order.deliveredAt),
    },
  ];

  const canCancel = order.status === 'placed' || order.status === 'packed';

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Orders</span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          {order.status === 'placed' && (
            <button
              type="button"
              disabled={updating}
              onClick={() => handleStatusChange('packed')}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              Mark as Packed
            </button>
          )}
          {order.status === 'packed' && (
            <button
              type="button"
              disabled={updating}
              onClick={() => handleStatusChange('shipped')}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              Mark as Shipped
            </button>
          )}
          {order.status === 'shipped' && (
            <button
              type="button"
              disabled={updating}
              onClick={() => handleStatusChange('delivered')}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-md hover:bg-emerald-700 disabled:opacity-50"
            >
              Mark as Delivered
            </button>
          )}

          {canCancel && !confirmCancel && (
            <button
              type="button"
              disabled={updating}
              onClick={() => setConfirmCancel(true)}
              className="px-4 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-50"
            >
              Cancel Order
            </button>
          )}

          {canCancel && confirmCancel && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 px-3 py-1.5 rounded-md">
              <span className="text-xs font-medium text-red-800">Return items to stock?</span>
              <button
                type="button"
                disabled={updating}
                onClick={() => handleStatusChange('cancelled')}
                className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700"
              >
                Confirm Cancel
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
              >
                Keep
              </button>
            </div>
          )}
        </div>
      </div>

      {actionError && (
        <div role="alert" className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md">
          {actionError}
        </div>
      )}

      <SectionBanner
        kicker={`Order ${order.orderNumber} · ${order.status.toUpperCase()}`}
        title={`Order for ${order.customerName}`}
        subtitle="Inspect line items, fulfillment timeline, stock movement entries, and reversible cancellation controls."
        imageUrl="/src/assets/images/process_packing_station_1797609394522.jpg"
      />

      {/* Header & Summary */}
      <section className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-6 shadow-xs">
        <div>
          <p className="text-xs text-slate-500">Order Reference</p>
          <p className="mt-1 text-xl font-bold font-mono text-slate-900">{order.orderNumber}</p>
          <p className="mt-1 text-xs text-slate-500">
            Status:{' '}
            <span className={`font-semibold capitalize ${statusColorClass(order.status)}`}>
              {order.status}
            </span>
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">Customer</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">{order.customerName}</p>
          <p className="text-xs text-slate-600">
            {order.customerEmail || 'No email'}
            {order.customerPhone ? ` · ${order.customerPhone}` : ''}
          </p>
          <p className="mt-1 text-xs text-slate-500">{order.shippingAddress || 'In-store pickup'}</p>
        </div>

        <div>
          <p className="text-xs text-slate-500">Order Total</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatCurrency(order.totalCents)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Created by {order.createdByName || 'Team'} · {formatDateTime(order.placedAt)}
          </p>
        </div>
      </section>

      {/* Status Timeline */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="text-base font-semibold text-slate-900">Fulfillment Timeline</h2>
          {(order.status === 'shipped' || order.status === 'delivered') && (
            <span className="text-xs text-slate-500">
              Shipped and delivered orders cannot be cancelled.
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          {timelineSteps.map((step) => (
            <div
              key={step.key}
              className={`p-3.5 rounded-md border ${
                step.reached ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/50'
              }`}
            >
              <div className="flex items-center gap-2">
                {step.reached ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                )}
                <span
                  className={`text-xs font-semibold ${
                    step.reached ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  {step.label}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500 pl-6">
                {step.timestamp ? formatDateTime(step.timestamp) : 'Pending'}
              </p>
            </div>
          ))}
        </div>

        {order.status === 'cancelled' && (
          <div className="mt-4 p-3.5 rounded-md border border-red-200 bg-red-50 flex items-center gap-2.5 text-xs text-red-800">
            <XCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              Cancelled on <span className="font-mono">{formatDateTime(order.cancelledAt)}</span>.
              All item quantities were returned to inventory.
            </span>
          </div>
        )}

        {order.notes && (
          <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600">
            <span className="font-medium text-slate-800">Order note:</span> {order.notes}
          </div>
        )}

        {order.statusHistory && order.statusHistory.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5">
            <p className="text-xs font-medium text-slate-700">Status History Log</p>
            {order.statusHistory.map((h, idx) => (
              <div key={idx} className="text-xs text-slate-600 flex flex-wrap justify-between gap-2">
                <span>
                  <strong className="capitalize text-slate-800">{h.status}</strong> — {h.note} ({h.changedBy})
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  {formatDateTime(h.changedAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Order Line Items */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Line Items</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4 text-right">Qty</th>
                <th className="py-3 px-4 text-right">Unit Price</th>
                <th className="py-3 px-4 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900">{item.productName}</p>
                    <p className="text-xs text-slate-500">{item.variantName}</p>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600">{item.sku}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{item.quantity}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                    {formatCurrency(item.unitPriceCents)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                    {formatCurrency(item.unitPriceCents * item.quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Stock Audit Movements for Order */}
      {movements.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Inventory Audit Log</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {movements.map((m) => (
              <div
                key={m.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-mono text-slate-700">{m.sku}</span> · {m.variantName} ·{' '}
                  <span className="text-slate-500">{m.note}</span>
                </div>
                <div className="font-mono tabular-nums flex items-center gap-4">
                  <span className={m.delta > 0 ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                    {m.delta > 0 ? `+${m.delta}` : m.delta}
                  </span>
                  <span className="text-slate-500">
                    {m.previousStock} → {m.newStock}
                  </span>
                  <span className="text-slate-500">{m.userName}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
