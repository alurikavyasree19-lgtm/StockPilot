import { useCallback, useEffect, useState } from 'react';
import { Archive, Download, Edit2, Plus, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import { apiFetch, ApiError, downloadCsv, formatCurrency } from '../api';
import { PaginationBar } from '../components/PaginationBar';
import { ProductThumb } from '../components/ProductThumb';
import { SectionBanner } from '../components/SectionBanner';
import { ErrorState, NoResultsState, TableSkeleton } from '../components/StateViews';
import { StockAdjustModal, type StockAdjustTarget } from '../components/StockAdjustModal';
import type { AppRoute, Product } from '../types';

interface ProductsPageProps {
  onNavigate: (route: AppRoute, id?: number) => void;
}

const PAGE_SIZE = 10;

export function ProductsPage({ onNavigate }: ProductsPageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [stockLevel, setStockLevel] = useState('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState('name_asc');
  const [page, setPage] = useState(1);

  const [adjustTarget, setAdjustTarget] = useState<StockAdjustTarget | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (category !== 'all') params.set('category', category);
      if (stockLevel !== 'all') params.set('stockLevel', stockLevel);
      if (minPrice.trim()) params.set('minPrice', minPrice.trim());
      if (maxPrice.trim()) params.set('maxPrice', maxPrice.trim());
      params.set('sort', sort);

      const res = await apiFetch<{ products: Product[]; categories: string[] }>(
        `/api/products?${params.toString()}`,
      );
      setProducts(res.products);
      setCategories(res.categories);
      setPage(1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, [search, category, stockLevel, minPrice, maxPrice, sort]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProducts();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadProducts]);

  const resetFilters = () => {
    setSearch('');
    setCategory('all');
    setStockLevel('all');
    setMinPrice('');
    setMaxPrice('');
    setSort('name_asc');
  };

  const handleDeleteOrArchive = async (productId: number) => {
    setNotice(null);
    setError(null);
    try {
      const res = await apiFetch<{ archived: boolean; deleted: boolean; message: string }>(
        `/api/products/${productId}`,
        { method: 'DELETE' },
      );
      setNotice(res.message);
      setConfirmDeleteId(null);
      await loadProducts();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove product.');
      setConfirmDeleteId(null);
    }
  };

  const handleExportCsv = async () => {
    try {
      await downloadCsv('/api/reports/stock/export', 'stockpilot-stock.csv');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not export stock CSV.');
    }
  };

  const renderStockStatusText = (p: Product) => {
    if (p.archived) {
      return <span className="text-xs font-medium text-slate-500">Archived</span>;
    }
    if (p.totalStock === 0) {
      return <span className="text-xs font-medium text-red-700">Out of stock</span>;
    }
    if (p.totalStock <= p.lowStockLimit) {
      return (
        <span className="text-xs font-medium text-amber-700 font-mono tabular-nums">
          Low ({p.totalStock})
        </span>
      );
    }
    return (
      <span className="text-xs font-medium text-emerald-700 font-mono tabular-nums">
        In stock ({p.totalStock})
      </span>
    );
  };

  const pagedProducts = products.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <SectionBanner
        kicker="Catalog & Inventory"
        title="Product Catalog"
        subtitle="Manage SKUs, multi-variant stock counts, Indian Rupee (₹) pricing, and low-stock thresholds."
        imageUrl="/src/assets/images/section_catalog_gallery_1797609397989.jpg"
        actions={
          <>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-900/75 border border-slate-600 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Stock CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('product-new')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-500 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          </>
        }
      />

      {/* Toolbar */}
      <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products, SKU, variant, or tags..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter by category"
              className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            >
              <option value="all">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={stockLevel}
              onChange={(e) => setStockLevel(e.target.value)}
              aria-label="Filter by stock level"
              className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            >
              <option value="all">All active stock</option>
              <option value="in_stock">In stock</option>
              <option value="low_stock">Low stock</option>
              <option value="out_of_stock">Out of stock</option>
              <option value="archived">Archived</option>
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort products"
              className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            >
              <option value="name_asc">Name (A-Z)</option>
              <option value="name_desc">Name (Z-A)</option>
              <option value="price_asc">Price (Low-High)</option>
              <option value="price_desc">Price (High-Low)</option>
              <option value="stock_asc">Stock (Low-High)</option>
              <option value="stock_desc">Stock (High-Low)</option>
              <option value="newest">Newest first</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
            <span>Price (₹):</span>
            <input
              type="number"
              min={0}
              step="1"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="Min"
              className="w-20 px-2.5 py-1 text-xs border border-slate-300 rounded-md font-mono tabular-nums"
            />
            <span className="text-slate-400">-</span>
            <input
              type="number"
              min={0}
              step="1"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max"
              className="w-20 px-2.5 py-1 text-xs border border-slate-300 rounded-md font-mono tabular-nums"
            />
            {(search || category !== 'all' || stockLevel !== 'all' || minPrice || maxPrice) && (
              <button
                type="button"
                onClick={resetFilters}
                className="ml-2 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
              >
                Reset
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Stock CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('product-new')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 text-sm text-slate-800 bg-blue-50 border border-blue-200 rounded-md flex items-center justify-between gap-4">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-medium text-blue-700 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={loadProducts} />}

      {!error && loading && <TableSkeleton rows={8} />}

      {!error && !loading && products.length === 0 && (
        <NoResultsState
          title="No products match your filters"
          description="Try clearing your search query or adjusting the category, stock level, or price filters."
          onReset={resetFilters}
        />
      )}

      {!error && !loading && products.length > 0 && (
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900 text-xs font-medium text-slate-300">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Variants</th>
                  <th className="py-3 px-4 text-right">Price</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {pagedProducts.map((product) => {
                  const primaryVariant = product.variants[0];
                  return (
                    <tr key={product.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[220px]">
                          <ProductThumb
                            name={product.name}
                            category={product.category}
                            imageUrl={product.imageUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onNavigate('product-edit', product.id)}
                              className="font-medium text-slate-900 hover:text-blue-600 text-left truncate block max-w-xs"
                            >
                              {product.name}
                            </button>
                            <p className="text-xs text-slate-500 font-mono truncate">
                              {product.sku}
                              {product.tags.length > 0 ? ` · ${product.tags.slice(0, 3).join(', ')}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {product.category}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap font-mono tabular-nums text-xs">
                        {product.variants.length}{' '}
                        {product.variants.length === 1 ? 'variant' : 'variants'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {formatCurrency(product.priceCents)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex flex-col items-end">
                          {renderStockStatusText(product)}
                          <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                            Limit {product.lowStockLimit}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmDeleteId === product.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteOrArchive(product.id)}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            {!product.archived && primaryVariant?.id && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdjustTarget({
                                    variantId: primaryVariant.id!,
                                    productName: product.name,
                                    variantName: primaryVariant.name,
                                    sku: primaryVariant.sku,
                                    currentStock: primaryVariant.stock,
                                  })
                                }
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100"
                              >
                                Adjust
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onNavigate('product-edit', product.id)}
                              title="Edit product"
                              aria-label={`Edit ${product.name}`}
                              className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {!product.archived && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(product.id)}
                                title="Archive or delete product"
                                aria-label={`Archive or delete ${product.name}`}
                                className="p-1.5 text-slate-500 hover:text-red-600 rounded hover:bg-slate-100"
                              >
                                {product.totalStock > 0 ? (
                                  <Archive className="w-4 h-4" />
                                ) : (
                                  <Trash2 className="w-4 h-4" />
                                )}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={products.length}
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
            void loadProducts();
          }}
        />
      )}
    </div>
  );
}
