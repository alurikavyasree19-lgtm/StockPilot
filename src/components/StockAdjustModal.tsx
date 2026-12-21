import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch, ApiError } from '../api';

export interface StockAdjustTarget {
  variantId: number;
  productName: string;
  variantName: string;
  sku: string;
  currentStock: number;
  suggestedQty?: number;
}

interface StockAdjustModalProps {
  target: StockAdjustTarget;
  onClose: () => void;
  onSuccess: () => void;
}

export function StockAdjustModal({ target, onClose, onSuccess }: StockAdjustModalProps) {
  const [mode, setMode] = useState<'add' | 'remove'>('add');
  const [quantity, setQuantity] = useState<string>(
    target.suggestedQty && target.suggestedQty > 0 ? String(target.suggestedQty) : '10',
  );
  const [reason, setReason] = useState<'restock_received' | 'manual_adjustment'>(
    target.suggestedQty ? 'restock_received' : 'manual_adjustment',
  );
  const [note, setNote] = useState<string>(
    target.suggestedQty ? 'Restock shipment received' : '',
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedQty = Number(quantity);
  const delta =
    Number.isInteger(parsedQty) && parsedQty > 0
      ? mode === 'add'
        ? parsedQty
        : -parsedQty
      : 0;
  const previewStock = target.currentStock + delta;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      setError('Enter a positive whole number quantity.');
      return;
    }
    if (previewStock < 0) {
      setError(`Cannot deduct ${parsedQty} units when only ${target.currentStock} are available.`);
      return;
    }
    if (note.trim().length < 2) {
      setError('Please enter a brief note explaining this adjustment.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/stock/adjust', {
        method: 'POST',
        body: JSON.stringify({
          variantId: target.variantId,
          delta,
          reason,
          note: note.trim(),
        }),
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update stock.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Adjust Inventory</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {target.productName} · {target.variantName} ·{' '}
              <span className="font-mono">{target.sku}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => {
                setMode('add');
                setReason('restock_received');
              }}
              className={`py-2 text-xs font-medium rounded transition-colors ${
                mode === 'add'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Add Stock (+)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('remove');
                setReason('manual_adjustment');
              }}
              className={`py-2 text-xs font-medium rounded transition-colors ${
                mode === 'remove'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Deduct Stock (-)
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Quantity
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Reason
              </label>
              <select
                value={reason}
                onChange={(e) =>
                  setReason(e.target.value as 'restock_received' | 'manual_adjustment')
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              >
                <option value="restock_received">Restock received</option>
                <option value="manual_adjustment">Manual count / damage</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Audit Note
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., PO-9012 supplier delivery or shelf recount"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              required
            />
          </div>

          <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between text-xs">
            <span className="text-slate-600">Resulting stock</span>
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {target.currentStock} →{' '}
              <span className={previewStock < 0 ? 'text-red-600' : 'text-slate-900'}>
                {previewStock} units
              </span>
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Adjustment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
