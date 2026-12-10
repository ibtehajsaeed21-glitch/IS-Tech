import {
  DEFAULT_STORE_SETTINGS,
  SEED_CATEGORIES,
  SEED_DELIVERY_ZONES,
  SEED_PRODUCTS,
} from '../../server/seedData';
import type {
  Address,
  CartItem,
  Category,
  Coupon,
  DeliveryZone,
  Order,
  Product,
  ReturnRequest,
  Review,
  StoreSettings,
  UserProfile,
} from '../types';
import { normalizePkPhoneClient } from './format';

const STORAGE_KEY = 'istech_static_store_v1';

interface StaticUserRecord extends UserProfile {
  password: string;
}

interface StaticStoreState {
  categories: Category[];
  products: Product[];
  delivery_zones: DeliveryZone[];
  settings: StoreSettings;
  reviews: Review[];
  coupons: Coupon[];
  orders: Order[];
  returns: ReturnRequest[];
  users: StaticUserRecord[];
  addresses: Record<string, Address[]>;
  wishlists: Record<string, string[]>;
  carts: Record<string, CartItem[]>;
  newsletter: string[];
  sessions: Record<string, string>;
  otps: Record<string, { phone: string; code: string; purpose: string }>;
}

const SYNONYM_MAP: Record<string, string[]> = {
  earpods: ['earbuds', 'airpods', 'tws'],
  earbuds: ['earpods', 'airpods', 'tws'],
  airpods: ['earbuds', 'earpods'],
  powerbank: ['power bank', 'power-bank'],
  'power bank': ['powerbank'],
  handfree: ['earbuds', 'headphones', 'wired'],
  handsfree: ['earbuds', 'headphones', 'wired'],
  cover: ['case', 'cases'],
  case: ['cover', 'covers'],
  protector: ['tempered glass', 'screen'],
  gan: ['charger', 'fast charger'],
  iphone: ['apple', 'magsafe'],
};

function fuzzyMatch(haystackRaw: string, queryRaw: string): number {
  const haystack = haystackRaw.toLowerCase();
  const q = queryRaw.trim().toLowerCase();
  if (!q) return 1;
  if (haystack.includes(q)) return 3;
  const tokens = q.split(/\s+/).filter(Boolean);
  let score = 0;
  for (const tok of tokens) {
    if (haystack.includes(tok)) {
      score += 2;
      continue;
    }
    const alts = SYNONYM_MAP[tok] || [];
    if (alts.some((alt) => haystack.includes(alt))) {
      score += 1.5;
    }
  }
  return score;
}

