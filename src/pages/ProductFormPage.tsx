import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowLeft, Plus, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, ApiError } from '../api';
import { ProductThumb } from '../components/ProductThumb';
import { SectionBanner } from '../components/SectionBanner';
import { ErrorState, TableSkeleton } from '../components/StateViews';
import type { AppRoute, Product } from '../types';

interface ProductFormPageProps {
  productId?: number;
  onNavigate: (route: AppRoute, id?: number) => void;
}

interface VariantDraft {
  id?: number;
  name: string;
  sku: string;
  priceDollars: string;
  stock: string;
}

const CATEGORIES = [
  'Audio & Tech',
  'Kitchen & Brew',
  'Workspace',
  'Carry & Travel',
  'Lighting',
  'Drinkware & Home',
];

export function ProductFormPage({ productId, onNavigate }: ProductFormPageProps) {
  const isEdit = typeof productId === 'number' && productId > 0;

  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [priceDollars, setPriceDollars] = useState('1499.00');
  const [lowStockLimit, setLowStockLimit] = useState('10');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [seoKeywordsInput, setSeoKeywordsInput] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [archived, setArchived] = useState(false);
  const [variants, setVariants] = useState<VariantDraft[]>([
    { name: 'Standard', sku: '', priceDollars: '', stock: '10' },
  ]);

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // AI Draft inputs & editable preview
  const [aiFeatures, setAiFeatures] = useState('');
  const [aiAudience, setAiAudience] = useState('');
  const [aiKeywords, setAiKeywords] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDraft, setAiDraft] = useState<{
    title: string;
    shortDescription: string;
    detailedDescription: string;
    tags: string;
    seoKeywords: string;
  } | null>(null);

  useEffect(() => {
    if (!isEdit || !productId) return;
    let active = true;
    setLoading(true);
    setLoadError(null);

    apiFetch<{ product: Product }>(`/api/products/${productId}`)
      .then(({ product }) => {
        if (!active) return;
        setName(product.name);
        setSku(product.sku);
        setCategory(product.category);
        setPriceDollars((product.priceCents / 100).toFixed(2));
        setLowStockLimit(String(product.lowStockLimit));
        setShortDescription(product.shortDescription || '');
        setDescription(product.description);
        setTagsInput(product.tags.join(', '));
        setSeoKeywordsInput((product.seoKeywords || []).join(', '));
        setImageUrl(product.imageUrl);
        setArchived(Boolean(product.archived));
        setVariants(
          product.variants.length > 0
            ? product.variants.map((v) => ({
                id: v.id,
                name: v.name,
                sku: v.sku,
                priceDollars:
                  v.priceCents !== null && v.priceCents !== undefined
                    ? (v.priceCents / 100).toFixed(2)
                    : '',
                stock: String(v.stock),
              }))
            : [{ name: 'Standard', sku: `${product.sku}-STD`, priceDollars: '', stock: '0' }],
        );
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : 'Could not load product.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isEdit, productId]);

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setUploadError('Only PNG, JPEG, or WebP images are supported.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Image file must be under 5 MB.');
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{ url: string }>('/api/upload', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataUrl }),
      });
      setImageUrl(res.url);
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleGenerateAiCopy = async () => {
    setAiError(null);
    setAiDraft(null);
    if (name.trim().length < 2) {
      setAiError('Enter a product name first so the AI assistant knows what to describe.');
      return;
    }

    setAiLoading(true);
    try {
      const parsedPrice = Number(priceDollars);
      const res = await apiFetch<{
        title: string;
        shortDescription: string;
        detailedDescription: string;
        tags: string[];
        seoKeywords: string[];
      }>('/api/ai/generate-description', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          category,
          sku: sku.trim(),
          priceDollars: Number.isFinite(parsedPrice) ? parsedPrice : undefined,
          features: aiFeatures.trim(),
          targetAudience: aiAudience.trim(),
          keywords: aiKeywords.trim(),
        }),
      });
      setAiDraft({
        title: res.title,
        shortDescription: res.shortDescription,
        detailedDescription: res.detailedDescription,
        tags: res.tags.join(', '),
        seoKeywords: res.seoKeywords.join(', '),
      });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'AI generator is temporarily unavailable.';
      setAiError(`${msg} You can still enter the descriptions, tags, and keywords manually below.`);
    } finally {
      setAiLoading(false);
    }
  };

  const applyAiDraft = () => {
    if (!aiDraft) return;
    setName(aiDraft.title);
    setShortDescription(aiDraft.shortDescription);
    setDescription(aiDraft.detailedDescription);
    setTagsInput(aiDraft.tags);
    setSeoKeywordsInput(aiDraft.seoKeywords);
    setAiDraft(null);
  };

  const updateVariant = (idx: number, field: keyof VariantDraft, value: string) => {
    setVariants((prev) => prev.map((v, i) => (i === idx ? { ...v, [field]: value } : v)));
  };

  const addVariantRow = () => {
    const suffix = String(variants.length + 1).padStart(2, '0');
    setVariants((prev) => [
      ...prev,
      {
        name: '',
        sku: sku.trim() ? `${sku.trim().toUpperCase()}-V${suffix}` : '',
        priceDollars: '',
        stock: '0',
      },
    ]);
  };

  const removeVariantRow = (idx: number) => {
    if (variants.length <= 1) return;
    setVariants((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedPrice = Number(priceDollars);
    const parsedLimit = Number(lowStockLimit);

    if (name.trim().length < 2) {
      setFormError('Product name must be at least 2 characters.');
      return;
    }
    if (!/^[A-Za-z0-9-]{2,32}$/.test(sku.trim())) {
      setFormError('Product SKU must be 2-32 letters, numbers, or hyphens.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setFormError('Enter a valid non-negative price.');
      return;
    }
    if (!Number.isInteger(parsedLimit) || parsedLimit < 0) {
      setFormError('Low-stock limit must be a non-negative whole number.');
      return;
    }

    const formattedVariants = [];
    for (const v of variants) {
      const vStock = Number(v.stock);
      const vPrice = v.priceDollars.trim() ? Number(v.priceDollars) : null;
      if (!v.name.trim()) {
        setFormError('Every variant requires a name.');
        return;
      }
      if (!/^[A-Za-z0-9-]{2,40}$/.test(v.sku.trim())) {
        setFormError(`Variant SKU "${v.sku}" must be 2-40 alphanumeric or hyphen characters.`);
        return;
      }
      if (!Number.isInteger(vStock) || vStock < 0) {
        setFormError(`Stock for "${v.name}" must be a non-negative whole number.`);
        return;
      }
      if (vPrice !== null && (!Number.isFinite(vPrice) || vPrice < 0)) {
        setFormError(`Price override for "${v.name}" must be non-negative.`);
        return;
      }

      formattedVariants.push({
        id: v.id,
        name: v.name.trim(),
        sku: v.sku.trim().toUpperCase(),
        priceCents: vPrice !== null ? Math.round(vPrice * 100) : null,
        stock: vStock,
      });
    }

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    const seoKeywords = seoKeywordsInput
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);

    const payload = {
      name: name.trim(),
      sku: sku.trim().toUpperCase(),
      category,
      shortDescription: shortDescription.trim(),
      description: description.trim(),
      tags,
      seoKeywords,
      priceCents: Math.round(parsedPrice * 100),
      lowStockLimit: parsedLimit,
      imageUrl,
      archived,
      variants: formattedVariants,
    };

    setSaving(true);
    try {
      if (isEdit && productId) {
        await apiFetch(`/api/products/${productId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      onNavigate('products');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save product.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <TableSkeleton rows={6} />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => onNavigate('products')} />;

  return (
    <div className="w-full space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate('products')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Products</span>
        </button>
      </div>

      <SectionBanner
        kicker={isEdit ? 'Catalog Editor' : 'New Catalog Entry'}
        title={isEdit ? 'Edit Product & Variants' : 'Add New Product'}
        subtitle="Configure INR (₹) pricing, upload verified product photos, and generate editable AI merchandising copy."
        imageUrl="/src/assets/images/section_catalog_gallery_1797609397989.jpg"
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        {formError && (
          <div role="alert" className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md">
            {formError}
          </div>
        )}

        {/* Core Details */}
        <section className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-5 space-y-4 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            {isEdit ? 'Edit Product Details' : 'Core Product Details'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Product Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Merino Desk Mat"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Base SKU
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="e.g., WRK-310"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Price (INR ₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={priceDollars}
                  onChange={(e) => setPriceDollars(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Low-Stock Limit
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={lowStockLimit}
                  onChange={(e) => setLowStockLimit(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  required
                />
              </div>
            </div>
          </div>

          {/* Image Upload */}
          <div className="pt-2">
            <label className="block text-xs font-medium text-slate-700 mb-2">Product Image</label>
            <div className="flex flex-wrap items-center gap-4">
              <ProductThumb name={name || 'Product'} category={category} imageUrl={imageUrl} size="lg" />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleImageUpload}
                      disabled={uploading}
                      className="sr-only"
                    />
                  </label>
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-red-600"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-500">PNG, JPEG, or WebP up to 5 MB (verified on server).</p>
                {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}
              </div>
            </div>
          </div>

          {isEdit && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 pt-1">
              <input
                type="checkbox"
                checked={archived}
                onChange={(e) => setArchived(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Archive product (hides from active catalog while preserving past order records)</span>
            </label>
          )}
        </section>

        {/* AI Description Generator & Copy */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">AI Product Copy & SEO</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Generate editable title, short description, detailed description, tags, and SEO keywords.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateAiCopy}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiLoading ? 'Generating Draft...' : 'Generate with AI'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Product Features
              </label>
              <input
                type="text"
                value={aiFeatures}
                onChange={(e) => setAiFeatures(e.target.value)}
                placeholder="e.g., 4mm merino wool, 90x40cm"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Target Audience
              </label>
              <input
                type="text"
                value={aiAudience}
                onChange={(e) => setAiAudience(e.target.value)}
                placeholder="e.g., Remote engineers, designers"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Optional Keywords
              </label>
              <input
                type="text"
                value={aiKeywords}
                onChange={(e) => setAiKeywords(e.target.value)}
                placeholder="e.g., desk mat, acoustic pad"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>
          </div>

          {aiError && (
            <div className="p-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md">
              {aiError}
            </div>
          )}

          {aiDraft && (
            <div className="p-4 bg-slate-50 border border-indigo-200 rounded-md space-y-3">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs font-semibold text-indigo-700">
                  AI Generated Draft (Edit below before applying)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAiDraft(null)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={applyAiDraft}
                    className="px-3 py-1 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700"
                  >
                    Apply to Product Form
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  value={aiDraft.title}
                  onChange={(e) => setAiDraft({ ...aiDraft, title: e.target.value })}
                  aria-label="Draft title"
                  className="w-full px-2.5 py-1.5 text-sm font-medium bg-white border border-slate-300 rounded"
                />
                <input
                  type="text"
                  value={aiDraft.shortDescription}
                  onChange={(e) =>
                    setAiDraft({ ...aiDraft, shortDescription: e.target.value })
                  }
                  aria-label="Draft short description"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                />
                <textarea
                  rows={3}
                  value={aiDraft.detailedDescription}
                  onChange={(e) =>
                    setAiDraft({ ...aiDraft, detailedDescription: e.target.value })
                  }
                  aria-label="Draft detailed description"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={aiDraft.tags}
                    onChange={(e) => setAiDraft({ ...aiDraft, tags: e.target.value })}
                    aria-label="Draft tags"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                  />
                  <input
                    type="text"
                    value={aiDraft.seoKeywords}
                    onChange={(e) => setAiDraft({ ...aiDraft, seoKeywords: e.target.value })}
                    aria-label="Draft SEO keywords"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Short Description
            </label>
            <input
              type="text"
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              placeholder="One-line summary shown in catalog cards..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Detailed Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Write a clear product description..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Product Tags (comma-separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="e.g., wireless, studio, aluminum"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                SEO Keywords (comma-separated)
              </label>
              <input
                type="text"
                value={seoKeywordsInput}
                onChange={(e) => setSeoKeywordsInput(e.target.value)}
                placeholder="e.g., wireless studio headphones, anc headset"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>
          </div>
        </section>

        {/* Variants */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Product Variants & Stock</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Track inventory by color, size, or edition. Changes to variant stock are logged automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={addVariantRow}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Variant</span>
            </button>
          </div>

          <div className="space-y-3">
            {variants.map((v, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pb-3 border-b border-slate-100 last:border-b-0 last:pb-0"
              >
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Variant Name</label>
                  <input
                    type="text"
                    value={v.name}
                    onChange={(e) => updateVariant(idx, 'name', e.target.value)}
                    placeholder="e.g., Matte Black"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Variant SKU</label>
                  <input
                    type="text"
                    value={v.sku}
                    onChange={(e) => updateVariant(idx, 'sku', e.target.value.toUpperCase())}
                    placeholder="SKU-VAR"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono uppercase"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Price Override
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={v.priceDollars}
                    onChange={(e) => updateVariant(idx, 'priceDollars', e.target.value)}
                    placeholder="Base (₹)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Stock</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={v.stock}
                    onChange={(e) => updateVariant(idx, 'stock', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
                    required
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeVariantRow(idx)}
                    disabled={variants.length <= 1}
                    aria-label="Remove variant"
                    className="p-2 text-slate-400 hover:text-red-600 disabled:opacity-30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Product'}
          </button>
        </div>
      </form>
    </div>
  );
}
