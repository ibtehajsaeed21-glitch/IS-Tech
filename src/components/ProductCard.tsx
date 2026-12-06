import React from 'react';
import { Eye, GitCompareArrows, ShoppingCart, Star } from 'lucide-react';
import type { Product } from '../types';
import { formatPkr } from '../utils/format';
import { ProductArtwork } from './ProductArtwork';

interface ProductCardProps {
  product: Product;
  isCompared?: boolean;
  onOpenProduct: (slug: string) => void;
  onQuickView: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onToggleCompare: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isCompared = false,
  onOpenProduct,
  onQuickView,
  onAddToCart,
  onToggleCompare,
}) => {
  const outOfStock = product.stock_qty <= 0 && !product.allow_backorder;
  const hasDiscount = product.compare_at_pkr > product.price_pkr;
  const discountPct = hasDiscount
    ? Math.round(((product.compare_at_pkr - product.price_pkr) / product.compare_at_pkr) * 100)
    : 0;

  return (
    <article className="group bg-white border border-zinc-200 rounded-xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      {/* Studio Image / Artwork Frame */}
      <div className="relative aspect-[4/3] bg-[#F4F5F7] overflow-hidden">
        <button
          type="button"
          onClick={() => onOpenProduct(product.slug)}
          className="w-full h-full block text-left focus-visible:outline-2 focus-visible:outline-blue-600"
          aria-label={`View ${product.name}`}
        >
          <ProductArtwork
            artworkKey={product.artwork_key}
            imageUrl={product.images[0]}
            alt={product.name}
            accentColor={product.variants[0]?.color_hex || '#2563EB'}
          />
        </button>

        {/* Subtle single text corner tag (zero pill spam) */}
        {outOfStock ? (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 text-[11px] font-semibold bg-slate-900/85 text-white rounded">
            Out of stock
          </span>
        ) : hasDiscount ? (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 text-[11px] font-semibold bg-blue-600 text-white rounded">
            Save {discountPct}%
          </span>
        ) : null}

        {/* Quick View & Compare triggers */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={() => onQuickView(product)}
            title="Quick View"
            aria-label={`Quick view ${product.name}`}
            className="w-8 h-8 rounded-lg bg-white/95 border border-zinc-200 text-slate-700 hover:text-blue-600 flex items-center justify-center shadow-xs"
          >
            <Eye className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onToggleCompare(product)}
            title={isCompared ? 'Remove from comparison' : 'Compare'}
            aria-label={`Compare ${product.name}`}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center shadow-xs transition-colors ${
              isCompared
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-white/95 border-zinc-200 text-slate-700 hover:text-blue-600'
            }`}
          >
            <GitCompareArrows className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Product Metadata & Action */}
      <div className="p-4 flex flex-col flex-1 justify-between gap-3">
        <div>
          <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-slate-500 font-medium">
            <span className="truncate">
              {product.brand} <span aria-hidden="true">·</span> {product.sub_category || product.category_name}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-700 font-mono tabular-nums shrink-0">
              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              {product.rating_avg.toFixed(1)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onOpenProduct(product.slug)}
            className="mt-1.5 text-left font-display text-[15px] font-semibold text-slate-900 hover:text-blue-700 transition-colors line-clamp-2 leading-snug"
          >
            {product.name}
          </button>

          {product.stock_qty > 0 && product.stock_qty <= 5 && (
            <p className="mt-1 text-xs font-medium text-amber-700">
              Only {product.stock_qty} left
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-2">
          <div>
            <div className="text-[15px] font-bold font-mono tabular-nums text-slate-950">
              {formatPkr(product.price_pkr)}
            </div>
            {hasDiscount && (
              <div className="text-xs font-mono tabular-nums text-slate-400 line-through">
                {formatPkr(product.compare_at_pkr)}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={outOfStock}
            onClick={() => onAddToCart(product)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              outOfStock
                ? 'bg-zinc-100 text-slate-400 cursor-not-allowed'
                : 'bg-slate-900 hover:bg-blue-600 text-white'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>{outOfStock ? 'Sold Out' : 'Add'}</span>
          </button>
        </div>
      </div>
    </article>
  );
};