function buildInitialState(): StaticStoreState {
  const catMap = new Map(SEED_CATEGORIES.map((c) => [c.id, c.name]));
  const now = new Date().toISOString();
  const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString();

  const products: Product[] = SEED_PRODUCTS.map((p) => ({
    ...p,
    category_name: catMap.get(p.category_id),
    images: p.images || [`/assets/images/products/${p.slug}.svg`],
    video_url: '',
    visibility: 'published',
    created_at: now,
  }));

  const reviews: Review[] = [
    {
      id: 'rev-1',
      product_id: 'prod-mx-master-3s',
      user_id: null,
      author_name: 'Bilal Tariq · Lahore',
      rating: 5,
      title: 'Genuine seal and next-day TCS delivery',
      comment: 'Ordered at 1 PM from Lahore and received next morning via TCS. Serial verified on Logitech portal.',
      photo_url: '',
      is_verified_purchase: true,
      status: 'approved',
      admin_reply: 'Thank you Bilal! Glad you are enjoying the MX Master 3S.',
      created_at: daysAgo(9),
    },
    {
      id: 'rev-2',
      product_id: 'prod-soundcore-r50i-nc',
      user_id: null,
      author_name: 'Ayesha Kamran · Islamabad',
      rating: 5,
      title: 'Best ANC under Rs. 7,000',
      comment: 'The phone stand inside the case is genius and noise cancellation cuts out generator hum completely.',
      photo_url: '',
      is_verified_purchase: true,
      status: 'approved',
      admin_reply: '',
      created_at: daysAgo(6),
    },
    {
      id: 'rev-3',
      product_id: 'prod-baseus-20k-65w',
      user_id: null,
      author_name: 'Saad Mehmood · Karachi',
      rating: 5,
      title: 'Charges my MacBook Air effortlessly',
      comment: 'Used COD in Karachi. Real 65W PD output verified on screen.',
      photo_url: '',
      is_verified_purchase: true,
      status: 'approved',
      admin_reply: '',
      created_at: daysAgo(4),
    },
    {
      id: 'rev-4',
      product_id: 'prod-ugreen-gan-65w',
      user_id: null,
      author_name: 'Hamza Siddiqui · Rawalpindi',
      rating: 5,
      title: 'Finally a proper UK 3-pin GaN charger',
      comment: 'No wobble in Pakistani wall sockets. Powers my laptop and S24 together.',
      photo_url: '',
      is_verified_purchase: true,
      status: 'approved',
      admin_reply: '',
      created_at: daysAgo(2),
    },
  ];

  const orders: Order[] = [
    {
      id: 'ord-seed-1',
      order_number: 'IST-2026-1041',
      user_id: null,
      customer_name: 'Zainab Farooq',
      customer_phone: '03014829104',
      customer_email: 'zainab@example.pk',
      address: { province: 'Punjab', city: 'Lahore', area: 'DHA Phase 5', street: 'Street 14', house_no: '42-B', landmark: 'Near Sector K Park', postal_code: '54792' },
      order_notes: 'Call before arrival',
      delivery_method: 'standard',
      delivery_zone: 'Major Metros (Express Eligible)',
      courier_name: 'TCS',
      tracking_number: 'TCS-778920411',
      payment_method: 'cod',
      payment_status: 'paid',
      payment_gateway_ref: '',
      cod_verified: true,
      cod_collected: true,
      status: 'delivered',
      failure_reason: '',
      subtotal_pkr: 24500,
      discount_pkr: 0,
      coupon_code: '',
      delivery_fee_pkr: 0,
      cod_fee_pkr: 100,
      tax_pkr: 0,
      total_pkr: 24600,
      items: [{
        product_id: 'prod-mx-master-3s',
        variant_id: 'v-mx-graphite',
        variant_label: 'Graphite',
        sku: 'IST-MSE-001-GRP',
        name: 'Logitech MX Master 3S Wireless Mouse',
        brand: 'Logitech',
        artwork_key: 'mouse-ergo',
        image: '/assets/images/products/logitech-mx-master-3s-wireless.svg',
        unit_price_pkr: 24500,
        quantity: 1,
      }],
      timeline: [
        { status: 'placed', label: 'Order Placed', timestamp: daysAgo(5) },
        { status: 'confirmed', label: 'Confirmed', timestamp: daysAgo(5) },
        { status: 'packed', label: 'Packed', timestamp: daysAgo(4) },
        { status: 'shipped', label: 'Shipped via TCS (TCS-778920411)', timestamp: daysAgo(4) },
        { status: 'delivered', label: 'Delivered & COD Reconciled', timestamp: daysAgo(3) },
      ],
      internal_notes: 'COD settled with TCS batch #44',
      is_risky: false,
      created_at: daysAgo(5),
      updated_at: daysAgo(3),
    },
    {
      id: 'ord-seed-2',
      order_number: 'IST-2026-1042',
      user_id: null,
      customer_name: 'Usman Raza',
      customer_phone: '03219841205',
      customer_email: 'usman.raza@example.pk',
      address: { province: 'Sindh', city: 'Karachi', area: 'Clifton Block 4', street: 'Khayaban-e-Jami', house_no: 'Apt 8C', landmark: 'Near Boat Basin', postal_code: '75600' },
      order_notes: '',
      delivery_method: 'express',
      delivery_zone: 'Major Metros (Express Eligible)',
      courier_name: 'Leopards',
      tracking_number: 'LEO-9940128',
      payment_method: 'card',
      payment_status: 'paid',
      payment_gateway_ref: 'PF-TXN-884120',
      cod_verified: true,
      cod_collected: false,
      status: 'shipped',
      failure_reason: '',
      subtotal_pkr: 15900,
      discount_pkr: 1590,
      coupon_code: 'ISTECH10',
      delivery_fee_pkr: 450,
      cod_fee_pkr: 0,
      tax_pkr: 0,
      total_pkr: 14760,
      items: [{
        product_id: 'prod-aula-f75',
        variant_id: 'v-f75-glacier',
        variant_label: 'Glacier Blue / White',
        sku: 'IST-KBD-002-BLU',
        name: 'AULA F75 Gasket Wireless Mechanical Keyboard',
        brand: 'AULA',
        artwork_key: 'keyboard-mech',
        image: '/assets/images/products/aula-f75-gasket-mechanical.svg',
        unit_price_pkr: 15900,
        quantity: 1,
      }],
      timeline: [
        { status: 'placed', label: 'Order Placed', timestamp: daysAgo(2) },
        { status: 'confirmed', label: 'Card Payment Verified & Confirmed', timestamp: daysAgo(2) },
        { status: 'packed', label: 'Packed', timestamp: daysAgo(1) },
        { status: 'shipped', label: 'Shipped via Leopards (LEO-9940128)', timestamp: daysAgo(1) },
      ],
      internal_notes: '',
      is_risky: false,
      created_at: daysAgo(2),
      updated_at: daysAgo(1),
    },
    {
      id: 'ord-seed-3',
      order_number: 'IST-2026-1043',
      user_id: null,
      customer_name: 'Fahad Malik',
      customer_phone: '03335190234',
      customer_email: 'fahad.m@example.pk',
      address: { province: 'ICT', city: 'Islamabad', area: 'F-10/3', street: 'Street 22', house_no: '19', landmark: 'F-10 Markaz', postal_code: '44000' },
      order_notes: 'Evening delivery preferred',
      delivery_method: 'standard',
      delivery_zone: 'Major Metros (Express Eligible)',
      courier_name: '',
      tracking_number: '',
      payment_method: 'cod',
      payment_status: 'pending',
      payment_gateway_ref: '',
      cod_verified: true,
      cod_collected: false,
      status: 'placed',
      failure_reason: '',
      subtotal_pkr: 13900,
      discount_pkr: 0,
      coupon_code: '',
      delivery_fee_pkr: 0,
      cod_fee_pkr: 100,
      tax_pkr: 0,
      total_pkr: 14000,
      items: [{
        product_id: 'prod-soundcore-r50i-nc',
        variant_id: 'v-r50i-blk',
        variant_label: 'Matte Black',
        sku: 'IST-EAR-002-BLK',
        name: 'Anker Soundcore R50i NC True Wireless Earbuds',
        brand: 'Anker',
        artwork_key: 'earbuds-tws',
        image: '/assets/images/products/anker-soundcore-r50i-nc.svg',
        unit_price_pkr: 6950,
        quantity: 2,
      }],
      timeline: [{ status: 'placed', label: 'Order Placed (COD OTP Verified)', timestamp: daysAgo(0) }],
      internal_notes: 'Ready for staff confirmation',
      is_risky: false,
      created_at: daysAgo(0),
      updated_at: daysAgo(0),
    },
  ];

  const coupons: Coupon[] = [
    { id: 'cpn-1', code: 'ISTECH10', type: 'percent', value: 10, min_cart_pkr: 3000, max_uses: 500, used_count: 12, first_order_only: false, category_id: '', expires_at: '2027-12-31', is_active: true },
    { id: 'cpn-2', code: 'WELCOME500', type: 'fixed', value: 500, min_cart_pkr: 2500, max_uses: 500, used_count: 8, first_order_only: true, category_id: '', expires_at: '2027-12-31', is_active: true },
    { id: 'cpn-3', code: 'CREATOR1500', type: 'fixed', value: 1500, min_cart_pkr: 15000, max_uses: 100, used_count: 2, first_order_only: false, category_id: 'cat-gopro', expires_at: '2027-12-31', is_active: true },
  ];

  return {
    categories: SEED_CATEGORIES,
    products,
    delivery_zones: SEED_DELIVERY_ZONES,
    settings: DEFAULT_STORE_SETTINGS,
    reviews,
    coupons,
    orders,
    returns: [],
    users: [],
    addresses: {},
    wishlists: {},
    carts: {},
    newsletter: [],
    sessions: {},
    otps: {},
  };
}

