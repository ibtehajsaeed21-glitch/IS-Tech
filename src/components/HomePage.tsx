import React, { useState } from 'react';
import {
  ArrowRight,
  Banknote,
  BatteryCharging,
  Cable,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Keyboard,
  Laptop,
  Mouse,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Speaker,
  Star,
  Truck,
  Video,
} from 'lucide-react';
import type { Category, Product, Review, StoreSettings } from '../types';
import { apiFetch } from '../utils/staticFallback';
import { ProductArtwork } from './ProductArtwork';
import { ProductCard } from './ProductCard';
import type { AppRoute } from './Header';

interface HomePageProps {
  settings: StoreSettings;
  categories: Category[];
  products: Product[];
  reviews: Review[];
  comparedIds: string[];
  onNavigate: (route: AppRoute, params?: Record<string, string>) => void;
  onQuickView: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onToggleCompare: (product: Product) => void;
}

const FEATURED_BRANDS = [
  'Logitech',
  'Anker',
  'Apple',
  'UGREEN',
  'Baseus',
  'Keychron',
  'Spigen',
  'GoPro',
  'DJI',
  'HyperX',
  'Razer',
];

function renderCategoryIcon(iconKey: string) {
  const cls = 'w-5 h-5 text-slate-700 group-hover:text-blue-600 transition-colors';
  switch (iconKey) {
    case 'mouse':
      return <Mouse className={cls} />;
    case 'keyboard':
      return <Keyboard className={cls} />;
    case 'headphones':
    case 'earbuds':
      return <Headphones className={cls} />;
    case 'powerbank':
      return <BatteryCharging className={cls} />;
    case 'charger':
      return <Cable className={cls} />;
    case 'mobile-acc':
    case 'case':
      return <Smartphone className={cls} />;
    case 'skin':
      return <Laptop className={cls} />;
    case 'tripod':
      return <Video className={cls} />;
    case 'camera':
      return <Camera className={cls} />;
    default:
      return <Speaker className={cls} />;
  }
}

