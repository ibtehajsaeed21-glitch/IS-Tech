import React, { useState } from 'react';
import { Check, ShieldCheck, ShoppingBag, Star, X } from 'lucide-react';
import type { Product, ProductVariant } from '../types';
import { formatPkr } from '../utils/format';
import { ProductArtwork } from './ProductArtwork';

interface QuickViewModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, variant?: ProductVariant, qty?: number) => void;
  onViewFullDetails: (slug: string) => void;
}

export const QuickViewModal: React.FC<QuickViewModalProps> = ({
  product,
  onClose,
  onAddToCart,
  onViewFullDetails,
}) => {
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [qty, setQty] = useState(1);

  if (!product) return null;

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  const price = activeVariant ? activeVariant.price_pkr : product.price_pkr;
  const stock = activeVariant ? activeVariant.stock_qty : product.stock_qty;
  const outOfStock = stock <= 0 && !product.allow_backorder;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
    >
      <div className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden border border-zinc-200 shadow-2xl grid grid-cols-1 md:grid-cols-2">
        <div className="aspect-[4/3] md:aspect-auto bg-[#F4F5F7] relative min-h-[260px]">
          <ProductArtwork
            artworkKey={product.artwork_key}
            imageUrl={product.images[0]}
            alt={product.name}
            accentColor={activeVariant?.color_hex || '#2563EB'}
          />
        </div>

        <div className="p-6 flex flex-col justify-between gap-4 relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick view"
            className="absolute top-4 right-4 w-9 h-9 rounded-lg border border-zinc-200 text-slate-500 hover:text-slate-900 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>

          <div>
            <div className="text-xs uppercase tracking-wider text-slate-500 font-medium">
              {product.brand} · {activeVariant ? activeVariant.sku : product.sku}
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900 pr-8">
              {product.name}
            </h2>

            <div className="mt-2 flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-slate-900">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {product.rating_avg.toFixed(1)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{product.review_count} reviews</span>
              <span aria-hidden="true">·</span>
              <span className={outOfStock ? 'text-red-600 font-medium' : 'text-emerald-700 font-medium'}>
                {outOfStock ? 'Out of stock' : stock <= 5 ? `Only ${stock} left` : 'In stock'}
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-2.5">
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-950">
                {formatPkr(price)}
              </span>
              {product.compare_at_pkr > price && (
                <span className="text-sm font-mono tabular-nums text-slate-400 line-through">
                  {formatPkr(product.compare_at_pkr)}
                </span>
              )}
            </div>

            <p className="mt-3 text-sm text-slate-600 leading-relaxed">{product.short_desc}</p>

            {product.variants.length > 0 && (
              <div className="mt-4">
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Option: {activeVariant?.label}
                </div>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((v) => {
                    const active = v.id === activeVariant?.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setSelectedVariantId(v.id);
                          setQty(1);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors inline-flex items-center gap-1.5 ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-zinc-200 text-slate-700 hover:border-zinc-300'
                        }`}
                      >
                        {v.color_hex && (
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: v.color_hex }}
                          />
                        )}
                        <span>{v.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-4 flex items-center gap-2 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{product.warranty_text}</span>
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-100 space-y-2.5">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center border border-zinc-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-zinc-50"
                >
                  −
                </button>
                <span className="px-3 py-2 text-sm font-mono tabular-nums">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(Math.max(1, stock), q + 1))}
                  className="px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-zinc-50"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={outOfStock}
                onClick={() => {
                  onAddToCart(product, activeVariant, qty);
                  onClose();
                }}
                className="flex-1 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-zinc-200 disabled:text-slate-400 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors min-h-[42px]"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>{outOfStock ? 'Out of Stock' : 'Add to Cart'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onViewFullDetails(product.slug);
              }}
              className="w-full py-2 text-xs font-semibold text-slate-700 hover:text-blue-700 inline-flex items-center justify-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              <span>View full specifications & city delivery estimate</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
