import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  GitCompareArrows,
  Heart,
  MapPin,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  ZoomIn,
} from 'lucide-react';
import type { DeliveryZone, Product, ProductVariant, Review } from '../types';
import { formatPkr, formatShortDate } from '../utils/format';
import { apiFetch, readApiError, readApiJson } from '../utils/staticFallback';
import { ProductArtwork } from './ProductArtwork';
import { ProductCard } from './ProductCard';
import type { AppRoute } from './Header';

interface ProductDetailPageProps {
  slug: string;
  deliveryZones: DeliveryZone[];
  wishlistIds: string[];
  comparedIds: string[];
  recentlyViewed: Product[];
  authToken: string | null;
  onTrackView: (product: Product) => void;
  onNavigate: (route: AppRoute, params?: Record<string, string>) => void;
  onAddToCart: (product: Product, variant?: ProductVariant, qty?: number) => void;
  onBuyNow: (product: Product, variant?: ProductVariant, qty?: number) => void;
  onToggleWishlist: (productId: string) => void;
  onToggleCompare: (product: Product) => void;
  onQuickView: (product: Product) => void;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  slug,
  deliveryZones,
  wishlistIds,
  comparedIds,
  recentlyViewed,
  authToken,
  onTrackView,
  onNavigate,
  onAddToCart,
  onBuyNow,
  onToggleWishlist,
  onToggleCompare,
  onQuickView,
}) => {
  const [product, setProduct] = useState<Product | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [related, setRelated] = useState<Product[]>([]);
  const [fbt, setFbt] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [qty, setQty] = useState(1);
  const [activeAngle, setActiveAngle] = useState<'studio' | 'detail' | 'angle'>('studio');
  const [zoomed, setZoomed] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  // City delivery estimator
  const allCities = deliveryZones.flatMap((z) => z.cities);
  const [estimateCity, setEstimateCity] = useState(allCities[0] || 'Lahore');
  const [estimateData, setEstimateData] = useState<{
    standardFeePkr: number;
    expressFeePkr: number;
    zone?: DeliveryZone;
    freeShippingApplied?: boolean;
  } | null>(null);

  // Review form
  const [revName, setRevName] = useState('');
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revComment, setRevComment] = useState('');
  const [revPhoto, setRevPhoto] = useState('');
  const [revMsg, setRevMsg] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    apiFetch(`/api/products/${encodeURIComponent(slug)}`)
      .then(async (r) => {
        if (r.status === 404) return null;
        if (!r.ok) {
          throw new Error(await readApiError(r, 'Could not load product details.'));
        }
        return readApiJson<{
          product?: Product;
          reviews?: Review[];
          related?: Product[];
          frequently_bought_together?: Product[];
        }>(r, 'Could not parse product response.');
      })
      .then((data) => {
        if (!active || !data?.product) return;
        setProduct(data.product);
        setReviews(data.reviews || []);
        setRelated(data.related || []);
        setFbt(data.frequently_bought_together || []);
        setSelectedVariantId(data.product.variants?.[0]?.id || '');
        setQty(1);
        onTrackView(data.product);
      })
      .catch((err) => {
        if (active) setLoadError(err instanceof Error ? err.message : 'Failed to load product.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!product || !estimateCity) return;
    apiFetch('/api/delivery/estimate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        city: estimateCity,
        subtotal_after_discount: product.price_pkr * qty,
        items: [{ free_shipping: product.free_shipping, weight_grams: product.weight_grams, quantity: qty }],
      }),
    })
      .then((r) => r.json())
      .then((d) => setEstimateData(d))
      .catch(() => {});
  }, [product, estimateCity, qty]);

  if (loading) {
    return (
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
          <div className="lg:col-span-6 aspect-[4/3] bg-zinc-200 rounded-2xl" />
          <div className="lg:col-span-6 space-y-4">
            <div className="h-6 w-1/3 bg-zinc-200 rounded" />
            <div className="h-10 w-3/4 bg-zinc-200 rounded" />
            <div className="h-8 w-1/4 bg-zinc-200 rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          {loadError ? 'Unable to load product' : 'Product not found'}
        </h1>
        {loadError && <p className="mt-2 text-sm text-red-600">{loadError}</p>}
        <button
          type="button"
          onClick={() => onNavigate('catalog', { category: 'all' })}
          className="mt-4 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold"
        >
          Back to Catalog
        </button>
      </div>
    );
  }

  const activeVariant = product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  const activePrice = activeVariant ? activeVariant.price_pkr : product.price_pkr;
  const activeCompare = activeVariant?.compare_at_pkr || product.compare_at_pkr;
  const activeStock = activeVariant ? activeVariant.stock_qty : product.stock_qty;
  const activeSku = activeVariant ? activeVariant.sku : product.sku;
  const outOfStock = activeStock <= 0 && !product.allow_backorder;
  const isWishlisted = wishlistIds.includes(product.id);
  const isCompared = comparedIds.includes(product.id);

  // JSON-LD Structured Data for SEO Rich Results (PRD §4.4)
  const structuredData = {
    '@context': 'https://schema.org/',
    '@type': 'Product',
    name: product.name,
    sku: activeSku,
    brand: { '@type': 'Brand', name: product.brand },
    description: product.short_desc,
    offers: {
      '@type': 'Offer',
      priceCurrency: 'PKR',
      price: activePrice,
      availability: outOfStock ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: product.rating_avg,
      reviewCount: Math.max(1, product.review_count),
    },
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 900_000) {
      setRevMsg('Photo must be under 900 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setRevPhoto(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRevMsg('');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await apiFetch(`/api/products/${product.id}/reviews`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        author_name: revName,
        rating: revRating,
        title: revTitle,
        comment: revComment,
        photo_url: revPhoto,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setRevMsg(data.error || 'Unable to post review.');
      return;
    }
    setReviews((prev) => [data.review, ...prev]);
    setRevName('');
    setRevTitle('');
    setRevComment('');
    setRevPhoto('');
    setRevMsg('Thank you! Your review has been published.');
  };

  return (
    <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 pb-28">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />

      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 mb-6 flex-wrap">
        <button type="button" onClick={() => onNavigate('home')} className="hover:text-slate-900">
          Home
        </button>
        <ChevronRight className="w-3.5 h-3.5" />
        <button
          type="button"
          onClick={() => onNavigate('catalog', { category: product.category_id })}
          className="hover:text-slate-900"
        >
          {product.category_name || 'Catalog'}
        </button>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-slate-900 font-medium truncate max-w-xs">{product.name}</span>
      </nav>

      {/* Contiguous Purchase Module (Gallery Left, Purchase Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Image Gallery with zoom & angle thumbnails */}
        <div className="lg:col-span-6 lg:sticky lg:top-32 space-y-3">
          <div
            onClick={() => setZoomed((z) => !z)}
            className="aspect-[4/3] bg-[#F4F5F7] border border-zinc-200 rounded-2xl overflow-hidden relative cursor-zoom-in"
          >
            <div className={`w-full h-full transition-transform duration-300 ${zoomed ? 'scale-125' : 'scale-100'}`}>
              <ProductArtwork
                artworkKey={product.artwork_key}
                imageUrl={product.images[0]}
                alt={product.name}
                accentColor={activeVariant?.color_hex || '#2563EB'}
                angle={activeAngle}
              />
            </div>
            <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-md bg-white/90 border border-zinc-200 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1">
              <ZoomIn className="w-3.5 h-3.5" />
              <span>{zoomed ? 'Click to reset' : 'Click to zoom'}</span>
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {(
              [
                { id: 'studio', label: 'Front Studio' },
                { id: 'detail', label: 'Close Detail' },
                { id: 'angle', label: 'Profile Angle' },
              ] as const
            ).map((ang) => (
              <button
                key={ang.id}
                type="button"
                onClick={() => {
                  setActiveAngle(ang.id);
                  setZoomed(false);
                }}
                className={`border rounded-xl overflow-hidden p-1.5 bg-white text-left transition-colors ${
                  activeAngle === ang.id ? 'border-blue-600 ring-2 ring-blue-600/15' : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <div className="aspect-[4/3] rounded-lg overflow-hidden">
                  <ProductArtwork
                    artworkKey={product.artwork_key}
                    imageUrl={product.images[0]}
                    alt={`${product.name} ${ang.label}`}
                    accentColor={activeVariant?.color_hex || '#2563EB'}
                    angle={ang.id}
                  />
                </div>
                <div className="text-[11px] font-medium text-slate-600 mt-1 text-center">{ang.label}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Contiguous Purchase Details */}
        <div className="lg:col-span-6 bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div>
            <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
              <span className="uppercase tracking-wider font-semibold">
                {product.brand} <span aria-hidden="true">·</span> SKU {activeSku}
              </span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-800 font-semibold">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {product.rating_avg.toFixed(1)} ({reviews.length} reviews)
              </span>
            </div>

            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight [text-wrap:balance]">
              {product.name}
            </h1>
            <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{product.short_desc}</p>
          </div>

          {/* Price & Stock */}
          <div className="py-4 border-y border-zinc-100 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-bold font-mono tabular-nums text-slate-950">
                {formatPkr(activePrice)}
              </span>
              {activeCompare > activePrice && (
                <span className="text-base font-mono tabular-nums text-slate-400 line-through">
                  {formatPkr(activeCompare)}
                </span>
              )}
            </div>
            <div className="text-xs font-semibold">
              {outOfStock ? (
                <span className="text-red-600">Out of stock</span>
              ) : product.allow_backorder && activeStock <= 0 ? (
                <span className="text-blue-700">Available on Pre-order</span>
              ) : activeStock <= 5 ? (
                <span className="text-amber-700">Only {activeStock} left in stock</span>
              ) : (
                <span className="text-emerald-700">In stock · Ships today</span>
              )}
            </div>
          </div>

          {/* Variant Selector */}
          {product.variants.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Select Option: <span className="text-slate-950">{activeVariant?.label}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => {
                  const selected = v.id === activeVariant?.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariantId(v.id);
                        setQty(1);
                      }}
                      className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors inline-flex items-center gap-2 min-h-[40px] ${
                        selected
                          ? 'border-blue-600 bg-blue-50 text-blue-800 font-semibold'
                          : 'border-zinc-200 bg-white text-slate-700 hover:border-zinc-300'
                      }`}
                    >
                      {v.color_hex && (
                        <span
                          className="w-3 h-3 rounded-full border border-black/15"
                          style={{ backgroundColor: v.color_hex }}
                        />
                      )}
                      <span>{v.label}</span>
                      <span className="font-mono tabular-nums text-slate-500">({formatPkr(v.price_pkr)})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity & Buy Actions */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center border border-zinc-200 rounded-lg bg-zinc-50">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-zinc-100 min-h-[44px]"
                >
                  −
                </button>
                <span className="px-4 py-2.5 text-sm font-mono tabular-nums font-semibold">{qty}</span>
                <button
                  type="button"
                  onClick={() =>
                    setQty((q) =>
                      product.allow_backorder ? q + 1 : Math.min(Math.max(1, activeStock), q + 1)
                    )
                  }
                  className="px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-zinc-100 min-h-[44px]"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={outOfStock}
                onClick={() => onAddToCart(product, activeVariant, qty)}
                className="flex-1 py-3 px-5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-zinc-200 disabled:text-slate-400 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors min-h-[44px]"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Add to Cart</span>
              </button>

              <button
                type="button"
                disabled={outOfStock}
                onClick={() => onBuyNow(product, activeVariant, qty)}
                className="flex-1 py-3 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-zinc-200 disabled:text-slate-400 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors min-h-[44px]"
              >
                <span>Buy Now</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <button
                type="button"
                onClick={() => onToggleWishlist(product.id)}
                className={`inline-flex items-center gap-1.5 font-medium ${
                  isWishlisted ? 'text-red-600' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-red-600' : ''}`} />
                <span>{isWishlisted ? 'Saved in Wishlist' : 'Save to Wishlist'}</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleCompare(product)}
                className={`inline-flex items-center gap-1.5 font-medium ${
                  isCompared ? 'text-blue-600' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GitCompareArrows className="w-4 h-4" />
                <span>{isCompared ? 'In Comparison' : 'Compare Specs'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href);
                  setCopiedShare(true);
                  setTimeout(() => setCopiedShare(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900"
              >
                <Share2 className="w-4 h-4" />
                <span>{copiedShare ? 'Link Copied' : 'Share'}</span>
              </button>
            </div>
          </div>

          {/* Delivery Estimator by City */}
          <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <MapPin className="w-4 h-4 text-blue-600" />
                Delivery Estimate in Pakistan
              </span>
              <select
                value={estimateCity}
                onChange={(e) => setEstimateCity(e.target.value)}
                aria-label="Select city for delivery estimate"
                className="px-2.5 py-1 text-xs border border-zinc-200 rounded-md bg-white font-medium"
              >
                {allCities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>
            {estimateData?.zone && (
              <div className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-slate-400" />
                  Standard: <strong>{estimateData.zone.standard_days}</strong>
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {estimateData.standardFeePkr === 0
                    ? 'FREE Delivery'
                    : formatPkr(estimateData.standardFeePkr)}
                </span>
              </div>
            )}
          </div>

          {/* Warranty & Return Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 border border-zinc-200 rounded-lg flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-slate-900">Warranty</div>
                <div className="text-slate-600 mt-0.5">{product.warranty_text}</div>
              </div>
            </div>
            <div className="p-3 border border-zinc-200 rounded-lg flex items-start gap-2.5">
              <RotateCcw className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-slate-900">Returns Policy</div>
                <div className="text-slate-600 mt-0.5">{product.return_text}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Highlights, Description & Specifications Table */}
      <section className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-6 bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">Overview & Highlights</h2>
          <p className="text-sm text-slate-600 leading-relaxed">{product.long_desc}</p>
          {product.highlights.length > 0 && (
            <ul className="space-y-2 pt-2">
              {product.highlights.map((h) => (
                <li key={h} className="flex items-start gap-2 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-zinc-200 rounded-2xl p-6">
          <h2 className="font-display text-lg font-bold text-slate-900 mb-4">
            Technical Specifications
          </h2>
          <div className="divide-y divide-zinc-100 text-sm">
            {product.specs.map((sp) => (
              <div key={sp.key} className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-slate-500">{sp.key}</span>
                <span className="font-medium text-slate-900 text-right font-mono tabular-nums">
                  {sp.value}
                </span>
              </div>
            ))}
            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-slate-500">Weight</span>
              <span className="font-medium text-slate-900 font-mono tabular-nums">{product.weight_grams} g</span>
            </div>
          </div>
        </div>
      </section>

      {/* Frequently Bought Together */}
      {fbt.length > 0 && (
        <section className="mt-10 bg-white border border-zinc-200 rounded-2xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Frequently Bought Together</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pair {product.name} with essential everyday accessories.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onAddToCart(product, activeVariant, 1);
                fbt.forEach((item) => onAddToCart(item, item.variants[0], 1));
              }}
              className="px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-blue-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Add All 3 to Cart ({formatPkr(activePrice + fbt.reduce((s, p) => s + p.price_pkr, 0))})
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[product, ...fbt].map((item) => (
              <div
                key={item.id}
                onClick={() => onNavigate('product', { slug: item.slug })}
                className="border border-zinc-200 rounded-xl p-3 flex items-center gap-3 cursor-pointer hover:border-blue-500"
              >
                <div className="w-16 h-16 rounded-lg overflow-hidden shrink-0">
                  <ProductArtwork artworkKey={item.artwork_key} imageUrl={item.images[0]} alt={item.name} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">{item.name}</div>
                  <div className="text-xs font-mono tabular-nums font-bold text-blue-700 mt-1">
                    {formatPkr(item.price_pkr)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Customer Reviews & Submission */}
      <section className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Customer Reviews ({reviews.length})
          </h2>
          {reviews.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xl p-6 text-sm text-slate-500">
              No reviews yet for this item. Share your experience after ordering!
            </div>
          ) : (
            reviews.map((rev) => (
              <div key={rev.id} className="bg-white border border-zinc-200 rounded-xl p-5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 text-amber-400">
                    {Array.from({ length: rev.rating }).map((_, idx) => (
                      <Star key={idx} className="w-3.5 h-3.5 fill-amber-400" />
                    ))}
                  </div>
                  <span className="text-xs text-slate-400">{formatShortDate(rev.created_at)}</span>
                </div>
                <div className="font-semibold text-sm text-slate-900">{rev.title}</div>
                <p className="text-sm text-slate-600">{rev.comment}</p>
                {rev.photo_url && (
                  <img
                    src={rev.photo_url}
                    alt="Customer review photo"
                    referrerPolicy="no-referrer"
                    className="w-24 h-24 object-cover rounded-lg border border-zinc-200 mt-2"
                  />
                )}
                <div className="text-xs text-slate-500 pt-1">
                  {rev.author_name}
                  {rev.is_verified_purchase && (
                    <span className="ml-2 text-emerald-700 font-medium">· Verified Purchase</span>
                  )}
                </div>
                {rev.admin_reply && (
                  <div className="mt-2 p-3 bg-zinc-50 rounded-lg text-xs text-slate-700 border border-zinc-200">
                    <strong>IS Tech Reply:</strong> {rev.admin_reply}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-6">
          <h3 className="font-display text-lg font-bold text-slate-900">Write a Review</h3>
          <form onSubmit={handleReviewSubmit} className="mt-4 space-y-3">
            <input
              type="text"
              required
              placeholder="Your Name & City (e.g., Ali · Lahore)"
              value={revName}
              onChange={(e) => setRevName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg"
            />
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Rating</label>
              <select
                value={revRating}
                onChange={(e) => setRevRating(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg bg-white"
              >
                <option value={5}>5 Stars — Excellent</option>
                <option value={4}>4 Stars — Very Good</option>
                <option value={3}>3 Stars — Average</option>
                <option value={2}>2 Stars — Below Expectations</option>
                <option value={1}>1 Star — Poor</option>
              </select>
            </div>
            <input
              type="text"
              placeholder="Review headline"
              value={revTitle}
              onChange={(e) => setRevTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg"
            />
            <textarea
              required
              rows={3}
              placeholder="Share build quality, delivery speed, or compatibility details..."
              value={revComment}
              onChange={(e) => setRevComment(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg"
            />
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Optional Photo</label>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="text-xs text-slate-600"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-blue-600 text-white text-sm font-semibold transition-colors"
            >
              Submit Review
            </button>
            {revMsg && <p className="text-xs font-medium text-blue-700">{revMsg}</p>}
          </form>
        </div>
      </section>

      {/* Related & Recently Viewed */}
      {related.length > 0 && (
        <section className="mt-14">
          <h2 className="font-display text-xl font-bold text-slate-900 mb-5">Related Accessories</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {related.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                isCompared={comparedIds.includes(p.id)}
                onOpenProduct={(s) => onNavigate('product', { slug: s })}
                onQuickView={onQuickView}
                onAddToCart={(prod) => onAddToCart(prod)}
                onToggleCompare={onToggleCompare}
              />
            ))}
          </div>
        </section>
      )}

      {recentlyViewed.filter((p) => p.id !== product.id).length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-lg font-bold text-slate-900 mb-4">Recently Viewed</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {recentlyViewed
              .filter((p) => p.id !== product.id)
              .slice(0, 4)
              .map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onNavigate('product', { slug: p.slug })}
                  className="bg-white border border-zinc-200 rounded-xl p-3 text-left hover:border-blue-500 transition-colors"
                >
                  <div className="aspect-[4/3] rounded-lg overflow-hidden mb-2">
                    <ProductArtwork artworkKey={p.artwork_key} imageUrl={p.images[0]} alt={p.name} />
                  </div>
                  <div className="text-xs font-semibold text-slate-900 truncate">{p.name}</div>
                  <div className="text-xs font-mono tabular-nums text-slate-700 mt-0.5">
                    {formatPkr(p.price_pkr)}
                  </div>
                </button>
              ))}
          </div>
        </section>
      )}

      {/* Sticky Add to Cart bar on mobile (PRD §5.3) */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-zinc-200 px-4 py-2.5 flex items-center justify-between gap-3 no-print">
        <div>
          <div className="text-[11px] text-slate-500 truncate max-w-[140px]">{product.name}</div>
          <div className="text-sm font-bold font-mono tabular-nums text-slate-950">
            {formatPkr(activePrice)}
          </div>
        </div>
        <button
          type="button"
          disabled={outOfStock}
          onClick={() => onAddToCart(product, activeVariant, qty)}
          className="px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold min-h-[44px]"
        >
          {outOfStock ? 'Sold Out' : 'Add to Cart'}
        </button>
      </div>
    </main>
  );
};
