import React, { useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Minus,
  Plus,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, Product, StoreSettings } from '../types';
import { formatPkr } from '../utils/format';
import { ProductArtwork } from './ProductArtwork';

interface CartViewProps {
  items: CartItem[];
  savedForLater: CartItem[];
  products: Product[];
  settings: StoreSettings;
  couponCode: string;
  discountPkr: number;
  couponMessage: string;
  mode: 'drawer' | 'page';
  onCloseDrawer?: () => void;
  onUpdateQty: (productId: string, variantId: string | undefined, qty: number) => void;
  onRemoveItem: (productId: string, variantId?: string) => void;
  onSaveForLater: (item: CartItem) => void;
  onMoveToCart: (item: CartItem) => void;
  onApplyCoupon: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onClearCoupon: () => void;
  onGoToCartPage: () => void;
  onProceedToCheckout: () => void;
  onContinueShopping: () => void;
}

export const CartView: React.FC<CartViewProps> = ({
  items,
  savedForLater,
  products,
  settings,
  couponCode,
  discountPkr,
  couponMessage,
  mode,
  onCloseDrawer,
  onUpdateQty,
  onRemoveItem,
  onSaveForLater,
  onMoveToCart,
  onApplyCoupon,
  onClearCoupon,
  onGoToCartPage,
  onProceedToCheckout,
  onContinueShopping,
}) => {
  const [codeInput, setCodeInput] = useState(couponCode);
  const [couponError, setCouponError] = useState('');
  const [applying, setApplying] = useState(false);

  const subtotal = items.reduce((s, it) => s + it.unit_price_pkr * it.quantity, 0);
  const threshold = settings.free_delivery_threshold_pkr;
  const remainingForFree = Math.max(0, threshold - Math.max(0, subtotal - discountPkr));
  const progressPct = Math.min(100, Math.round(((subtotal - discountPkr) / Math.max(1, threshold)) * 100));
  const estimatedDelivery = remainingForFree === 0 || items.every((i) => i.free_shipping) ? 0 : 200;
  const estimatedTotal = Math.max(0, subtotal - discountPkr) + (items.length > 0 ? estimatedDelivery : 0);

  const getMaxStock = (it: CartItem) => {
    const p = products.find((x) => x.id === it.product_id);
    if (!p) return 10;
    if (p.allow_backorder) return 20;
    if (it.variant_id) {
      return p.variants.find((v) => v.id === it.variant_id)?.stock_qty ?? p.stock_qty;
    }
    return p.stock_qty;
  };

  const handleCouponSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError('');
    setApplying(true);
    const res = await onApplyCoupon(codeInput.trim());
    setApplying(false);
    if (!res.ok) {
      setCouponError(res.error || 'Invalid coupon code');
    }
  };

  const innerContent = (
    <div className="flex flex-col h-full">
      {/* Free delivery progress */}
      {items.length > 0 && (
        <div className="px-5 py-3 bg-blue-50/70 border-b border-blue-100">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-800">
            <Truck className="w-4 h-4 text-blue-600 shrink-0" />
            {remainingForFree === 0 ? (
              <span>You unlocked <strong>FREE standard delivery</strong> across Pakistan!</span>
            ) : (
              <span>
                Add <strong className="font-mono tabular-nums">{formatPkr(remainingForFree)}</strong> more for free delivery
              </span>
            )}
          </div>
          <div className="mt-2 h-1.5 bg-blue-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Items List */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {items.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-zinc-100 mx-auto flex items-center justify-center text-slate-400">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <h3 className="font-display text-base font-bold text-slate-900">Your cart is empty</h3>
            <p className="text-xs text-slate-500 max-w-xs mx-auto">
              Browse mice, mechanical keyboards, earbuds, power banks, and cases to add items.
            </p>
            <button
              type="button"
              onClick={() => {
                onCloseDrawer?.();
                onContinueShopping();
              }}
              className="px-4 py-2.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
            >
              Browse Accessories
            </button>
          </div>
        ) : (
          items.map((it) => {
            const maxStock = getMaxStock(it);
            return (
              <div
                key={`${it.product_id}-${it.variant_id || 'base'}`}
                className="flex gap-3.5 pb-4 border-b border-zinc-100"
              >
                <div className="w-20 h-20 rounded-lg overflow-hidden border border-zinc-200 shrink-0">
                  <ProductArtwork artworkKey={it.artwork_key} imageUrl={it.image} alt={it.name} />
                </div>
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                        {it.name}
                      </h4>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(it.product_id, it.variant_id)}
                        aria-label={`Remove ${it.name}`}
                        className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    {it.variant_label && (
                      <div className="text-xs text-slate-500 mt-0.5">{it.variant_label}</div>
                    )}
                    <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                      {formatPkr(it.unit_price_pkr)} each
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="inline-flex items-center border border-zinc-200 rounded-md">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(it.product_id, it.variant_id, it.quantity - 1)}
                        className="px-2 py-1 text-slate-600 hover:bg-zinc-50"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-2.5 text-xs font-mono tabular-nums font-semibold">
                        {it.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={it.quantity >= maxStock}
                        onClick={() => onUpdateQty(it.product_id, it.variant_id, it.quantity + 1)}
                        className="px-2 py-1 text-slate-600 hover:bg-zinc-50 disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onSaveForLater(it)}
                        className="text-[11px] font-medium text-slate-500 hover:text-blue-600 inline-flex items-center gap-1"
                      >
                        <Bookmark className="w-3 h-3" />
                        <span>Save</span>
                      </button>
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {formatPkr(it.unit_price_pkr * it.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {/* Saved for later */}
        {savedForLater.length > 0 && (
          <div className="pt-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              Saved for Later ({savedForLater.length})
            </h4>
            <div className="space-y-2.5">
              {savedForLater.map((it) => (
                <div
                  key={`saved-${it.product_id}-${it.variant_id || 'base'}`}
                  className="p-2.5 border border-zinc-200 rounded-lg flex items-center justify-between gap-3 bg-zinc-50"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 truncate">{it.name}</div>
                    <div className="text-xs font-mono tabular-nums text-slate-500">
                      {formatPkr(it.unit_price_pkr)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onMoveToCart(it)}
                    className="px-2.5 py-1.5 rounded bg-white border border-zinc-200 text-xs font-semibold text-blue-600 hover:border-blue-600 shrink-0"
                  >
                    Move to Cart
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Summary & Coupon Footer */}
      {items.length > 0 && (
        <div className="border-t border-zinc-200 p-5 bg-zinc-50/80 space-y-4">
          <form onSubmit={handleCouponSubmit} className="space-y-1.5">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="Promo code (e.g. ISTECH10)"
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-zinc-200 rounded-lg font-mono uppercase"
                />
              </div>
              {couponCode ? (
                <button
                  type="button"
                  onClick={() => {
                    onClearCoupon();
                    setCodeInput('');
                  }}
                  className="px-3 py-2 rounded-lg border border-zinc-200 bg-white text-xs font-semibold text-slate-700"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={applying || !codeInput.trim()}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Apply
                </button>
              )}
            </div>
            {couponError && <p className="text-xs text-red-600">{couponError}</p>}
            {couponMessage && <p className="text-xs text-emerald-700 font-medium">{couponMessage}</p>}
          </form>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatPkr(subtotal)}</span>
            </div>
            {discountPkr > 0 && (
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Discount ({couponCode})</span>
                <span className="font-mono tabular-nums">−{formatPkr(discountPkr)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-600">
              <span>Estimated Delivery</span>
              <span className="font-mono tabular-nums">
                {estimatedDelivery === 0 ? 'Free' : formatPkr(estimatedDelivery)}
              </span>
            </div>
            <div className="flex justify-between text-sm font-bold text-slate-950 pt-2 border-t border-zinc-200">
              <span>Estimated Total</span>
              <span className="font-mono tabular-nums">{formatPkr(estimatedTotal)}</span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                onCloseDrawer?.();
                onProceedToCheckout();
              }}
              className="w-full py-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[44px]"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            {mode === 'drawer' && (
              <button
                type="button"
                onClick={() => {
                  onCloseDrawer?.();
                  onGoToCartPage();
                }}
                className="w-full py-2 text-xs font-semibold text-slate-700 hover:text-blue-700"
              >
                Open Full Cart Page
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (mode === 'page') {
    return (
      <main className="max-w-[960px] mx-auto px-4 sm:px-6 py-8 pb-24">
        <h1 className="font-display text-2xl font-bold text-slate-900 mb-6">Shopping Cart</h1>
        <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden">{innerContent}</div>
      </main>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping Cart">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Your Cart ({items.reduce((s, i) => s + i.quantity, 0)})
          </h2>
          <button
            type="button"
            onClick={onCloseDrawer}
            aria-label="Close cart"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-zinc-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-hidden">{innerContent}</div>
      </div>
    </div>
  );
};
