import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Minus, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch, ApiError, formatCurrency } from '../api';
import { ProductThumb } from '../components/ProductThumb';
import { SectionBanner } from '../components/SectionBanner';
import { ErrorState, TableSkeleton } from '../components/StateViews';
import type { AppRoute, Product } from '../types';

interface CreateOrderPageProps {
  onNavigate: (route: AppRoute, id?: number) => void;
}

interface CartItem {
  variantId: number;
  productName: string;
  variantName: string;
  sku: string;
  unitPriceCents: number;
  maxStock: number;
  quantity: number;
}

export function CreateOrderPage({ onNavigate }: CreateOrderPageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<{ products: Product[] }>('/api/products?sort=name_asc');
      setProducts(res.products);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Failed to load catalog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const addVariantToCart = (
    product: Product,
    variant: Product['variants'][number],
  ) => {
    if (!variant.id || variant.stock <= 0) return;
    const priceCents = variant.effectivePriceCents ?? variant.priceCents ?? product.priceCents;

    setCart((prev) => {
      const existing = prev.find((c) => c.variantId === variant.id);
      if (existing) {
        if (existing.quantity >= variant.stock) return prev;
        return prev.map((c) =>
          c.variantId === variant.id ? { ...c, quantity: c.quantity + 1 } : c,
        );
      }
      return [
        ...prev,
        {
          variantId: variant.id!,
          productName: product.name,
          variantName: variant.name,
          sku: variant.sku,
          unitPriceCents: priceCents,
          maxStock: variant.stock,
          quantity: 1,
        },
      ];
    });
  };

  const updateCartQty = (variantId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.variantId !== variantId) return c;
          const next = Math.min(c.maxStock, c.quantity + delta);
          return next <= 0 ? null : { ...c, quantity: next };
        })
        .filter((c): c is CartItem => c !== null),
    );
  };

  const removeFromCart = (variantId: number) => {
    setCart((prev) => prev.filter((c) => c.variantId !== variantId));
  };

  const totalCents = cart.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (customerName.trim().length < 2) {
      setSubmitError('Customer name is required.');
      return;
    }
    if (cart.length === 0) {
      setSubmitError('Add at least one in-stock item to create an order.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ id: number }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          shippingAddress: shippingAddress.trim(),
          notes: notes.trim(),
          items: cart.map((c) => ({ variantId: c.variantId, quantity: c.quantity })),
        }),
      });
      onNavigate('order-detail', res.id);
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Could not place order.');
      void loadCatalog();
    } finally {
      setSubmitting(false);
    }
  };

  const filteredProducts = products.filter((p) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.variants.some((v) => v.sku.toLowerCase().includes(q) || v.name.toLowerCase().includes(q))
    );
  });

  if (loading) return <TableSkeleton rows={6} />;
  if (loadError) return <ErrorState message={loadError} onRetry={loadCatalog} />;

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => onNavigate('orders')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Orders</span>
      </button>

      <SectionBanner
        kicker="Atomic Order Checkout"
        title="Create New Order"
        subtitle="Select in-stock variants and customer contact info. Totals calculate in Indian Rupees (₹) with live stock locking."
        imageUrl="/src/assets/images/process_packing_station_1797609394522.jpg"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Catalog Selector */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Select Products & Variants</h2>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search catalog by name or SKU..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {filteredProducts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No active products match &quot;{search}&quot;.
              </div>
            ) : (
              filteredProducts.map((product) => (
                <div key={product.id} className="p-4 space-y-2.5">
                  <div className="flex items-center gap-3">
                    <ProductThumb
                      name={product.name}
                      category={product.category}
                      imageUrl={product.imageUrl}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 truncate">{product.name}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{product.sku}</span> · {product.category}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-12">
                    {product.variants.map((variant) => {
                      const priceCents =
                        variant.effectivePriceCents ?? variant.priceCents ?? product.priceCents;
                      const outOfStock = variant.stock <= 0;
                      const inCart = cart.find((c) => c.variantId === variant.id);
                      const atLimit = Boolean(inCart && inCart.quantity >= variant.stock);

                      return (
                        <button
                          key={variant.id}
                          type="button"
                          disabled={outOfStock || atLimit}
                          onClick={() => addVariantToCart(product, variant)}
                          className={`text-left px-3 py-2 rounded-md border text-xs transition-colors flex items-center justify-between gap-2 ${
                            outOfStock
                              ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                              : atLimit
                                ? 'border-blue-200 bg-blue-50/50 text-slate-500 cursor-not-allowed'
                                : 'border-slate-200 hover:border-blue-400 hover:bg-blue-50/40'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-slate-800 truncate">{variant.name}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {formatCurrency(priceCents)} ·{' '}
                              {outOfStock ? (
                                <span className="text-red-600 font-medium">Out of stock</span>
                              ) : (
                                <span>{variant.stock} avail</span>
                              )}
                            </p>
                          </div>
                          {!outOfStock && (
                            <Plus className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Order Cart & Customer Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4 lg:sticky lg:top-20"
        >
          <h2 className="text-base font-semibold text-slate-900">Order Summary</h2>

          {submitError && (
            <div role="alert" className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {submitError}
            </div>
          )}

          {cart.length === 0 ? (
            <div className="p-5 bg-slate-50 border border-dashed border-slate-300 rounded-md text-center text-xs text-slate-500">
              Click any available variant on the left to add items to this order.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
              {cart.map((item) => (
                <div key={item.variantId} className="p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-900 truncate">
                      {item.productName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {item.variantName} · {formatCurrency(item.unitPriceCents)} each
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.variantId, -1)}
                      aria-label="Decrease quantity"
                      className="p-1 text-slate-600 border border-slate-200 rounded hover:bg-slate-100"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-7 text-center text-xs font-mono tabular-nums font-medium">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={item.quantity >= item.maxStock}
                      onClick={() => updateCartQty(item.variantId, 1)}
                      aria-label="Increase quantity"
                      className="p-1 text-slate-600 border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.variantId)}
                      aria-label="Remove item"
                      className="p-1 text-slate-400 hover:text-red-600 ml-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between py-2 border-y border-slate-100 text-sm">
            <span className="font-medium text-slate-600">Total</span>
            <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
              {formatCurrency(totalCents)}
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Customer Name
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Full name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Customer Email
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Customer Phone
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+1 (555) 010-2030"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shipping Address (optional)
              </label>
              <input
                type="text"
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                placeholder="Street, city, postal code"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Fulfillment Notes (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Gift wrap, fragile handling, etc."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || cart.length === 0}
            className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {submitting ? 'Placing Order...' : 'Place Order & Deduct Stock'}
          </button>
        </form>
      </div>
    </div>
  );
}