export const HomePage: React.FC<HomePageProps> = ({
  settings,
  categories,
  products,
  reviews,
  comparedIds,
  onNavigate,
  onQuickView,
  onAddToCart,
  onToggleCompare,
}) => {
  const activeBanners = settings.banners.filter((b) => b.active);
  const [bannerIdx, setBannerIdx] = useState(0);
  const [activeTab, setActiveTab] = useState<'featured' | 'new' | 'best' | 'deals'>('featured');
  const [subContact, setSubContact] = useState('');
  const [subChannel, setSubChannel] = useState<'email' | 'whatsapp'>('whatsapp');
  const [subFeedback, setSubFeedback] = useState('');

  const banner = activeBanners[bannerIdx % Math.max(1, activeBanners.length)] || settings.banners[0];

  const tabProducts = products
    .filter((p) => {
      if (activeTab === 'featured') return p.is_featured;
      if (activeTab === 'new') return p.is_new_arrival;
      if (activeTab === 'best') return p.is_best_seller;
      return p.is_deal || p.compare_at_pkr > p.price_pkr;
    })
    .slice(0, 8);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubFeedback('');
    try {
      const res = await apiFetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact: subContact, channel: subChannel }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubFeedback(data.error || 'Please enter a valid contact.');
        return;
      }
      setSubFeedback(data.message);
      setSubContact('');
    } catch {
      setSubFeedback('Could not subscribe right now.');
    }
  };

  return (
    <main className="space-y-14 pb-20">
      {/* 1. Hero Banner Carousel (1 clear focal point) */}
      {banner && (
        <section className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-6">
          <div className="bg-[#0F172A] text-white rounded-2xl overflow-hidden border border-slate-800 grid grid-cols-1 lg:grid-cols-12 items-stretch min-h-[380px]">
            <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-between gap-6">
              <div>
                <p className="text-xs font-medium tracking-wider uppercase text-blue-400">
                  {banner.eyebrow} <span aria-hidden="true">·</span> {banner.accent_label}
                </p>
                <h1 className="mt-3 font-display text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight leading-[1.12] text-white max-w-2xl [text-wrap:balance]">
                  {banner.title}
                </h1>
                <p className="mt-4 text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
                  {banner.subtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('catalog', { category: banner.cta_category || 'all' })}
                    className="px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors min-h-[44px]"
                  >
                    <span>{banner.cta_label}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('track')}
                    className="px-4 py-3 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-medium transition-colors min-h-[44px]"
                  >
                    Track Order
                  </button>
                </div>

                {activeBanners.length > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setBannerIdx((i) => (i - 1 + activeBanners.length) % activeBanners.length)
                      }
                      aria-label="Previous banner"
                      className="w-9 h-9 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-300 flex items-center justify-center"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-mono tabular-nums text-slate-400 px-1">
                      {(bannerIdx % activeBanners.length) + 1}/{activeBanners.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBannerIdx((i) => (i + 1) % activeBanners.length)}
                      aria-label="Next banner"
                      className="w-9 h-9 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-300 flex items-center justify-center"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#0B1120] border-t lg:border-t-0 lg:border-l border-slate-800 relative min-h-[240px]">
              <ProductArtwork
                artworkKey={banner.artwork_key}
                imageUrl={banner.image}
                alt={banner.title}
                accentColor="#3B82F6"
                className="h-full bg-[#0B1120]"
              />
            </div>
          </div>

          {/* Trust Bar */}
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-3 bg-white border border-zinc-200 rounded-xl p-4">
            <div className="flex items-center gap-2.5 text-xs text-slate-700">
              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="font-medium">100% Genuine Products</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-slate-700">
              <Banknote className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="font-medium">Cash on Delivery</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-slate-700">
              <Truck className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="font-medium">Nationwide TCS / Leopards</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-slate-700">
              <RotateCcw className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="font-medium">7-Day Easy Returns</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-slate-700 col-span-2 sm:col-span-1">
              <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="font-medium">Secure Card Payments</span>
            </div>
          </div>
        </section>
      )}

      {/* 2. Quick Category Grid (All 12 PRD Categories) */}
      <section id="categories-section" className="max-w-[1280px] mx-auto px-4 sm:px-6">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Browse by Category
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Find computer peripherals, mobile power, and creator gear in two clicks.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('catalog', { category: 'all' })}
            className="text-sm font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 inline-flex items-center gap-1"
          >
            <span>All products</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onNavigate('catalog', { category: cat.id })}
              className="group bg-white border border-zinc-200 hover:border-blue-600 rounded-xl p-4 text-left transition-all hover:shadow-xs flex flex-col justify-between gap-3 min-h-[104px]"
            >
              <div className="w-9 h-9 rounded-lg bg-zinc-100 group-hover:bg-blue-50 flex items-center justify-center transition-colors">
                {renderCategoryIcon(cat.icon_key)}
              </div>
              <div>
                <div className="font-display text-sm font-semibold text-slate-900 group-hover:text-blue-700 leading-snug">
                  {cat.name}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {cat.sub_categories.slice(0, 2).join(' · ')}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Curated Collection Tabs (Featured, New Arrivals, Best Sellers, Deals of the Week) */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Curated Gear
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Verified stock in our Lahore warehouse · Ready for immediate dispatch.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-lg overflow-x-auto max-w-full">
            {(
              [
                { id: 'featured', label: 'Featured' },
                { id: 'new', label: 'New Arrivals' },
                { id: 'best', label: 'Best Sellers' },
                { id: 'deals', label: 'Deals of the Week' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {tabProducts.map((product) => (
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
      </section>

      {/* 4. Featured Brands Strip + Customer Reviews + Newsletter/WhatsApp Signup */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-12">
        <div className="border-y border-zinc-200 py-6">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-4 text-center">
            Authorized & Featured Brands
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
            {FEATURED_BRANDS.map((brand) => (
              <button
                key={brand}
                type="button"
                onClick={() => onNavigate('catalog', { brand })}
                className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-400 hover:text-slate-900 transition-colors"
              >
                {brand}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-xl font-bold text-slate-900">
              Verified Pakistani Shopper Reviews
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {reviews.slice(0, 4).map((rev) => (
                <div
                  key={rev.id}
                  className="bg-white border border-zinc-200 rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-1 text-amber-400 mb-1.5">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-amber-400" />
                      ))}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{rev.title}</div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{rev.comment}</p>
                  </div>
                  <div className="text-xs text-slate-500 pt-2 border-t border-zinc-100">
                    {rev.author_name} <span aria-hidden="true">·</span> Verified Buyer
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8">
            <h3 className="font-display text-xl font-bold text-slate-900">
              Restock & Weekly Deal Alerts
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Get notified on WhatsApp or email when limited-stock keyboards, AirPods, and flash deals drop in Pakistan.
            </p>
            <form onSubmit={handleSubscribe} className="mt-5 space-y-3">
              <div className="inline-flex p-1 bg-zinc-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSubChannel('whatsapp')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    subChannel === 'whatsapp' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => setSubChannel('email')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    subChannel === 'email' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Email
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type={subChannel === 'email' ? 'email' : 'tel'}
                  required
                  value={subContact}
                  onChange={(e) => setSubContact(e.target.value)}
                  placeholder={subChannel === 'whatsapp' ? '0300-1234567' : 'you@example.pk'}
                  className="flex-1 px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-blue-600 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Join
                </button>
              </div>
              {subFeedback && <p className="text-xs font-medium text-emerald-700">{subFeedback}</p>}
            </form>
          </div>
        </div>
      </section>
    </main>
  );
};