function loadState(): StaticStoreState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as StaticStoreState;
    }
  } catch {
    // ignore corrupted storage
  }
  const init = buildInitialState();
  saveState(init);
  return init;
}

function saveState(state: StaticStoreState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function parseBody(init?: RequestInit): Record<string, unknown> {
  if (!init?.body || typeof init.body !== 'string') return {};
  try {
    return JSON.parse(init.body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function getAuthToken(init?: RequestInit): string {
  const headers = init?.headers as Record<string, string> | undefined;
  const auth = headers?.Authorization || headers?.authorization || '';
  return auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
}

function calcDelivery(state: StaticStoreState, cityRaw: string, subtotalAfterDiscount: number, items: CartItem[]) {
  const city = cityRaw.trim().toLowerCase();
  const zone = state.delivery_zones.find((z) => z.cities.some((c) => c.toLowerCase() === city));
  if (!zone) {
    return { serviceable: false, standardFeePkr: 0, expressFeePkr: 0, freeShippingApplied: false };
  }
  const allFree = items.length > 0 && items.every((it) => Boolean(it.free_shipping));
  const qualifies = allFree || subtotalAfterDiscount >= state.settings.free_delivery_threshold_pkr;
  return {
    serviceable: true,
    zone,
    standardFeePkr: qualifies ? 0 : zone.standard_fee_pkr,
    expressFeePkr: zone.express_enabled ? zone.express_fee_pkr : 0,
    freeShippingApplied: qualifies,
  };
}

async function handleStaticApi(urlStr: string, init?: RequestInit): Promise<Response> {
  const url = new URL(urlStr, window.location.origin);
  const path = url.pathname;
  const method = (init?.method || 'GET').toUpperCase();
  const body = parseBody(init);
  const state = loadState();
  const token = getAuthToken(init);
  const userId = token ? state.sessions[token] : undefined;
  const currentUser = userId ? state.users.find((u) => u.id === userId) : undefined;

  // Storefront
  if (path === '/api/storefront' && method === 'GET') {
    return jsonRes({
      categories: state.categories.filter((c) => c.is_visible).sort((a, b) => a.sort_order - b.sort_order),
      settings: state.settings,
      delivery_zones: state.delivery_zones,
      featured_reviews: state.reviews.filter((r) => r.status === 'approved').slice(0, 6),
    });
  }

  // Products list & filter
  if (path === '/api/products' && method === 'GET') {
    const sp = url.searchParams;
    const q = (sp.get('q') || '').trim();
    const category = (sp.get('category') || '').trim();
    const subCategory = (sp.get('sub_category') || '').trim();
    const brand = (sp.get('brand') || '').trim();
    const minPrice = Number(sp.get('min_price') || 0);
    const maxPrice = Number(sp.get('max_price') || 0);
    const inStock = sp.get('in_stock') === 'true';
    const onSale = sp.get('on_sale') === 'true';
    const minRating = Number(sp.get('min_rating') || 0);
    const sort = sp.get('sort') || 'relevance';
    const connectivity = (sp.get('connectivity') || '').trim().toLowerCase();
    const phoneBrand = (sp.get('phone_brand') || '').trim().toLowerCase();
    const noiseCancel = sp.get('noise_cancellation') === 'true';
    const gamingOnly = sp.get('gaming') === 'true';
    const minMah = Number(sp.get('min_mah') || 0);
    const minWatt = Number(sp.get('min_watt') || 0);

    const published = state.products.filter((p) => p.visibility === 'published');
    let scored = published.map((p) => ({
      p,
      score: q
        ? fuzzyMatch(
            [p.name, p.brand, p.category_name || '', p.sub_category, p.short_desc, p.sku, p.tags.join(' ')].join(' '),
            q
          )
        : 1,
    }));
    if (q) scored = scored.filter((x) => x.score > 0);

    let list = scored.map((x) => x.p);
    if (category && category !== 'all') {
      list = list.filter((p) => p.category_id === category || p.category_name?.toLowerCase() === category.toLowerCase());
    }
    if (subCategory) list = list.filter((p) => p.sub_category.toLowerCase() === subCategory.toLowerCase());
    if (brand) {
      const bList = brand.split(',').map((b) => b.trim().toLowerCase());
      list = list.filter((p) => bList.includes(p.brand.toLowerCase()));
    }
    if (minPrice > 0) list = list.filter((p) => p.price_pkr >= minPrice);
    if (maxPrice > 0) list = list.filter((p) => p.price_pkr <= maxPrice);
    if (inStock) list = list.filter((p) => p.stock_qty > 0 || p.allow_backorder);
    if (onSale) list = list.filter((p) => p.compare_at_pkr > p.price_pkr || p.is_deal);
    if (minRating > 0) list = list.filter((p) => p.rating_avg >= minRating);
    if (connectivity) list = list.filter((p) => String(p.attributes.connectivity || '').toLowerCase().includes(connectivity));
    if (phoneBrand) {
      list = list.filter(
        (p) =>
          String(p.attributes.phone_brand || '').toLowerCase().includes(phoneBrand) ||
          p.variants.some((v) => v.label.toLowerCase().includes(phoneBrand))
      );
    }
    if (noiseCancel) list = list.filter((p) => Boolean(p.attributes.noise_cancellation));
    if (gamingOnly) list = list.filter((p) => Boolean(p.attributes.gaming) || p.sub_category.toLowerCase().includes('gaming'));
    if (minMah > 0) list = list.filter((p) => Number(p.attributes.capacity_mah || 0) >= minMah);
    if (minWatt > 0) list = list.filter((p) => Number(p.attributes.wattage || 0) >= minWatt);

    if (sort === 'price_asc') list.sort((a, b) => a.price_pkr - b.price_pkr);
    else if (sort === 'price_desc') list.sort((a, b) => b.price_pkr - a.price_pkr);
    else if (sort === 'newest') list.sort((a, b) => Number(b.is_new_arrival) - Number(a.is_new_arrival));
    else if (sort === 'best_selling') list.sort((a, b) => b.sales_count - a.sales_count);
    else if (sort === 'top_rated') list.sort((a, b) => b.rating_avg - a.rating_avg);
    else list.sort((a, b) => (a.is_featured === b.is_featured ? b.sales_count - a.sales_count : a.is_featured ? -1 : 1));

    const available_brands = Array.from(new Set(published.map((p) => p.brand))).sort();
    return jsonRes({ products: list, total: list.length, available_brands });
  }

  // Search suggestions
  if (path === '/api/search/suggest' && method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 2) return jsonRes({ products: [], categories: [], brands: [] });
    const cats = state.categories
      .filter((c) => c.is_visible && fuzzyMatch(`${c.name} ${c.sub_categories.join(' ')}`, q) > 0)
      .slice(0, 4);
    const prods = state.products
      .filter((p) => p.visibility === 'published')
      .map((p) => ({ p, score: fuzzyMatch(`${p.name} ${p.brand} ${p.sub_category} ${p.tags.join(' ')}`, q) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((x) => ({
        id: x.p.id,
        slug: x.p.slug,
        name: x.p.name,
        brand: x.p.brand,
        price_pkr: x.p.price_pkr,
        artwork_key: x.p.artwork_key,
        images: x.p.images,
      }));
    const brands = Array.from(new Set(state.products.map((p) => p.brand)))
      .filter((b) => fuzzyMatch(b, q) > 0)
      .slice(0, 4);
    return jsonRes({ products: prods, categories: cats, brands });
  }

  // Product detail or review submission
  if (path.startsWith('/api/products/')) {
    const rest = path.slice('/api/products/'.length);
    if (rest.endsWith('/reviews') && method === 'POST') {
      const prodId = decodeURIComponent(rest.replace(/\/reviews$/, ''));
      const prod = state.products.find((p) => p.id === prodId);
      if (!prod) return jsonRes({ error: 'Product not found' }, 404);
      const rev: Review = {
        id: `rev-${Date.now()}`,
        product_id: prod.id,
        user_id: currentUser?.id || null,
        author_name: String(body.author_name || 'Verified Customer'),
        rating: Math.min(5, Math.max(1, Number(body.rating || 5))),
        title: String(body.title || ''),
        comment: String(body.comment || ''),
        photo_url: String(body.photo_url || ''),
        is_verified_purchase: Boolean(currentUser),
        status: 'approved',
        admin_reply: '',
        created_at: new Date().toISOString(),
      };
      state.reviews.unshift(rev);
      const prodRevs = state.reviews.filter((r) => r.product_id === prod.id && r.status === 'approved');
      prod.review_count = prodRevs.length;
      prod.rating_avg = prodRevs.reduce((s, r) => s + r.rating, 0) / Math.max(1, prodRevs.length);
      saveState(state);
      return jsonRes({ review: rev });
    }

    const idOrSlug = decodeURIComponent(rest);
    const product = state.products.find((p) => p.id === idOrSlug || p.slug === idOrSlug);
    if (!product) return jsonRes({ error: 'Product not found' }, 404);
    const reviews = state.reviews.filter((r) => r.product_id === product.id && r.status === 'approved');
    const related = state.products.filter((p) => p.id !== product.id && p.category_id === product.category_id).slice(0, 4);
    const fbt = state.products
      .filter((p) => p.id !== product.id && p.category_id !== product.category_id)
      .sort((a, b) => b.sales_count - a.sales_count)
      .slice(0, 2);
    return jsonRes({ product, reviews, related, frequently_bought_together: fbt });
  }

  if (path === '/api/analytics/event' && method === 'POST') {
    return jsonRes({ ok: true });
  }

  if (path === '/api/newsletter' && method === 'POST') {
    const contact = String(body.contact || '').trim();
    if (contact.length < 5) return jsonRes({ error: 'Please enter a valid email or WhatsApp number.' }, 400);
    if (!state.newsletter.includes(contact)) state.newsletter.push(contact);
    saveState(state);
    return jsonRes({ ok: true, message: 'Subscribed to IS Tech drops and deal alerts.' });
  }

  if (path === '/api/delivery/estimate' && method === 'POST') {
    const city = String(body.city || '');
    const sub = Number(body.subtotal_after_discount || 0);
    const items = Array.isArray(body.items) ? (body.items as CartItem[]) : [];
    return jsonRes(calcDelivery(state, city, sub, items));
  }

  if (path === '/api/coupons/validate' && method === 'POST') {
    const code = String(body.code || '').trim().toUpperCase();
    const items = Array.isArray(body.items) ? (body.items as CartItem[]) : [];
    const cpn = state.coupons.find((c) => c.code.toUpperCase() === code && c.is_active);
    if (!cpn) return jsonRes({ error: 'Coupon code not recognized.' }, 404);
    const totalSubtotal = items.reduce((s, it) => s + it.unit_price_pkr * it.quantity, 0);
    if (totalSubtotal < cpn.min_cart_pkr) {
      return jsonRes({ error: `Minimum order of Rs. ${cpn.min_cart_pkr.toLocaleString('en-PK')} required for ${cpn.code}.` }, 400);
    }
    const discount_pkr = cpn.type === 'percent' ? Math.round((totalSubtotal * cpn.value) / 100) : Math.min(totalSubtotal, cpn.value);
    return jsonRes({
      coupon: cpn,
      discount_pkr,
      message: `Applied ${cpn.code}: saved Rs. ${discount_pkr.toLocaleString('en-PK')}`,
    });
  }

  // OTP & Auth
  if (path === '/api/auth/otp/request' && method === 'POST') {
    const phone = normalizePkPhoneClient(String(body.phone || ''));
    const purpose = String(body.purpose || 'login');
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const challengeId = `otp-${Date.now()}`;
    state.otps[challengeId] = { phone, code, purpose };
    saveState(state);
    return jsonRes({ challengeId, phone, expiresInSeconds: 300, devPreviewCode: code, message: `OTP sent to ${phone}` });
  }

  if (path === '/api/auth/otp/verify' && method === 'POST') {
    const challengeId = String(body.challengeId || '');
    const code = String(body.code || '').trim();
    const ch = state.otps[challengeId];
    if (!ch || ch.code !== code) return jsonRes({ error: 'Incorrect or expired OTP code.' }, 400);
    if (ch.purpose === 'cod_confirm') {
      return jsonRes({ verified: true, verificationToken: challengeId, phone: ch.phone });
    }
    let usr = state.users.find((u) => u.phone === ch.phone);
    if (!usr) {
      usr = {
        id: `usr-${Date.now()}`,
        name: `Customer ${ch.phone.slice(-4)}`,
        email: '',
        phone: ch.phone,
        password: '',
        role: 'customer',
        is_blocked: false,
        is_cod_flagged: false,
        created_at: new Date().toISOString(),
      };
      state.users.push(usr);
    }
    const tok = `tok-${Date.now()}`;
    state.sessions[tok] = usr.id;
    delete state.otps[challengeId];
    saveState(state);
    return jsonRes({ token: tok, user: usr });
  }

  if (path === '/api/auth/register' && method === 'POST') {
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = body.phone ? normalizePkPhoneClient(String(body.phone)) : '';
    const password = String(body.password || '');
    if (!name || password.length < 6 || (!email && !phone)) {
      return jsonRes({ error: 'Name, email or Pakistani mobile number, and 6+ char password required.' }, 400);
    }
    const usr: StaticUserRecord = {
      id: `usr-${Date.now()}`,
      name,
      email,
      phone,
      password,
      role: 'customer',
      is_blocked: false,
      is_cod_flagged: false,
      created_at: new Date().toISOString(),
    };
    state.users.push(usr);
    const tok = `tok-${Date.now()}`;
    state.sessions[tok] = usr.id;
    saveState(state);
    return jsonRes({ token: tok, user: usr });
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const id = String(body.identifier || '').trim().toLowerCase();
    const password = String(body.password || '');
    const usr = state.users.find((u) => (u.email.toLowerCase() === id || u.phone === normalizePkPhoneClient(id)) && u.password === password);
    if (!usr) return jsonRes({ error: 'Invalid credentials.' }, 401);
    const tok = `tok-${Date.now()}`;
    state.sessions[tok] = usr.id;
    saveState(state);
    return jsonRes({ token: tok, user: usr });
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    if (token) {
      delete state.sessions[token];
      saveState(state);
    }
    return jsonRes({ ok: true });
  }

  if (path === '/api/auth/me' && method === 'GET') {
    if (!currentUser) return jsonRes({ error: 'Authentication required' }, 401);
    return jsonRes({
      user: currentUser,
      addresses: state.addresses[currentUser.id] || [],
      wishlist: (state.wishlists[currentUser.id] || []).map((pid) => ({ product_id: pid })),
      cart: state.carts[currentUser.id] || [],
    });
  }

  if (path === '/api/cart' && method === 'PUT') {
    if (currentUser) {
      state.carts[currentUser.id] = Array.isArray(body.items) ? (body.items as CartItem[]) : [];
      saveState(state);
    }
    return jsonRes({ ok: true });
  }

  if (path === '/api/cart/merge' && method === 'POST') {
    const guestItems = Array.isArray(body.guest_items) ? (body.guest_items as CartItem[]) : [];
    if (currentUser) {
      const existing = state.carts[currentUser.id] || [];
      const merged = [...existing];
      for (const it of guestItems) {
        if (!merged.some((x) => x.product_id === it.product_id && x.variant_id === it.variant_id)) {
          merged.push(it);
        }
      }
      state.carts[currentUser.id] = merged;
      saveState(state);
      return jsonRes({ items: merged, alerts: [] });
    }
    return jsonRes({ items: guestItems, alerts: [] });
  }

  if (path === '/api/wishlist/toggle' && method === 'POST') {
    if (!currentUser) return jsonRes({ error: 'Authentication required' }, 401);
    const pid = String(body.product_id || '');
    const list = state.wishlists[currentUser.id] || [];
    const saved = !list.includes(pid);
    state.wishlists[currentUser.id] = saved ? [...list, pid] : list.filter((x) => x !== pid);
    saveState(state);
    return jsonRes({ saved });
  }

  if (path === '/api/addresses' && method === 'POST') {
    if (!currentUser) return jsonRes({ error: 'Authentication required' }, 401);
    const next: Address = {
      id: `adr-${Date.now()}`,
      label: (body.label as 'Home' | 'Office') || 'Home',
      full_name: String(body.full_name || ''),
      phone: normalizePkPhoneClient(String(body.phone || '')),
      province: String(body.province || 'Punjab'),
      city: String(body.city || 'Lahore'),
      area: String(body.area || ''),
      street: String(body.street || ''),
      house_no: String(body.house_no || ''),
      landmark: String(body.landmark || ''),
      postal_code: String(body.postal_code || ''),
      is_default: Boolean(body.is_default),
    };
    const list = state.addresses[currentUser.id] || [];
    state.addresses[currentUser.id] = [...list, next];
    saveState(state);
    return jsonRes({ addresses: state.addresses[currentUser.id] });
  }

  // Orders: create, track, my, cancel, returns, payment
  if (path === '/api/orders' && method === 'POST') {
    const reqItems = Array.isArray(body.items) ? (body.items as CartItem[]) : [];
    const address = (body.address || {}) as Order['address'];
    const deliveryMethod = body.delivery_method === 'express' ? 'express' : 'standard';
    const paymentMethod = body.payment_method === 'card' ? 'card' : 'cod';
    const subtotal = reqItems.reduce((s, it) => s + it.unit_price_pkr * it.quantity, 0);
    const couponCode = String(body.coupon_code || '').trim().toUpperCase();
    const cpn = state.coupons.find((c) => c.code.toUpperCase() === couponCode && c.is_active);
    const discountPkr = cpn ? (cpn.type === 'percent' ? Math.round((subtotal * cpn.value) / 100) : Math.min(subtotal, cpn.value)) : 0;
    const afterDiscount = Math.max(0, subtotal - discountPkr);
    const del = calcDelivery(state, address.city || 'Lahore', afterDiscount, reqItems);
    const deliveryFee = deliveryMethod === 'express' ? del.expressFeePkr : del.standardFeePkr;
    const codFee = paymentMethod === 'cod' ? state.settings.cod_fee_pkr : 0;
    const total = afterDiscount + deliveryFee + codFee;
    const now = new Date().toISOString();
    const orderNum = `IST-${new Date().getFullYear()}-${1050 + state.orders.length}`;
    const order: Order = {
      id: `ord-${Date.now()}`,
      order_number: orderNum,
      user_id: currentUser?.id || null,
      customer_name: String(body.customer_name || ''),
      customer_phone: normalizePkPhoneClient(String(body.customer_phone || '')),
      customer_email: String(body.customer_email || ''),
      address,
      order_notes: String(body.order_notes || ''),
      delivery_method: deliveryMethod,
      delivery_zone: del.zone?.zone_name || 'Standard Zone',
      courier_name: '',
      tracking_number: '',
      payment_method: paymentMethod,
      payment_status: 'pending',
      payment_gateway_ref: '',
      cod_verified: paymentMethod === 'cod',
      cod_collected: false,
      status: 'placed',
      failure_reason: '',
      subtotal_pkr: subtotal,
      discount_pkr: discountPkr,
      coupon_code: cpn?.code || '',
      delivery_fee_pkr: deliveryFee,
      cod_fee_pkr: codFee,
      tax_pkr: 0,
      total_pkr: total,
      items: reqItems,
      timeline: [{ status: 'placed', label: 'Order Placed', timestamp: now }],
      internal_notes: '',
      is_risky: false,
      created_at: now,
      updated_at: now,
    };
    state.orders.unshift(order);
    saveState(state);
    return jsonRes({
      order,
      estimated_days: deliveryMethod === 'express' ? del.zone?.express_days || '1–2 business days' : del.zone?.standard_days || '2–4 business days',
    });
  }

  if (path === '/api/payments/gateway-process' && method === 'POST') {
    const orderId = String(body.order_id || '');
    const outcome = String(body.outcome || 'success');
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return jsonRes({ error: 'Order not found' }, 404);
    const now = new Date().toISOString();
    if (outcome === 'success') {
      order.payment_status = 'paid';
      order.status = 'confirmed';
      order.payment_gateway_ref = `PF-TXN-${Math.floor(100000 + Math.random() * 900000)}`;
      order.timeline.push({ status: 'confirmed', label: 'Card Payment Verified & Confirmed', timestamp: now });
    } else if (outcome === 'failed') {
      order.payment_status = 'failed';
    }
    order.updated_at = now;
    saveState(state);
    return jsonRes({ order });
  }

  if (path === '/api/orders/track' && method === 'POST') {
    const num = String(body.order_number || '').trim().toUpperCase();
    const ph = normalizePkPhoneClient(String(body.phone || ''));
    const ord = state.orders.find(
      (o) => o.order_number.toUpperCase() === num && (o.customer_phone === ph || Boolean(currentUser && o.user_id === currentUser.id))
    );
    if (!ord) return jsonRes({ error: 'Order not found. Check your order number and Pakistani mobile number.' }, 404);
    const returns = state.returns.filter((r) => r.order_id === ord.id);
    return jsonRes({ order: ord, returns });
  }

  if (path === '/api/orders/my' && method === 'GET') {
    if (!currentUser) return jsonRes({ orders: [] });
    return jsonRes({
      orders: state.orders.filter((o) => o.user_id === currentUser.id || o.customer_phone === currentUser.phone),
    });
  }

  if (path.startsWith('/api/orders/') && path.endsWith('/cancel') && method === 'POST') {
    const orderId = path.split('/')[3];
    const ord = state.orders.find((o) => o.id === orderId);
    if (!ord) return jsonRes({ error: 'Order not found' }, 404);
    if (!['placed', 'confirmed'].includes(ord.status)) {
      return jsonRes({ error: 'Order can only be cancelled before packing.' }, 400);
    }
    ord.status = 'cancelled';
    ord.updated_at = new Date().toISOString();
    ord.timeline.push({ status: 'cancelled', label: 'Cancelled by Customer', timestamp: ord.updated_at });
    saveState(state);
    return jsonRes({ order: ord });
  }

  if (path.startsWith('/api/orders/') && path.endsWith('/returns') && method === 'POST') {
    const orderId = path.split('/')[3];
    const ord = state.orders.find((o) => o.id === orderId);
    if (!ord) return jsonRes({ error: 'Order not found' }, 404);
    const ret: ReturnRequest = {
      id: `ret-${Date.now()}`,
      order_id: ord.id,
      order_number: ord.order_number,
      user_id: currentUser?.id || null,
      customer_phone: ord.customer_phone,
      items: ord.items,
      reason: String(body.reason || ''),
      outcome_requested: (body.outcome_requested as ReturnRequest['outcome_requested']) || 'replacement',
      photo_data: String(body.photo_data || ''),
      status: 'requested',
      restocked: false,
      admin_notes: '',
      created_at: new Date().toISOString(),
    };
    state.returns.unshift(ret);
    saveState(state);
    return jsonRes({ return_request: ret });
  }

  // Admin read-only/demo fallback when hosted statically
  if (path === '/api/admin/auth-status') {
    return jsonRes({ envPasscodeConfigured: false, ownerClaimed: state.users.some((u) => u.role === 'owner') });
  }

  return jsonRes({ error: 'Backend API endpoint requires the Node server runtime.' }, 501);
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const nativeFetch = globalThis.fetch.bind(globalThis);
  const urlStr = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
  const parsed = new URL(urlStr, window.location.origin);

  if (!parsed.pathname.startsWith('/api/')) {
    return nativeFetch(input, init);
  }

  try {
    const res = await nativeFetch(input, init);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    // If Express is running it returns application/json (even on 4xx errors).
    // Only fall back when static hosting (Netlify) returns HTML or a non-JSON 404/405.
    if (!ct.includes('application/json') && (ct.includes('text/html') || res.status === 404 || res.status === 405 || !res.ok)) {
      return handleStaticApi(urlStr, init);
    }
    return res;
  } catch {
    return handleStaticApi(urlStr, init);
  }
}

export function installStaticApiFallback() {
  if (typeof window === 'undefined') return;
  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (desc && !desc.configurable) return;
    Object.defineProperty(window, 'fetch', {
      value: apiFetch,
      writable: true,
      configurable: true,
    });
  } catch {
    // Window.fetch is non-configurable or getter-only in this runtime; apiFetch handles API calls directly.
  }
}

