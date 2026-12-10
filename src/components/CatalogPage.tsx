import React, { useEffect, useState } from 'react';
import { ChevronRight, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { Category, Product } from '../types';
import { formatPkr } from '../utils/format';
import { apiFetch, readApiError, readApiJson } from '../utils/staticFallback';
import { ProductCard } from './ProductCard';
import type { AppRoute } from './Header';

export interface CatalogFilters {
  q?: string;
  category?: string;
  sub_category?: string;
  brand?: string;
  min_price?: string;
  max_price?: string;
  in_stock?: string;
  on_sale?: string;
  min_rating?: string;
  sort?: string;
  connectivity?: string;
  phone_brand?: string;
  noise_cancellation?: string;
  gaming?: string;
  min_mah?: string;
  min_watt?: string;
}

interface CatalogPageProps {
  categories: Category[];
  filters: CatalogFilters;
  comparedIds: string[];
  onUpdateFilters: (next: CatalogFilters) => void;
  onNavigate: (route: AppRoute, params?: Record<string, string>) => void;
  onQuickView: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onToggleCompare: (product: Product) => void;
}

export const CatalogPage: React.FC<CatalogPageProps> = ({
  categories,
  filters,
  comparedIds,
  onUpdateFilters,
  onNavigate,
  onQuickView,
  onAddToCart,
  onToggleCompare,
}) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(12);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    apiFetch(`/api/products?${params.toString()}`)
      .then(async (r) => {
        if (!r.ok) {
          throw new Error(await readApiError(r, 'Could not load products from server.'));
        }
        return readApiJson<{ products?: Product[]; available_brands?: string[] }>(
          r,
          'Could not parse products response.'
        );
      })
      .then((data) => {
        if (!active) return;
        setProducts(data.products || []);
        setBrands(data.available_brands || []);
        setVisibleCount(12);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load products.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, reloadTick]);

  const activeCategory = categories.find((c) => c.id === filters.category);

  const activeFilterChips: { label: string; clear: () => void }[] = [];
  if (filters.q) {
    activeFilterChips.push({
      label: `Search: "${filters.q}"`,
      clear: () => onUpdateFilters({ ...filters, q: undefined }),
    });
  }
  if (activeCategory) {
    activeFilterChips.push({
      label: activeCategory.name,
      clear: () => onUpdateFilters({ ...filters, category: undefined, sub_category: undefined }),
    });
  }
  if (filters.sub_category) {
    activeFilterChips.push({
      label: filters.sub_category,
      clear: () => onUpdateFilters({ ...filters, sub_category: undefined }),
    });
  }
  if (filters.brand) {
    activeFilterChips.push({
      label: `Brand: ${filters.brand}`,
      clear: () => onUpdateFilters({ ...filters, brand: undefined }),
    });
  }
  if (filters.in_stock === 'true') {
    activeFilterChips.push({
      label: 'In stock only',
      clear: () => onUpdateFilters({ ...filters, in_stock: undefined }),
    });
  }
  if (filters.on_sale === 'true') {
    activeFilterChips.push({
      label: 'On sale',
      clear: () => onUpdateFilters({ ...filters, on_sale: undefined }),
    });
  }
  if (filters.min_price || filters.max_price) {
    activeFilterChips.push({
      label: `PKR ${filters.min_price || 0} – ${filters.max_price || 'Max'}`,
      clear: () => onUpdateFilters({ ...filters, min_price: undefined, max_price: undefined }),
    });
  }
  if (filters.connectivity) {
    activeFilterChips.push({
      label: `Connectivity: ${filters.connectivity}`,
      clear: () => onUpdateFilters({ ...filters, connectivity: undefined }),
    });
  }
  if (filters.noise_cancellation === 'true') {
    activeFilterChips.push({
      label: 'Noise Cancellation',
      clear: () => onUpdateFilters({ ...filters, noise_cancellation: undefined }),
    });
  }
  if (filters.gaming === 'true') {
    activeFilterChips.push({
      label: 'Gaming Gear',
      clear: () => onUpdateFilters({ ...filters, gaming: undefined }),
    });
  }
  if (filters.phone_brand) {
    activeFilterChips.push({
      label: `Phone: ${filters.phone_brand}`,
      clear: () => onUpdateFilters({ ...filters, phone_brand: undefined }),
    });
  }

  const filterSidebarContent = (
    <div className="space-y-6 text-sm">
      {/* Category */}
      <div>
        <h3 className="font-display font-semibold text-slate-900 mb-2.5">Category</h3>
        <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
          <button
            type="button"
            onClick={() => onUpdateFilters({ ...filters, category: 'all', sub_category: undefined })}
            className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors ${
              !filters.category || filters.category === 'all'
                ? 'bg-blue-50 text-blue-700 font-semibold'
                : 'text-slate-600 hover:bg-zinc-100'
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <div key={cat.id}>
              <button
                type="button"
                onClick={() => onUpdateFilters({ ...filters, category: cat.id, sub_category: undefined })}
                className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                  filters.category === cat.id
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-slate-600 hover:bg-zinc-100'
                }`}
              >
                {cat.name}
              </button>
              {filters.category === cat.id && cat.sub_categories.length > 0 && (
                <div className="pl-4 mt-1 space-y-1">
                  {cat.sub_categories.map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() =>
                        onUpdateFilters({
                          ...filters,
                          sub_category: filters.sub_category === sub ? undefined : sub,
                        })
                      }
                      className={`w-full text-left px-2 py-1 rounded text-[11px] ${
                        filters.sub_category === sub
                          ? 'text-blue-700 font-semibold bg-blue-50/70'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Price Range PKR */}
      <div className="pt-4 border-t border-zinc-200">
        <h3 className="font-display font-semibold text-slate-900 mb-2.5">Price Range (PKR)</h3>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={0}
            placeholder="Min"
            value={filters.min_price || ''}
            onChange={(e) => onUpdateFilters({ ...filters, min_price: e.target.value || undefined })}
            className="w-full px-2.5 py-1.5 text-xs border border-zinc-200 rounded-md font-mono tabular-nums"
          />
          <input
            type="number"
            min={0}
            placeholder="Max"
            value={filters.max_price || ''}
            onChange={(e) => onUpdateFilters({ ...filters, max_price: e.target.value || undefined })}
            className="w-full px-2.5 py-1.5 text-xs border border-zinc-200 rounded-md font-mono tabular-nums"
          />
        </div>
        <input
          type="range"
          min={1000}
          max={135000}
          step={1000}
          value={Number(filters.max_price || 135000)}
          onChange={(e) => onUpdateFilters({ ...filters, max_price: e.target.value })}
          aria-label="Maximum price in PKR"
          className="w-full mt-3 accent-blue-600"
        />
        <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
          <span>Rs. 1,000</span>
          <span>{formatPkr(Number(filters.max_price || 135000))}</span>
        </div>
      </div>

      {/* Brand */}
      <div className="pt-4 border-t border-zinc-200">
        <h3 className="font-display font-semibold text-slate-900 mb-2.5">Brand</h3>
        <div className="space-y-1.5 max-h-44 overflow-y-auto">
          {brands.map((brand) => {
            const selected = (filters.brand || '').split(',').filter(Boolean).includes(brand);
            return (
              <label key={brand} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => {
                    const current = (filters.brand || '').split(',').filter(Boolean);
                    const next = selected ? current.filter((b) => b !== brand) : [...current, brand];
                    onUpdateFilters({ ...filters, brand: next.length ? next.join(',') : undefined });
                  }}
                  className="rounded border-zinc-300 text-blue-600 focus:ring-blue-600"
                />
                <span>{brand}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Availability, Sale & Rating */}
      <div className="pt-4 border-t border-zinc-200 space-y-2.5">
        <h3 className="font-display font-semibold text-slate-900">Quick Filters</h3>
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={filters.in_stock === 'true'}
            onChange={(e) => onUpdateFilters({ ...filters, in_stock: e.target.checked ? 'true' : undefined })}
            className="rounded border-zinc-300 text-blue-600"
          />
          <span>In stock only</span>
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={filters.on_sale === 'true'}
            onChange={(e) => onUpdateFilters({ ...filters, on_sale: e.target.checked ? 'true' : undefined })}
            className="rounded border-zinc-300 text-blue-600"
          />
          <span>Discounted / On sale</span>
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={filters.min_rating === '4.8'}
            onChange={(e) => onUpdateFilters({ ...filters, min_rating: e.target.checked ? '4.8' : undefined })}
            className="rounded border-zinc-300 text-blue-600"
          />
          <span>Top rated (4.8★ & up)</span>
        </label>
      </div>

      {/* Category-specific technical attributes */}
      <div className="pt-4 border-t border-zinc-200 space-y-3">
        <h3 className="font-display font-semibold text-slate-900">Technical Attributes</h3>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Connectivity</label>
          <select
            value={filters.connectivity || ''}
            onChange={(e) => onUpdateFilters({ ...filters, connectivity: e.target.value || undefined })}
            className="w-full px-2.5 py-1.5 text-xs border border-zinc-200 rounded-md bg-white"
          >
            <option value="">Any</option>
            <option value="wireless">Wireless / Bluetooth</option>
            <option value="2.4">2.4 GHz</option>
            <option value="wired">Wired / USB-C</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Phone Compatibility</label>
          <select
            value={filters.phone_brand || ''}
            onChange={(e) => onUpdateFilters({ ...filters, phone_brand: e.target.value || undefined })}
            className="w-full px-2.5 py-1.5 text-xs border border-zinc-200 rounded-md bg-white"
          >
            <option value="">All Models</option>
            <option value="iphone">Apple iPhone</option>
            <option value="samsung">Samsung Galaxy</option>
            <option value="xiaomi">Xiaomi / Redmi</option>
            <option value="infinix">Infinix</option>
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={filters.noise_cancellation === 'true'}
            onChange={(e) =>
              onUpdateFilters({ ...filters, noise_cancellation: e.target.checked ? 'true' : undefined })
            }
            className="rounded border-zinc-300 text-blue-600"
          />
          <span>Active Noise Cancellation (ANC)</span>
        </label>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={filters.gaming === 'true'}
            onChange={(e) => onUpdateFilters({ ...filters, gaming: e.target.checked ? 'true' : undefined })}
            className="rounded border-zinc-300 text-blue-600"
          />
          <span>Gaming / RGB Gear</span>
        </label>
      </div>
    </div>
  );

  return (
    <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 pb-24">
      {/* Breadcrumb navigation */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 mb-4">
        <button type="button" onClick={() => onNavigate('home')} className="hover:text-slate-900">
          Home
        </button>
        <ChevronRight className="w-3.5 h-3.5" />
        <button
          type="button"
          onClick={() => onUpdateFilters({ category: 'all' })}
          className="hover:text-slate-900"
        >
          Catalog
        </button>
        {activeCategory && (
          <>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-slate-900 font-medium">{activeCategory.name}</span>
          </>
        )}
        {filters.sub_category && (
          <>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-slate-900 font-medium">{filters.sub_category}</span>
          </>
        )}
      </nav>

      {/* Header & Sort Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {filters.q
              ? `Search results for "${filters.q}"`
              : activeCategory
                ? activeCategory.name
                : filters.on_sale === 'true'
                  ? 'Deals of the Week'
                  : 'All Accessories'}
          </h1>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {loading ? 'Updating catalog...' : `${products.length} products found`}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3.5 py-2 border border-zinc-200 rounded-lg text-xs font-semibold bg-white text-slate-800 min-h-[40px]"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filters</span>
          </button>

          <select
            value={filters.sort || 'relevance'}
            onChange={(e) => onUpdateFilters({ ...filters, sort: e.target.value })}
            aria-label="Sort products"
            className="px-3 py-2 border border-zinc-200 rounded-lg text-xs font-medium bg-white text-slate-800 min-h-[40px]"
          >
            <option value="relevance">Sort: Relevance</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="newest">Newest Arrivals</option>
            <option value="best_selling">Best Selling</option>
            <option value="top_rated">Top Rated</option>
          </select>
        </div>
      </div>

      {/* Active filter chips + Clear all */}
      {activeFilterChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 py-3">
          {activeFilterChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={chip.clear}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-100 hover:bg-zinc-200 text-xs font-medium text-slate-700"
            >
              <span>{chip.label}</span>
              <X className="w-3 h-3" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => onUpdateFilters({})}
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 ml-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Clear all</span>
          </button>
        </div>
      )}

      {/* Main Split: Desktop Sidebar + Product Grid */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="hidden lg:block lg:col-span-3 bg-white border border-zinc-200 rounded-xl p-5 sticky top-32">
          {filterSidebarContent}
        </aside>

        <div className="lg:col-span-9">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="bg-white border border-zinc-200 rounded-xl h-80 animate-pulse p-4">
                  <div className="w-full h-44 bg-zinc-100 rounded-lg" />
                  <div className="mt-4 h-4 w-2/3 bg-zinc-100 rounded" />
                  <div className="mt-2 h-4 w-1/3 bg-zinc-100 rounded" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div className="bg-white border border-red-200 rounded-xl p-10 text-center">
              <h2 className="font-display text-lg font-bold text-slate-900">Unable to load products</h2>
              <p className="mt-1.5 text-sm text-red-600 max-w-md mx-auto">{loadError}</p>
              <button
                type="button"
                onClick={() => setReloadTick((n) => n + 1)}
                className="mt-5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Retry
              </button>
            </div>
          ) : products.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xl p-10 text-center">
              <h2 className="font-display text-lg font-bold text-slate-900">No matching accessories found</h2>
              <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
                Try clearing some filters or search for broad terms like &ldquo;wireless mouse&rdquo;, &ldquo;earbuds&rdquo;, or &ldquo;65W GaN&rdquo;.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateFilters({})}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                >
                  Reset All Filters
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateFilters({ category: 'cat-earbuds' })}
                  className="px-4 py-2 rounded-lg border border-zinc-200 text-xs font-semibold text-slate-700"
                >
                  Browse Earbuds
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {products.slice(0, visibleCount).map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    isCompared={comparedIds.includes(product.id)}
                    onOpenProduct={(slug) => onNavigate('product', { slug })}
                    onQuickView={onQuickView}
                    onAddToCart={onAddToCart}
                    onToggleCompare={onToggleCompare}
                  />
                ))}
              </div>
              {visibleCount < products.length && (
                <div className="mt-8 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + 12)}
                    className="px-6 py-2.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-sm font-semibold text-slate-800"
                  >
                    Load more ({products.length - visibleCount} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Slide-Up Filter Panel */}
      {mobileFiltersOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/50 flex items-end">
          <div className="bg-white w-full max-h-[85vh] rounded-t-2xl p-5 flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200">
              <span className="font-display font-bold text-base text-slate-900">Filter Products</span>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="p-2 text-slate-500"
                aria-label="Close filters"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4">{filterSidebarContent}</div>
            <div className="pt-3 border-t border-zinc-200 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  onUpdateFilters({});
                  setMobileFiltersOpen(false);
                }}
                className="px-4 py-3 rounded-lg border border-zinc-200 text-xs font-semibold text-slate-700"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="flex-1 py-3 rounded-lg bg-blue-600 text-white text-sm font-semibold"
              >
                Apply ({products.length} results)
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
