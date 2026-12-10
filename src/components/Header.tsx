import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  ShoppingBag,
  X,
  ArrowRight,
  Tag,
  Layers,
} from 'lucide-react';
import type { Category } from '../types';
import { formatPkr } from '../utils/format';
import { apiFetch } from '../utils/staticFallback';
import { ProductArtwork } from './ProductArtwork';

export type AppRoute =
  | 'home'
  | 'catalog'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'order-confirmation'
  | 'track'
  | 'account'
  | 'policy'
  | 'admin';

interface SuggestResponse {
  products: {
    id: string;
    slug: string;
    name: string;
    brand: string;
    price_pkr: number;
    artwork_key: string;
    images: string[];
  }[];
  categories: Category[];
  brands: string[];
}

interface HeaderProps {
  currentRoute: AppRoute;
  promoText: string;
  cartCount: number;
  searchQuery: string;
  onNavigate: (route: AppRoute, params?: Record<string, string>) => void;
  onOpenCart: () => void;
  onSearchSubmit: (q: string) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
}

export const Header: React.FC<HeaderProps> = ({
  currentRoute,
  promoText,
  cartCount,
  searchQuery,
  onNavigate,
  onOpenCart,
  onSearchSubmit,
  searchInputRef,
}) => {
  const [showPromo, setShowPromo] = useState(true);
  const [localQ, setLocalQ] = useState(searchQuery);
  const [suggestions, setSuggestions] = useState<SuggestResponse | null>(null);
  const [openDropdown, setOpenDropdown] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocalQ(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const q = localQ.trim();
    if (q.length < 2) {
      setSuggestions(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/search/suggest?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = (await res.json()) as SuggestResponse;
          setSuggestions(data);
        }
      } catch {
        // ignore network noise during typing
      }
    }, 160);
    return () => clearTimeout(timer);
  }, [localQ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOpenDropdown(false);
    onSearchSubmit(localQ.trim());
  };

  return (
    <div className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-zinc-200 no-print">
      {showPromo && promoText && (
        <div className="hidden sm:flex items-center justify-center relative bg-[#0F172A] text-white text-xs py-1.5 px-8">
          <span className="truncate">{promoText}</span>
          <button
            type="button"
            onClick={() => setShowPromo(false)}
            aria-label="Dismiss announcement"
            className="absolute right-3 p-1 text-zinc-400 hover:text-white transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Bar Contract: Zone 1 Wordmark · Zone 2 Nav Links · Zone 3 Primary Cart CTA */}
      <header className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-2 font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
        >
          <img
            src="/favicon.svg"
            alt=""
            aria-hidden="true"
            className="w-7 h-7 rounded-md shrink-0"
          />
          <span>IS Tech</span>
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600" aria-label="Primary">
          <button
            type="button"
            onClick={() => onNavigate('catalog', { category: 'all' })}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 ${
              currentRoute === 'catalog' ? 'text-blue-700 font-semibold' : ''
            }`}
          >
            Catalog
          </button>
          <button
            type="button"
            onClick={() => onNavigate('home', { section: 'categories' })}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-950"
          >
            Categories
          </button>
          <button
            type="button"
            onClick={() => onNavigate('catalog', { on_sale: 'true' })}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-950"
          >
            Deals
          </button>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 ${
              currentRoute === 'track' ? 'text-blue-700 font-semibold' : ''
            }`}
          >
            Track Order
          </button>
          <button
            type="button"
            onClick={() => onNavigate('account')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 ${
              currentRoute === 'account' ? 'text-blue-700 font-semibold' : ''
            }`}
          >
            Account
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Cart</span>
            <span className="font-mono tabular-nums">({cartCount})</span>
          </button>
        </div>
      </header>

      {/* Prominent Search Strip across all storefront pages (PRD §4.3) */}
      {currentRoute !== 'admin' && (
        <div className="border-t border-zinc-100 bg-zinc-50/70">
          <div ref={containerRef} className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2 relative">
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={localQ}
                  onFocus={() => setOpenDropdown(true)}
                  onChange={(e) => {
                    setLocalQ(e.target.value);
                    setOpenDropdown(true);
                  }}
                  placeholder="Search mice, keyboards, AirPods, power banks, iPhone cases, GoPro..."
                  aria-label="Search IS Tech products"
                  className="w-full pl-10 pr-4 py-2 text-sm bg-white border border-zinc-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
              >
                Search
              </button>
            </form>

            {openDropdown && localQ.trim().length >= 2 && suggestions && (
              <div className="absolute left-4 right-4 sm:left-6 sm:right-6 top-full mt-1 bg-white border border-zinc-200 rounded-xl shadow-lg z-50 overflow-hidden">
                {suggestions.products.length === 0 &&
                suggestions.categories.length === 0 &&
                suggestions.brands.length === 0 ? (
                  <div className="p-4 text-sm text-slate-500">
                    No instant matches for &ldquo;{localQ}&rdquo;. Press Search to browse related gear.
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100">
                    {(suggestions.categories.length > 0 || suggestions.brands.length > 0) && (
                      <div className="px-4 py-2.5 bg-zinc-50 flex flex-wrap items-center gap-3 text-xs">
                        {suggestions.categories.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setOpenDropdown(false);
                              onNavigate('catalog', { category: cat.id });
                            }}
                            className="inline-flex items-center gap-1.5 text-slate-700 hover:text-blue-700 font-medium"
                          >
                            <Layers className="w-3.5 h-3.5 text-slate-400" />
                            <span>{cat.name}</span>
                          </button>
                        ))}
                        {suggestions.brands.map((brand) => (
                          <button
                            key={brand}
                            type="button"
                            onClick={() => {
                              setOpenDropdown(false);
                              onNavigate('catalog', { brand });
                            }}
                            className="inline-flex items-center gap-1 text-slate-700 hover:text-blue-700 font-medium"
                          >
                            <Tag className="w-3.5 h-3.5 text-slate-400" />
                            <span>Brand: {brand}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="divide-y divide-zinc-100 max-h-80 overflow-y-auto">
                      {suggestions.products.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setOpenDropdown(false);
                            onNavigate('product', { slug: item.slug });
                          }}
                          className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-zinc-50 text-left transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-md overflow-hidden border border-zinc-200 shrink-0">
                              <ProductArtwork
                                artworkKey={item.artwork_key}
                                imageUrl={item.images[0]}
                                alt={item.name}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-slate-900 truncate">{item.name}</div>
                              <div className="text-xs text-slate-500">{item.brand}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                              {formatPkr(item.price_pkr)}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
