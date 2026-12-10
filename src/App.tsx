import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, GitCompareArrows, X } from 'lucide-react';
import type {
  Address,
  CartItem,
  Category,
  DeliveryZone,
  Order,
  Product,
  ProductVariant,
  Review,
  StoreSettings,
  UserProfile,
} from './types';
import { DEFAULT_STORE_SETTINGS } from '../server/seedData';
import { apiFetch, readApiError, readApiJson } from './utils/staticFallback';
import { Header, type AppRoute } from './components/Header';
import { MobileBottomNav } from './components/MobileBottomNav';
import { HomePage } from './components/HomePage';
import { CatalogPage, type CatalogFilters } from './components/CatalogPage';
import { ProductDetailPage } from './components/ProductDetailPage';
import { QuickViewModal } from './components/QuickViewModal';
import { CartView } from './components/CartDrawer';
import { CheckoutPage } from './components/CheckoutPage';
import {
  OrderConfirmationPage,
  OrderTrackingPage,
} from './components/OrderConfirmationAndTracking';
import {
  AccountPage,
  CompareModal,
  Footer,
  PolicyPage,
} from './components/AccountAndCompare';
import { AdminPortal } from './components/admin/AdminPortal';

const GUEST_CART_KEY = 'istech_guest_cart_v1';
const RECENT_KEY = 'istech_recent_v1';
const COOKIE_KEY = 'istech_cookie_ok';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [catalogFilters, setCatalogFilters] = useState<CatalogFilters>({});
  const [activeProductSlug, setActiveProductSlug] = useState('');
  const [activePolicySlug, setActivePolicySlug] = useState('about');

  // Storefront Data
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [featuredReviews, setFeaturedReviews] = useState<Review[]>([]);
  const [loadingStore, setLoadingStore] = useState(true);
  const [storeError, setStoreError] = useState('');

  // Customer Session (Bearer token kept strictly in React memory)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);

  // Cart & Coupons
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(GUEST_CART_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [savedForLater, setSavedForLater] = useState<CartItem[]>([]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [discountPkr, setDiscountPkr] = useState(0);
  const [couponMessage, setCouponMessage] = useState('');

  // Quick view, comparison, recent, confirmation, tracking
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [compareProducts, setCompareProducts] = useState<Product[]>([]);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [recentlyViewed, setRecentlyViewed] = useState<Product[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      return raw ? (JSON.parse(raw) as Product[]) : [];
    } catch {
      return [];
    }
  });

  const [confirmedOrder, setConfirmedOrder] = useState<{ order: Order; days: string } | null>(null);
  const [trackInit, setTrackInit] = useState<{ num: string; phone: string }>({ num: '', phone: '' });
  const [toast, setToast] = useState('');
  const [cookieConsent, setCookieConsent] = useState(() => {
    try {
      return localStorage.getItem(COOKIE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  };

  const loadStorefront = useCallback(async () => {
    setLoadingStore(true);
    setStoreError('');
    try {
      const [sfRes, prRes] = await Promise.all([
        apiFetch('/api/storefront'),
        apiFetch('/api/products'),
      ]);
      if (!sfRes.ok) {
        const msg = await readApiError(sfRes, 'Unable to load store configuration.');
        setStoreError(msg);
      } else {
        const sf = await readApiJson<{
          categories?: Category[];
          settings?: StoreSettings;
          delivery_zones?: DeliveryZone[];
          featured_reviews?: Review[];
        }>(sfRes, 'Unable to parse store configuration.');
        setCategories(sf.categories || []);
        if (sf.settings) setSettings(sf.settings);
        setDeliveryZones(sf.delivery_zones || []);
        setFeaturedReviews(sf.featured_reviews || []);
      }
      if (!prRes.ok) {
        const msg = await readApiError(prRes, 'Unable to load products from database.');
        setStoreError((prev) => prev || msg);
      } else {
        const pr = await readApiJson<{ products?: Product[] }>(prRes, 'Unable to parse product catalog.');
        setProducts(pr.products || []);
      }
    } catch (err) {
      setStoreError(
        err instanceof Error
          ? err.message
          : 'Could not reach the store server. Please check your connection and try again.'
      );
    } finally {
      setLoadingStore(false);
    }
  }, []);

  useEffect(() => {
    loadStorefront();
    apiFetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: 'visit' }),
    }).catch(() => {});
  }, [loadStorefront]);

  // Persist guest cart or sync logged-in user cart
  useEffect(() => {
    if (authToken) {
      apiFetch('/api/cart', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ items: cartItems }),
      }).catch(() => {});
    } else {
      try {
        localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cartItems));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [cartItems, authToken]);

  const refreshAccount = useCallback(async (tok = authToken) => {
    if (!tok) return;
    const res = await apiFetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (res.ok) {
      const data = await res.json();
      setUser(data.user);
      setSavedAddresses(data.addresses || []);
      setWishlistIds((data.wishlist || []).map((w: { product_id: string }) => w.product_id));
    }
  }, [authToken]);

  const handleAuthSuccess = async (token: string, loggedUser: UserProfile) => {
    setAuthToken(token);
    setUser(loggedUser);
    // Merge guest cart into server cart on login (PRD §4.5)
    const mergeRes = await apiFetch('/api/cart/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ guest_items: cartItems }),
    });
    if (mergeRes.ok) {
      const merged = await mergeRes.json();
      setCartItems(merged.items || []);
      localStorage.removeItem(GUEST_CART_KEY);
      if (merged.alerts?.length) {
        showToast(merged.alerts[0]);
      }
    }
    await refreshAccount(token);
    showToast(`Welcome back, ${loggedUser.name}`);
  };

  const handleLogout = async () => {
    if (authToken) {
      await apiFetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    setUser(null);
    setSavedAddresses([]);
    setWishlistIds([]);
    showToast('Signed out');
  };

  const navigate = (nextRoute: AppRoute, params?: Record<string, string>) => {
    if (nextRoute === 'catalog') {
      setCatalogFilters(params ? { ...params } : {});
    } else if (nextRoute === 'product' && params?.slug) {
      setActiveProductSlug(params.slug);
    } else if (nextRoute === 'policy' && params?.slug) {
      setActivePolicySlug(params.slug);
    } else if (nextRoute === 'home' && params?.section === 'categories') {
      setRoute('home');
      setTimeout(() => {
        document.getElementById('categories-section')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const addToCart = (product: Product, variant?: ProductVariant, qty = 1, openDrawer = true) => {
    const chosen = variant || product.variants[0];
    const unitPrice = chosen ? chosen.price_pkr : product.price_pkr;
    const maxStock = product.allow_backorder
      ? 20
      : chosen
        ? chosen.stock_qty
        : product.stock_qty;

    if (!product.allow_backorder && maxStock <= 0) {
      showToast(`${product.name} is currently out of stock.`);
      return;
    }

    setCartItems((prev) => {
      const idx = prev.findIndex(
        (it) => it.product_id === product.id && (it.variant_id || '') === (chosen?.id || '')
      );
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantity: Math.min(maxStock, next[idx].quantity + qty),
        };
        return next;
      }
      return [
        ...prev,
        {
          product_id: product.id,
          variant_id: chosen?.id,
          variant_label: chosen?.label,
          sku: chosen?.sku || product.sku,
          name: product.name,
          brand: product.brand,
          artwork_key: product.artwork_key,
          image: product.images[0] || '',
          unit_price_pkr: unitPrice,
          quantity: Math.min(maxStock, qty),
          free_shipping: product.free_shipping,
          weight_grams: product.weight_grams,
        },
      ];
    });

    apiFetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: 'add_to_cart', product_id: product.id }),
    }).catch(() => {});

    if (openDrawer) setCartDrawerOpen(true);
    showToast(`Added ${product.name} to cart`);
  };

  const updateCartQty = (productId: string, variantId: string | undefined, qty: number) => {
    if (qty <= 0) {
      setCartItems((prev) =>
        prev.filter((it) => !(it.product_id === productId && (it.variant_id || '') === (variantId || '')))
      );
      return;
    }
    setCartItems((prev) =>
      prev.map((it) =>
        it.product_id === productId && (it.variant_id || '') === (variantId || '')
          ? { ...it, quantity: qty }
          : it
      )
    );
  };

  const removeCartItem = (productId: string, variantId?: string) => {
    setCartItems((prev) =>
      prev.filter((it) => !(it.product_id === productId && (it.variant_id || '') === (variantId || '')))
    );
  };

  const applyCoupon = async (code: string) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await apiFetch('/api/coupons/validate', {
      method: 'POST',
      headers,
      body: JSON.stringify({ code, items: cartItems }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setCouponCode(data.coupon.code);
    setDiscountPkr(data.discount_pkr);
    setCouponMessage(data.message);
    return { ok: true };
  };

  const toggleWishlist = async (productId: string) => {
    if (!authToken) {
      showToast('Sign in to save items and receive back-in-stock alerts.');
      navigate('account');
      return;
    }
    const res = await apiFetch('/api/wishlist/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ product_id: productId }),
    });
    if (res.ok) {
      const data = await res.json();
      setWishlistIds((prev) =>
        data.saved ? [...prev, productId] : prev.filter((id) => id !== productId)
      );
      showToast(data.saved ? 'Saved to wishlist' : 'Removed from wishlist');
    }
  };

  const toggleCompare = (product: Product) => {
    setCompareProducts((prev) => {
      if (prev.some((p) => p.id === product.id)) {
        return prev.filter((p) => p.id !== product.id);
      }
      if (prev.length >= 3) {
        showToast('Compare up to 3 products at a time.');
        return prev;
      }
      return [...prev, product];
    });
  };

  const trackProductView = useCallback((product: Product) => {
    apiFetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: 'product_view', product_id: product.id }),
    }).catch(() => {});

    setRecentlyViewed((prev) => {
      const next = [product, ...prev.filter((p) => p.id !== product.id)].slice(0, 6);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  if (route === 'admin') {
    return (
      <AdminPortal
        onBackToStore={() => navigate('home')}
        onStorefrontUpdated={loadStorefront}
      />
    );
  }

  const cartCount = cartItems.reduce((s, it) => s + it.quantity, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFB] text-[#0F172A]">
      <Header
        currentRoute={route}
        promoText={settings.promo_strip_text}
        cartCount={cartCount}
        searchQuery={catalogFilters.q || ''}
        onNavigate={navigate}
        onOpenCart={() => setCartDrawerOpen(true)}
        onSearchSubmit={(q) => navigate('catalog', { q })}
        searchInputRef={searchInputRef}
      />

      <div className="flex-1">
        {loadingStore && route === 'home' ? (
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 space-y-6 animate-pulse">
            <div className="h-80 bg-zinc-200 rounded-2xl" />
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-24 bg-zinc-200 rounded-xl" />
              ))}
            </div>
          </div>
        ) : route === 'home' && storeError && products.length === 0 ? (
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16">
            <div className="bg-white border border-red-200 rounded-2xl p-8 text-center max-w-lg mx-auto shadow-xs">
              <h2 className="font-display text-lg font-bold text-slate-900">Unable to load IS Tech catalog</h2>
              <p className="mt-2 text-sm text-red-600">{storeError}</p>
              <button
                type="button"
                onClick={loadStorefront}
                className="mt-5 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
              >
                Retry Connection
              </button>
            </div>
          </div>
        ) : route === 'home' ? (
          <HomePage
            settings={settings}
            categories={categories}
            products={products}
            reviews={featuredReviews}
            comparedIds={compareProducts.map((p) => p.id)}
            onNavigate={navigate}
            onQuickView={setQuickViewProduct}
            onAddToCart={(p) => addToCart(p)}
            onToggleCompare={toggleCompare}
          />
        ) : route === 'catalog' ? (
          <CatalogPage
            categories={categories}
            filters={catalogFilters}
            comparedIds={compareProducts.map((p) => p.id)}
            onUpdateFilters={setCatalogFilters}
            onNavigate={navigate}
            onQuickView={setQuickViewProduct}
            onAddToCart={(p) => addToCart(p)}
            onToggleCompare={toggleCompare}
          />
        ) : route === 'product' ? (
          <ProductDetailPage
            slug={activeProductSlug}
            deliveryZones={deliveryZones}
            wishlistIds={wishlistIds}
            comparedIds={compareProducts.map((p) => p.id)}
            recentlyViewed={recentlyViewed}
            authToken={authToken}
            onTrackView={trackProductView}
            onNavigate={navigate}
            onAddToCart={(p, v, q) => addToCart(p, v, q, true)}
            onBuyNow={(p, v, q) => {
              addToCart(p, v, q, false);
              navigate('checkout');
            }}
            onToggleWishlist={toggleWishlist}
            onToggleCompare={toggleCompare}
            onQuickView={setQuickViewProduct}
          />
        ) : route === 'cart' ? (
          <CartView
            items={cartItems}
            savedForLater={savedForLater}
            products={products}
            settings={settings}
            couponCode={couponCode}
            discountPkr={discountPkr}
            couponMessage={couponMessage}
            mode="page"
            onUpdateQty={updateCartQty}
            onRemoveItem={removeCartItem}
            onSaveForLater={(item) => {
              removeCartItem(item.product_id, item.variant_id);
              setSavedForLater((p) => [...p, item]);
            }}
            onMoveToCart={(item) => {
              setSavedForLater((p) => p.filter((x) => x.sku !== item.sku));
              setCartItems((p) => [...p, item]);
            }}
            onApplyCoupon={applyCoupon}
            onClearCoupon={() => {
              setCouponCode('');
              setDiscountPkr(0);
              setCouponMessage('');
            }}
            onGoToCartPage={() => navigate('cart')}
            onProceedToCheckout={() => {
              apiFetch('/api/analytics/event', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ event_type: 'checkout_started' }),
              }).catch(() => {});
              navigate('checkout');
            }}
            onContinueShopping={() => navigate('catalog', { category: 'all' })}
          />
        ) : route === 'checkout' ? (
          <CheckoutPage
            items={cartItems}
            settings={settings}
            deliveryZones={deliveryZones}
            user={user}
            savedAddresses={savedAddresses}
            authToken={authToken}
            couponCode={couponCode}
            discountPkr={discountPkr}
            onOrderCreated={(order, days) => {
              setConfirmedOrder({ order, days });
              setCartItems([]);
              setCouponCode('');
              setDiscountPkr(0);
              setCouponMessage('');
              loadStorefront();
              navigate('order-confirmation');
            }}
            onBackToCart={() => navigate('cart')}
          />
        ) : route === 'order-confirmation' && confirmedOrder ? (
          <OrderConfirmationPage
            order={confirmedOrder.order}
            estimatedDays={confirmedOrder.days}
            user={user}
            onTrackOrder={(num, ph) => {
              setTrackInit({ num, phone: ph });
              navigate('track');
            }}
            onCreateAccountForGuest={() => navigate('account')}
            onContinueShopping={() => navigate('home')}
          />
        ) : route === 'track' ? (
          <OrderTrackingPage
            initialOrderNumber={trackInit.num}
            initialPhone={trackInit.phone}
            authToken={authToken}
            onReorder={(ord) => {
              setCartItems((prev) => [...prev, ...ord.items]);
              setCartDrawerOpen(true);
              showToast(`Loaded ${ord.items.length} item(s) from ${ord.order_number} into cart`);
            }}
          />
        ) : route === 'account' ? (
          <AccountPage
            user={user}
            authToken={authToken}
            addresses={savedAddresses}
            wishlistIds={wishlistIds}
            products={products}
            deliveryZones={deliveryZones}
            onAuthSuccess={handleAuthSuccess}
            onLogout={handleLogout}
            onRefreshAccount={() => refreshAccount()}
            onTrackOrder={(num, ph) => {
              setTrackInit({ num, phone: ph });
              navigate('track');
            }}
            onOpenProduct={(slug) => navigate('product', { slug })}
            onToggleWishlist={toggleWishlist}
          />
        ) : route === 'policy' ? (
          <PolicyPage
            slug={activePolicySlug}
            settings={settings}
            onBack={() => navigate('home')}
          />
        ) : null}
      </div>

      <Footer settings={settings} onNavigate={navigate} />

      <MobileBottomNav
        currentRoute={route}
        cartCount={cartCount}
        onNavigate={navigate}
        onOpenCart={() => setCartDrawerOpen(true)}
        onFocusSearch={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          setTimeout(() => searchInputRef.current?.focus(), 200);
        }}
      />

      {/* Slide-Over Cart Drawer */}
      {cartDrawerOpen && (
        <CartView
          items={cartItems}
          savedForLater={savedForLater}
          products={products}
          settings={settings}
          couponCode={couponCode}
          discountPkr={discountPkr}
          couponMessage={couponMessage}
          mode="drawer"
          onCloseDrawer={() => setCartDrawerOpen(false)}
          onUpdateQty={updateCartQty}
          onRemoveItem={removeCartItem}
          onSaveForLater={(item) => {
            removeCartItem(item.product_id, item.variant_id);
            setSavedForLater((p) => [...p, item]);
          }}
          onMoveToCart={(item) => {
            setSavedForLater((p) => p.filter((x) => x.sku !== item.sku));
            setCartItems((p) => [...p, item]);
          }}
          onApplyCoupon={applyCoupon}
          onClearCoupon={() => {
            setCouponCode('');
            setDiscountPkr(0);
            setCouponMessage('');
          }}
          onGoToCartPage={() => navigate('cart')}
          onProceedToCheckout={() => {
            apiFetch('/api/analytics/event', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ event_type: 'checkout_started' }),
            }).catch(() => {});
            navigate('checkout');
          }}
          onContinueShopping={() => navigate('catalog', { category: 'all' })}
        />
      )}

      {/* Quick View Modal */}
      <QuickViewModal
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        onAddToCart={(p, v, q) => addToCart(p, v, q, true)}
        onViewFullDetails={(slug) => navigate('product', { slug })}
      />

      {/* Product Comparison Bar & Modal */}
      {compareProducts.length > 0 && !compareModalOpen && (
        <div className="fixed bottom-14 md:bottom-4 left-4 z-40 bg-[#0F172A] text-white px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-3 text-xs no-print">
          <GitCompareArrows className="w-4 h-4 text-blue-400" />
          <span className="font-medium">Compare ({compareProducts.length}/3)</span>
          <button
            type="button"
            onClick={() => setCompareModalOpen(true)}
            className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 font-semibold"
          >
            View Specs
          </button>
          <button
            type="button"
            onClick={() => setCompareProducts([])}
            aria-label="Clear compare"
            className="text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {compareModalOpen && (
        <CompareModal
          products={compareProducts}
          onClose={() => setCompareModalOpen(false)}
          onRemove={(id) => setCompareProducts((prev) => prev.filter((p) => p.id !== id))}
          onAddToCart={(p) => addToCart(p)}
        />
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed top-20 right-4 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Cookie Consent Notice (PRD §10) */}
      {!cookieConsent && (
        <div className="fixed bottom-14 md:bottom-4 right-4 z-30 max-w-sm bg-white border border-zinc-200 rounded-xl p-3.5 shadow-lg text-xs flex items-center justify-between gap-3 no-print">
          <span className="text-slate-600">
            IS Tech uses essential storage for your shopping cart and session preferences.
          </span>
          <button
            type="button"
            onClick={() => {
              setCookieConsent(true);
              try {
                localStorage.setItem(COOKIE_KEY, '1');
              } catch {
                // ignore
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold shrink-0"
          >
            Accept
          </button>
        </div>
      )}
    </div>
  );
}
