import React, { useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Download,
  Edit3,
  EyeOff,
  FileText,
  PackageCheck,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Category,
  Order,
  OrderStatus,
  Product,
  ReturnRequest,
  Review,
  StoreSettings,
  UserProfile,
} from '../../types';
import {
  downloadCsv,
  formatDateTime,
  formatPkr,
  getStatusBadgeClasses,
  getStatusLabel,
} from '../../utils/format';
import { apiFetch, readApiError } from '../../utils/staticFallback';
import { InvoiceModal } from '../OrderConfirmationAndTracking';

interface ProductsManagerProps {
  authToken: string;
  products: Product[];
  categories: Category[];
  reviews: Review[];
  onReload: () => void;
}

export const ProductsManager: React.FC<ProductsManagerProps> = ({
  authToken,
  products,
  categories,
  reviews,
  onReload,
}) => {
  const [subTab, setSubTab] = useState<'products' | 'categories' | 'reviews'>('products');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [busyProductId, setBusyProductId] = useState('');
  const [productError, setProductError] = useState('');

  // Category form
  const [catName, setCatName] = useState('');
  const [catSubs, setCatSubs] = useState('');
  const [catWarranty, setCatWarranty] = useState('6-month warranty');

  // Review reply
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.sku.toLowerCase().includes(search.toLowerCase()) ||
      p.brand.toLowerCase().includes(search.toLowerCase())
  );

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || savingProduct) return;
    setSavingProduct(true);
    setProductError('');
    try {
      const url = isNew ? '/api/admin/products' : `/api/admin/products/${editing.id}`;
      const method = isNew ? 'POST' : 'PATCH';
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify(editing),
      });
      if (!res.ok) {
        setProductError(await readApiError(res, 'Could not save product to Google Sheets.'));
        return;
      }
      setEditing(null);
      onReload();
    } catch {
      setProductError('Network error saving product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleBulk = async (action: string, value: unknown) => {
    if (selectedIds.length === 0) return;
    setProductError('');
    try {
      const res = await apiFetch('/api/admin/products/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ ids: selectedIds, action, value }),
      });
      if (!res.ok) {
        setProductError(await readApiError(res, 'Bulk update failed.'));
        return;
      }
      setSelectedIds([]);
      onReload();
    } catch {
      setProductError('Network error during bulk action.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-zinc-100 rounded-lg text-xs font-semibold">
          {(
            [
              { id: 'products', label: `Products (${products.length})` },
              { id: 'categories', label: `Categories (${categories.length})` },
              { id: 'reviews', label: `Reviews (${reviews.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-1.5 rounded-md ${
                subTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {subTab === 'products' && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  'istech-products.csv',
                  ['SKU', 'Name', 'Brand', 'Category', 'Price PKR', 'Cost PKR', 'Stock', 'Visibility'],
                  products.map((p) => [
                    p.sku,
                    p.name,
                    p.brand,
                    p.category_name || p.category_id,
                    p.price_pkr,
                    p.cost_pkr,
                    p.stock_qty,
                    p.visibility,
                  ])
                )
              }
              className="px-3 py-2 rounded-lg border border-zinc-200 bg-white text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsNew(true);
                setEditing({
                  name: '',
                  brand: '',
                  category_id: categories[0]?.id || 'cat-mice',
                  sub_category: '',
                  sku: `IST-${Date.now().toString().slice(-4)}`,
                  price_pkr: 2500,
                  compare_at_pkr: 0,
                  cost_pkr: 1800,
                  weight_grams: 200,
                  stock_qty: 10,
                  low_stock_threshold: 5,
                  warranty_text: '6-month warranty',
                  return_text: '7-day replacement guarantee',
                  short_desc: '',
                  long_desc: '',
                  specs: [{ key: 'Connectivity', value: 'USB-C' }],
                  images: [],
                  artwork_key: 'other',
                  visibility: 'published',
                });
              }}
              className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          </div>
        )}
      </div>

      {subTab === 'products' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, product name, or brand..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-zinc-200 rounded-lg"
              />
            </div>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700">{selectedIds.length} selected:</span>
                <button type="button" onClick={() => handleBulk('visibility', 'published')} className="px-2.5 py-1 rounded border border-zinc-200 bg-white">Publish</button>
                <button type="button" onClick={() => handleBulk('visibility', 'hidden')} className="px-2.5 py-1 rounded border border-zinc-200 bg-white">Hide</button>
                <button type="button" onClick={() => handleBulk('price_percent', -5)} className="px-2.5 py-1 rounded border border-zinc-200 bg-white">-5% Price</button>
                <button type="button" onClick={() => handleBulk('price_percent', 5)} className="px-2.5 py-1 rounded border border-zinc-200 bg-white">+5% Price</button>
              </div>
            )}
          </div>

          {productError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {productError}
            </div>
          )}

          <div className="bg-white border border-zinc-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-slate-500">
                <tr>
                  <th className="p-3 w-8">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === filteredProducts.length && filteredProducts.length > 0}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? filteredProducts.map((p) => p.id) : [])
                      }
                    />
                  </th>
                  <th className="p-3 font-semibold">SKU</th>
                  <th className="p-3 font-semibold">Product</th>
                  <th className="p-3 font-semibold">Category</th>
                  <th className="p-3 font-semibold text-right">Price (PKR)</th>
                  <th className="p-3 font-semibold text-right">Stock</th>
                  <th className="p-3 font-semibold">Status</th>
                  <th className="p-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-zinc-50/80">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(p.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)
                          )
                        }
                      />
                    </td>
                    <td className="p-3 font-mono text-slate-500">{p.sku}</td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-slate-500">{p.brand}</div>
                    </td>
                    <td className="p-3 text-slate-600">{p.category_name || p.category_id}</td>
                    <td className="p-3 text-right font-mono tabular-nums font-semibold">
                      {formatPkr(p.price_pkr)}
                    </td>
                    <td className={`p-3 text-right font-mono tabular-nums font-semibold ${p.stock_qty <= p.low_stock_threshold ? 'text-amber-700' : 'text-slate-900'}`}>
                      {p.stock_qty}
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded border text-[11px] font-medium ${p.visibility === 'published' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-zinc-100 text-slate-600 border-zinc-200'}`}>
                        {p.visibility}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsNew(false);
                            setEditing(p);
                          }}
                          title="Edit"
                          className="p-1.5 rounded hover:bg-zinc-100 text-slate-600"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyProductId === p.id}
                          onClick={async () => {
                            setBusyProductId(p.id);
                            setProductError('');
                            try {
                              const res = await apiFetch(`/api/admin/products/${p.id}/duplicate`, {
                                method: 'POST',
                                headers: { Authorization: `Bearer ${authToken}` },
                              });
                              if (!res.ok) {
                                setProductError(await readApiError(res, 'Could not duplicate product.'));
                                return;
                              }
                              onReload();
                            } finally {
                              setBusyProductId('');
                            }
                          }}
                          title="Duplicate"
                          className="p-1.5 rounded hover:bg-zinc-100 text-slate-600 disabled:opacity-40"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyProductId === p.id}
                          onClick={async () => {
                            setBusyProductId(p.id);
                            setProductError('');
                            try {
                              const res = await apiFetch(`/api/admin/products/${p.id}`, {
                                method: 'DELETE',
                                headers: { Authorization: `Bearer ${authToken}` },
                              });
                              if (!res.ok) {
                                setProductError(await readApiError(res, 'Could not delete product.'));
                                return;
                              }
                              onReload();
                            } finally {
                              setBusyProductId('');
                            }
                          }}
                          title="Delete"
                          className="p-1.5 rounded hover:bg-red-50 text-red-600 disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {subTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-zinc-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-slate-500">
                <tr>
                  <th className="p-3">Order</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Sub-categories</th>
                  <th className="p-3">Visible</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {categories.map((cat) => (
                  <tr key={cat.id}>
                    <td className="p-3 font-mono">{cat.sort_order}</td>
                    <td className="p-3 font-semibold text-slate-900">{cat.name}</td>
                    <td className="p-3 text-slate-500">{cat.sub_categories.join(', ')}</td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/categories/${cat.id}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                            body: JSON.stringify({ is_visible: !cat.is_visible }),
                          });
                          onReload();
                        }}
                        className={`px-2.5 py-1 rounded border text-[11px] font-semibold ${cat.is_visible ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-zinc-100 text-slate-500 border-zinc-200'}`}
                      >
                        {cat.is_visible ? 'Visible' : 'Hidden'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/categories', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({
                  name: catName,
                  sub_categories: catSubs.split(',').map((s) => s.trim()).filter(Boolean),
                  warranty_default: catWarranty,
                }),
              });
              setCatName('');
              setCatSubs('');
              onReload();
            }}
            className="lg:col-span-4 bg-white border border-zinc-200 rounded-xl p-5 space-y-3 h-fit"
          >
            <h3 className="font-display font-bold text-sm text-slate-900">Add Category</h3>
            <input required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Category Name" className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg" />
            <input value={catSubs} onChange={(e) => setCatSubs(e.target.value)} placeholder="Sub-categories (comma separated)" className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg" />
            <input value={catWarranty} onChange={(e) => setCatWarranty(e.target.value)} placeholder="Default Warranty" className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg" />
            <button type="submit" className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold">Create Category</button>
          </form>
        </div>
      )}

      {subTab === 'reviews' && (
        <div className="space-y-3">
          {reviews.map((rev) => (
            <div key={rev.id} className="bg-white border border-zinc-200 rounded-xl p-4 flex flex-col sm:flex-row justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="font-semibold text-slate-900">
                  {rev.title} · {rev.rating}★ by {rev.author_name}
                </div>
                <p className="text-slate-600">{rev.comment}</p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    value={replyText[rev.id] ?? rev.admin_reply}
                    onChange={(e) => setReplyText({ ...replyText, [rev.id]: e.target.value })}
                    placeholder="Write official IS Tech reply..."
                    className="px-2.5 py-1.5 border border-zinc-200 rounded-md w-64"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/reviews/${rev.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                        body: JSON.stringify({ admin_reply: replyText[rev.id] ?? rev.admin_reply }),
                      });
                      onReload();
                    }}
                    className="px-3 py-1.5 rounded bg-slate-900 text-white font-semibold"
                  >
                    Reply
                  </button>
                </div>
              </div>
              <div className="flex items-start gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/reviews/${rev.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                      body: JSON.stringify({ status: rev.status === 'approved' ? 'hidden' : 'approved' }),
                    });
                    onReload();
                  }}
                  className="px-3 py-1.5 rounded border border-zinc-200 font-semibold inline-flex items-center gap-1"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>{rev.status === 'approved' ? 'Hide' : 'Approve'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product Add/Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveProduct} className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 border border-zinc-200 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-zinc-200 pb-3">
              <h3 className="font-display font-bold text-base">{isNew ? 'New Product' : `Edit: ${editing.name}`}</h3>
              <button type="button" onClick={() => setEditing(null)} className="p-1 text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Product Name *</label>
                <input required value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium mb-1">Brand *</label>
                <input required value={editing.brand || ''} onChange={(e) => setEditing({ ...editing, brand: e.target.value })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium mb-1">SKU *</label>
                <input required value={editing.sku || ''} onChange={(e) => setEditing({ ...editing, sku: e.target.value })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Category *</label>
                <select value={editing.category_id || ''} onChange={(e) => setEditing({ ...editing, category_id: e.target.value })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg bg-white">
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Sub-category</label>
                <input value={editing.sub_category || ''} onChange={(e) => setEditing({ ...editing, sub_category: e.target.value })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium mb-1">Price (PKR) *</label>
                <input type="number" required value={editing.price_pkr || 0} onChange={(e) => setEditing({ ...editing, price_pkr: Number(e.target.value) })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Compare-at / Original Price (PKR)</label>
                <input type="number" value={editing.compare_at_pkr || 0} onChange={(e) => setEditing({ ...editing, compare_at_pkr: Number(e.target.value) })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Internal Cost (PKR)</label>
                <input type="number" value={editing.cost_pkr || 0} onChange={(e) => setEditing({ ...editing, cost_pkr: Number(e.target.value) })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Stock Quantity</label>
                <input type="number" value={editing.stock_qty ?? 0} onChange={(e) => setEditing({ ...editing, stock_qty: Number(e.target.value) })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Visibility</label>
                <select value={editing.visibility || 'published'} onChange={(e) => setEditing({ ...editing, visibility: e.target.value as Product['visibility'] })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg bg-white">
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="hidden">Hidden</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Warranty Text</label>
                <input value={editing.warranty_text || ''} onChange={(e) => setEditing({ ...editing, warranty_text: e.target.value })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Short Description</label>
                <textarea rows={2} value={editing.short_desc || ''} onChange={(e) => setEditing({ ...editing, short_desc: e.target.value })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Upload Product Photo (optional, overrides studio artwork)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f || f.size > 900_000) return;
                    const reader = new FileReader();
                    reader.onload = () => setEditing({ ...editing, images: [String(reader.result || '')] });
                    reader.readAsDataURL(f);
                  }}
                />
              </div>
            </div>
            {productError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {productError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200">
              <button type="button" onClick={() => setEditing(null)} disabled={savingProduct} className="px-4 py-2 rounded-lg border border-zinc-200 text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={savingProduct} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold disabled:opacity-50">
                {savingProduct ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const InventoryManager: React.FC<{
  authToken: string;
  products: Product[];
  history: { id: string; product_id: string; variant_sku: string; delta: number; reason: string; actor_name: string; created_at: string }[];
  onReload: () => void;
}> = ({ authToken, products, history, onReload }) => {
  const [adjProdId, setAdjProdId] = useState(products[0]?.id || '');
  const [adjDelta, setAdjDelta] = useState(5);
  const [adjReason, setAdjReason] = useState('Supplier restock received');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-8 space-y-4">
        <div className="bg-white border border-zinc-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-slate-500">
              <tr>
                <th className="p-3">SKU</th>
                <th className="p-3">Product</th>
                <th className="p-3 text-right">Stock</th>
                <th className="p-3 text-right">Threshold</th>
                <th className="p-3">Alert / Backorder</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="p-3 font-mono text-slate-500">{p.sku}</td>
                  <td className="p-3 font-medium text-slate-900">{p.name}</td>
                  <td className="p-3 text-right font-mono tabular-nums font-bold">{p.stock_qty}</td>
                  <td className="p-3 text-right font-mono tabular-nums text-slate-500">{p.low_stock_threshold}</td>
                  <td className="p-3">
                    {p.stock_qty <= 0 ? (
                      <span className="text-red-600 font-semibold">Out of stock</span>
                    ) : p.stock_qty <= p.low_stock_threshold ? (
                      <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" /> Low stock
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-medium">Healthy</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="lg:col-span-4 space-y-5">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiFetch('/api/admin/inventory/adjust', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
              body: JSON.stringify({ product_id: adjProdId, delta: adjDelta, reason: adjReason }),
            });
            onReload();
          }}
          className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3 text-xs"
        >
          <h3 className="font-display font-bold text-sm text-slate-900">Manual Stock Adjustment</h3>
          <select value={adjProdId} onChange={(e) => setAdjProdId(e.target.value)} className="w-full px-3 py-2 border border-zinc-200 rounded-lg bg-white">
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.sku} — {p.name} ({p.stock_qty})
              </option>
            ))}
          </select>
          <input type="number" required value={adjDelta} onChange={(e) => setAdjDelta(Number(e.target.value))} placeholder="Delta (+10 or -2)" className="w-full px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
          <input required value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="Reason (Restock / Damaged / Audit)" className="w-full px-3 py-2 border border-zinc-200 rounded-lg" />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-slate-900 text-white font-semibold">Apply Adjustment</button>
        </form>

        <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3">
          <h3 className="font-display font-bold text-sm text-slate-900">Stock History Log</h3>
          <div className="space-y-2 max-h-64 overflow-y-auto text-[11px]">
            {history.map((h) => (
              <div key={h.id} className="pb-2 border-b border-zinc-100">
                <div className="flex justify-between font-mono">
                  <span className="font-semibold">{h.variant_sku}</span>
                  <span className={h.delta > 0 ? 'text-emerald-700 font-bold' : 'text-red-600 font-bold'}>
                    {h.delta > 0 ? `+${h.delta}` : h.delta}
                  </span>
                </div>
                <div className="text-slate-600">{h.reason} · {h.actor_name}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const OrdersManager: React.FC<{
  authToken: string;
  orders: Order[];
  settings: StoreSettings;
  onReload: () => void;
}> = ({ authToken, orders, settings, onReload }) => {
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  const [courier, setCourier] = useState('TCS');
  const [tracking, setTracking] = useState('');
  const [failReason, setFailReason] = useState('');
  const [notes, setNotes] = useState('');
  const [refundAmt, setRefundAmt] = useState(0);

  const filtered = orders.filter((o) => {
    if (statusFilter !== 'all' && o.status !== statusFilter) return false;
    if (q) {
      const lq = q.toLowerCase();
      return (
        o.order_number.toLowerCase().includes(lq) ||
        o.customer_name.toLowerCase().includes(lq) ||
        o.customer_phone.includes(lq)
      );
    }
    return true;
  });

  const updateOrder = async (orderId: string, body: Record<string, unknown>) => {
    const res = await apiFetch(`/api/admin/orders/${orderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const data = await res.json();
      setSelectedOrder(data.order);
      onReload();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search order #, name, phone..."
            className="px-3 py-2 text-xs bg-white border border-zinc-200 rounded-lg w-60"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-zinc-200 rounded-lg"
          >
            <option value="all">All Statuses</option>
            <option value="placed">Placed</option>
            <option value="confirmed">Confirmed</option>
            <option value="packed">Packed</option>
            <option value="shipped">Shipped</option>
            <option value="out_for_delivery">Out for Delivery</option>
            <option value="delivered">Delivered</option>
            <option value="failed_delivery">Failed Delivery</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() =>
            downloadCsv(
              'istech-orders.csv',
              ['Order #', 'Date', 'Customer', 'Phone', 'City', 'Method', 'Payment Status', 'Status', 'Total PKR', 'Courier', 'Tracking'],
              filtered.map((o) => [
                o.order_number,
                o.created_at,
                o.customer_name,
                o.customer_phone,
                o.address.city,
                o.payment_method,
                o.payment_status,
                o.status,
                o.total_pkr,
                o.courier_name,
                o.tracking_number,
              ])
            )
          }
          className="px-3.5 py-2 rounded-lg border border-zinc-200 bg-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Orders CSV</span>
        </button>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-zinc-50 border-b border-zinc-200 text-slate-500">
            <tr>
              <th className="p-3">Order #</th>
              <th className="p-3">Customer &amp; City</th>
              <th className="p-3">Payment</th>
              <th className="p-3">Status</th>
              <th className="p-3">Courier</th>
              <th className="p-3 text-right">Total (PKR)</th>
              <th className="p-3 text-right">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {filtered.map((o) => (
              <tr key={o.id} className="hover:bg-zinc-50">
                <td className="p-3 font-mono font-semibold text-slate-900">
                  {o.order_number}
                  {o.is_risky && (
                    <span className="ml-1.5 text-red-600 inline-flex items-center" title="Flagged Risky">
                      <ShieldAlert className="w-3.5 h-3.5" />
                    </span>
                  )}
                </td>
                <td className="p-3">
                  <div className="font-medium text-slate-900">{o.customer_name}</div>
                  <div className="text-slate-500 font-mono">{o.customer_phone} · {o.address.city}</div>
                </td>
                <td className="p-3">
                  <span className="uppercase font-semibold">{o.payment_method}</span>
                  <div className="text-slate-500">{o.payment_status}</div>
                </td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded border text-[11px] font-medium ${getStatusBadgeClasses(o.status)}`}>
                    {getStatusLabel(o.status)}
                  </span>
                </td>
                <td className="p-3 text-slate-600">
                  {o.courier_name ? `${o.courier_name} · ${o.tracking_number}` : 'Unassigned'}
                </td>
                <td className="p-3 text-right font-mono tabular-nums font-bold">{formatPkr(o.total_pkr)}</td>
                <td className="p-3 text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrder(o);
                      setCourier(o.courier_name || settings.couriers[0] || 'TCS');
                      setTracking(o.tracking_number || '');
                      setNotes(o.internal_notes || '');
                      setRefundAmt(o.total_pkr);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                  >
                    Open
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Order Fulfillment Drawer/Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-end" role="dialog" aria-modal="true">
          <div className="bg-white w-full max-w-xl h-full overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex justify-between items-start border-b border-zinc-200 pb-4">
              <div>
                <div className="font-mono text-lg font-bold text-slate-950">{selectedOrder.order_number}</div>
                <div className="text-xs text-slate-500">{formatDateTime(selectedOrder.created_at)}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInvoiceOrder(selectedOrder)}
                  className="px-3 py-1.5 rounded border border-zinc-200 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Print Slip / Invoice</span>
                </button>
                <button type="button" onClick={() => setSelectedOrder(null)} className="p-1.5 text-slate-500"><X className="w-5 h-5" /></button>
              </div>
            </div>

            <div className="p-4 bg-zinc-50 rounded-xl border border-zinc-200 text-xs space-y-1">
              <div className="font-bold text-slate-900">{selectedOrder.customer_name} · {selectedOrder.customer_phone}</div>
              <div>{selectedOrder.address.house_no}, {selectedOrder.address.street}, {selectedOrder.address.area}, {selectedOrder.address.city}</div>
              {selectedOrder.order_notes && <div className="text-blue-700">Note: {selectedOrder.order_notes}</div>}
            </div>

            {/* Fulfillment Actions */}
            <div className="space-y-3 text-xs">
              <div className="font-bold text-slate-900">Fulfillment &amp; Courier Dispatch</div>
              <div className="grid grid-cols-2 gap-2">
                <select value={courier} onChange={(e) => setCourier(e.target.value)} className="px-3 py-2 border border-zinc-200 rounded-lg bg-white">
                  {settings.couriers.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Tracking #" className="px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { st: 'confirmed', label: 'Confirm' },
                    { st: 'packed', label: 'Mark Packed' },
                    { st: 'shipped', label: 'Ship with Tracking' },
                    { st: 'out_for_delivery', label: 'Out for Delivery' },
                    { st: 'delivered', label: 'Mark Delivered' },
                    { st: 'cancelled', label: 'Cancel Order' },
                  ] as { st: OrderStatus; label: string }[]
                ).map((btn) => (
                  <button
                    key={btn.st}
                    type="button"
                    onClick={() =>
                      updateOrder(selectedOrder.id, {
                        status: btn.st,
                        courier_name: courier,
                        tracking_number: tracking,
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg border font-semibold ${
                      selectedOrder.status === btn.st
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-zinc-200 hover:bg-zinc-50'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>

              <div className="flex gap-2 pt-2">
                <input value={failReason} onChange={(e) => setFailReason(e.target.value)} placeholder="Failed delivery reason (e.g. Customer unreachable)" className="flex-1 px-3 py-2 border border-zinc-200 rounded-lg" />
                <button
                  type="button"
                  onClick={() => updateOrder(selectedOrder.id, { status: 'failed_delivery', failure_reason: failReason })}
                  className="px-3 py-2 rounded-lg border border-red-200 text-red-700 font-semibold"
                >
                  Mark Failed
                </button>
              </div>
            </div>

            {/* COD Reconciliation & Refunds */}
            <div className="p-4 border border-zinc-200 rounded-xl space-y-3 text-xs">
              <div className="font-bold text-slate-900">Payment &amp; Reconciliation</div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Method: <strong>{selectedOrder.payment_method.toUpperCase()}</strong> · Status:{' '}
                  <strong className="uppercase">{selectedOrder.payment_status}</strong>
                </span>
                {selectedOrder.payment_method === 'cod' && !selectedOrder.cod_collected && (
                  <button
                    type="button"
                    onClick={() => updateOrder(selectedOrder.id, { cod_collected: true })}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-1"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    <span>Mark COD Collected</span>
                  </button>
                )}
              </div>

              <div className="flex gap-2 pt-2 border-t border-zinc-100">
                <input type="number" value={refundAmt} onChange={(e) => setRefundAmt(Number(e.target.value))} className="w-32 px-2.5 py-1.5 border border-zinc-200 rounded font-mono" />
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiFetch(`/api/admin/orders/${selectedOrder.id}/refund`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                      body: JSON.stringify({ amount_pkr: refundAmt, reason: 'Admin refund' }),
                    });
                    if (res.ok) {
                      const d = await res.json();
                      setSelectedOrder(d.order);
                      onReload();
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 font-semibold"
                >
                  Issue Refund (PKR)
                </button>
              </div>
            </div>

            {/* Internal Notes & Risky Flag */}
            <div className="space-y-2 text-xs">
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Internal staff notes..." className="w-full px-3 py-2 border border-zinc-200 rounded-lg" />
              <div className="flex justify-between">
                <button
                  type="button"
                  onClick={() => updateOrder(selectedOrder.id, { is_risky: !selectedOrder.is_risky })}
                  className={`px-3 py-1.5 rounded border font-semibold ${selectedOrder.is_risky ? 'bg-red-50 text-red-700 border-red-200' : 'border-zinc-200 text-slate-600'}`}
                >
                  {selectedOrder.is_risky ? 'Unflag Risky Order' : 'Flag as Risky COD'}
                </button>
                <button
                  type="button"
                  onClick={() => updateOrder(selectedOrder.id, { internal_notes: notes })}
                  className="px-4 py-1.5 rounded bg-slate-900 text-white font-semibold"
                >
                  Save Note
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {invoiceOrder && <InvoiceModal order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />}
    </div>
  );
};

export const ReturnsAndCustomersManager: React.FC<{
  authToken: string;
  returns: ReturnRequest[];
  customers: (UserProfile & { order_count: number; total_spend_pkr: number })[];
  onReload: () => void;
}> = ({ authToken, returns, customers, onReload }) => {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h3 className="font-display font-bold text-base text-slate-900">Return &amp; Replacement Requests</h3>
        {returns.length === 0 ? (
          <div className="bg-white border border-zinc-200 rounded-xl p-6 text-xs text-slate-500">
            No return requests submitted yet.
          </div>
        ) : (
          returns.map((r) => (
            <div key={r.id} className="bg-white border border-zinc-200 rounded-xl p-4 flex flex-wrap justify-between gap-4 text-xs">
              <div>
                <div className="font-mono font-bold text-slate-900">{r.order_number} · {r.id}</div>
                <div className="text-slate-600 mt-0.5">Reason: {r.reason} · Outcome: <strong>{r.outcome_requested}</strong></div>
                <div className="text-slate-500 mt-0.5">Customer: {r.customer_phone} · Status: <strong>{r.status}</strong></div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/returns/${r.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                      body: JSON.stringify({ status: 'approved', restocked: true }),
                    });
                    onReload();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                >
                  Approve &amp; Restock
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/returns/${r.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                      body: JSON.stringify({ status: 'rejected', restocked: false }),
                    });
                    onReload();
                  }}
                  className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 font-semibold"
                >
                  Reject
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <h3 className="font-display font-bold text-base text-slate-900">Customer Directory ({customers.length})</h3>
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                'istech-customers.csv',
                ['Name', 'Email', 'Phone', 'Orders', 'Total Spend PKR', 'COD Flagged', 'Blocked'],
                customers.map((c) => [c.name, c.email, c.phone, c.order_count, c.total_spend_pkr, c.is_cod_flagged ? 'Yes' : 'No', c.is_blocked ? 'Yes' : 'No'])
              )
            }
            className="px-3 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Customers CSV</span>
          </button>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-slate-500">
              <tr>
                <th className="p-3">Customer</th>
                <th className="p-3">Contact</th>
                <th className="p-3 text-right">Orders</th>
                <th className="p-3 text-right">Total Spend</th>
                <th className="p-3 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {customers.map((c) => (
                <tr key={c.id}>
                  <td className="p-3 font-semibold text-slate-900">{c.name}</td>
                  <td className="p-3 font-mono text-slate-600">{c.phone || c.email}</td>
                  <td className="p-3 text-right font-mono tabular-nums">{c.order_count}</td>
                  <td className="p-3 text-right font-mono tabular-nums font-semibold">{formatPkr(c.total_spend_pkr)}</td>
                  <td className="p-3 text-right space-x-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/customers/${c.id}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                          body: JSON.stringify({ is_cod_flagged: !c.is_cod_flagged }),
                        });
                        onReload();
                      }}
                      className={`px-2.5 py-1 rounded border font-semibold ${c.is_cod_flagged ? 'bg-amber-50 text-amber-800 border-amber-200' : 'border-zinc-200 text-slate-600'}`}
                    >
                      {c.is_cod_flagged ? 'COD Restricted' : 'Flag COD'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/customers/${c.id}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                          body: JSON.stringify({ is_blocked: !c.is_blocked }),
                        });
                        onReload();
                      }}
                      className={`px-2.5 py-1 rounded border font-semibold ${c.is_blocked ? 'bg-red-50 text-red-700 border-red-200' : 'border-zinc-200 text-slate-600'}`}
                    >
                      {c.is_blocked ? 'Blocked' : 'Block'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
