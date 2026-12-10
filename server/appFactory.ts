import crypto from 'node:crypto';
import express, { type Express, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import type {
  CartItem,
  DeliveryZone,
  Order,
  OrderStatus,
  Product,
  StoreSettings,
  UserProfile,
  UserRole,
} from '../src/types.ts';
import {
  createSignedOtpChallenge,
  createSignedSessionToken,
  hashPasswordScrypt,
  verifyCodVerificationToken,
  verifyPasswordScrypt,
  verifySignedOtpChallenge,
  verifySignedSessionToken,
} from './authTokens.ts';
import type { DataStore, StoredUserRecord } from './store.ts';
import {
  hasAdminPermission,
  isStaffRole,
  matchesFuzzySearch,
  newId,
  normalizePkPhone,
  slugify,
} from './utils.ts';

interface AuthRequest extends Request {
  user?: UserProfile;
  authToken?: string;
}

const WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex');
const otpRateMap = new Map<string, number>();

function asyncRoute(fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<void> | void): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as AuthRequest, res, next)).catch(next);
  };
}

function toPublicUser(u: StoredUserRecord): UserProfile {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    is_blocked: u.is_blocked,
    is_cod_flagged: u.is_cod_flagged,
    notes: u.notes,
    created_at: u.created_at,
  };
}

function signWebhookPayload(payload: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(payload).digest('hex');
}

function validateSafeUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/assets/') && !url.includes('..')) {
    return true;
  }
  if (url.startsWith('data:image/')) {
    return url.length < 1_500_000;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function calculateDeliveryForCity(
  city: string,
  subtotalAfterDiscount: number,
  items: { free_shipping?: boolean; weight_grams?: number; quantity: number }[],
  settings: StoreSettings,
  zones: DeliveryZone[]
): {
  serviceable: boolean;
  zone?: DeliveryZone;
  standardFeePkr: number;
  expressFeePkr: number;
  freeShippingApplied: boolean;
  freeDeliveryThresholdPkr: number;
} {
  const cityLower = city.trim().toLowerCase();
  const matched = zones.find((z) => z.cities.some((c) => c.toLowerCase() === cityLower));

  if (!matched) {
    return {
      serviceable: false,
      standardFeePkr: 0,
      expressFeePkr: 0,
      freeShippingApplied: false,
      freeDeliveryThresholdPkr: settings.free_delivery_threshold_pkr,
    };
  }

  const allFree = items.length > 0 && items.every((it) => it.free_shipping);
  const thresholdMet = subtotalAfterDiscount >= settings.free_delivery_threshold_pkr;
  const totalWeightKg = items.reduce((sum, it) => sum + (it.weight_grams || 200) * it.quantity, 0) / 1000;
  const weightSurcharge = totalWeightKg > 2 ? Math.ceil(totalWeightKg - 2) * 80 : 0;

  const freeShippingApplied = thresholdMet || allFree;
  const standardFeePkr = freeShippingApplied ? 0 : matched.standard_fee_pkr + weightSurcharge;
  const expressFeePkr = matched.express_enabled ? matched.express_fee_pkr + weightSurcharge : 0;

  return {
    serviceable: true,
    zone: matched,
    standardFeePkr,
    expressFeePkr,
    freeShippingApplied,
    freeDeliveryThresholdPkr: settings.free_delivery_threshold_pkr,
  };
}

export function createApiApp(getStore: () => Promise<DataStore> | DataStore): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Normalize Netlify Functions base path so both Express (/api/*) and Netlify (/.netlify/functions/api/*) route identically
  app.use((req, _res, next) => {
    if (req.url.startsWith('/.netlify/functions/api')) {
      const rest = req.url.slice('/.netlify/functions/api'.length) || '/';
      if (rest.startsWith('/sitemap.xml') || rest.startsWith('/api/') || rest === '/api') {
        req.url = rest;
      } else if (rest === '/' || rest.startsWith('?')) {
        req.url = `/api${rest === '/' ? '' : rest}`;
      } else {
        req.url = `/api${rest.startsWith('/') ? '' : '/'}${rest}`;
      }
    }
    next();
  });

  async function resolveBearerUser(req: Request): Promise<{ user: UserProfile; token: string } | null> {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return null;
    const token = auth.slice(7).trim();
    if (!token) return null;
    const claims = verifySignedSessionToken(token);
    if (!claims) return null;
    const store = await getStore();
    const record = await store.getUserById(claims.sub);
    if (!record || record.is_blocked) return null;
    return { user: toPublicUser(record), token };
  }

  const attachOptionalUser = asyncRoute(async (req, _res, next) => {
    try {
      const found = await resolveBearerUser(req);
      if (found) {
        req.user = found.user;
        req.authToken = found.token;
      }
    } catch {
      // ignore invalid/unavailable store on optional user lookup; route will handle if needed
    }
    next();
  });

  const requireAuth = asyncRoute(async (req, res, next) => {
    const found = await resolveBearerUser(req);
    if (!found) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    req.user = found.user;
    req.authToken = found.token;
    next();
  });

  function requireAdminScope(scope: string): RequestHandler {
    return asyncRoute(async (req, res, next) => {
      const found = await resolveBearerUser(req);
      if (!found) {
        res.status(401).json({ error: 'Admin sign-in required' });
        return;
      }
      if (!isStaffRole(found.user.role) || !hasAdminPermission(found.user.role, scope)) {
        res.status(403).json({ error: 'Insufficient role permissions for this action' });
        return;
      }
      req.user = found.user;
      req.authToken = found.token;
      next();
    });
  }

  // XML Sitemap for SEO (PRD §10)
  app.get(
    '/sitemap.xml',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
      const [products, categories] = await Promise.all([
        store.getProducts({ publishedOnly: true }),
        store.getCategories(true),
      ]);
      const urls = [
        `${baseUrl}/`,
        `${baseUrl}/catalog`,
        `${baseUrl}/track`,
        ...categories.map((c) => `${baseUrl}/category/${c.slug}`),
        ...products.map((p) => `${baseUrl}/product/${p.slug}`),
      ];
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((u) => `  <url><loc>${u}</loc></url>`)
        .join('\n')}\n</urlset>`;
      res.type('application/xml').send(xml);
    })
  );

  app.use('/api', attachOptionalUser);

  // Health & Database Diagnostics
  app.get(
    '/api/health',
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      const status = await store.healthCheck();
      res.status(status.ok ? 200 : 503).json(status);
    })
  );

  // =========================================================================
  // 1. PUBLIC STOREFRONT, CATALOG & SEARCH
  // =========================================================================
  app.get(
    '/api/storefront',
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      const [categories, settings, delivery_zones, reviews] = await Promise.all([
        store.getCategories(true),
        store.getStoreSettings(),
        store.getDeliveryZones(),
        store.getReviews({ approvedOnly: true }),
      ]);
      res.json({
        categories,
        settings,
        delivery_zones,
        featured_reviews: reviews.slice(0, 6),
        backend: store.backendName,
      });
    })
  );

  app.get(
    '/api/products',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const q = String(req.query.q || '').trim();
      const category = String(req.query.category || '').trim();
      const subCategory = String(req.query.sub_category || '').trim();
      const brand = String(req.query.brand || '').trim();
      const minPrice = Number(req.query.min_price || 0);
      const maxPrice = Number(req.query.max_price || 0);
      const inStock = req.query.in_stock === 'true';
      const onSale = req.query.on_sale === 'true';
      const minRating = Number(req.query.min_rating || 0);
      const sort = String(req.query.sort || 'relevance');
      const connectivity = String(req.query.connectivity || '').trim().toLowerCase();
      const phoneBrand = String(req.query.phone_brand || '').trim().toLowerCase();
      const noiseCancel = req.query.noise_cancellation === 'true';
      const gamingOnly = req.query.gaming === 'true';
      const minMah = Number(req.query.min_mah || 0);
      const minWatt = Number(req.query.min_watt || 0);

      const rows = await store.getProducts({ publishedOnly: true });

      let filtered = rows.map((p) => {
        let searchScore = 1;
        if (q) {
          const haystack = [
            p.name,
            p.brand,
            p.category_name || '',
            p.sub_category,
            p.short_desc,
            p.sku,
            p.tags.join(' '),
            JSON.stringify(p.attributes),
          ].join(' ');
          searchScore = matchesFuzzySearch(haystack, q);
        }
        return { product: p, searchScore };
      });

      if (q) {
        filtered = filtered.filter((item) => item.searchScore > 0);
      }

      let list = filtered.map((item) => item.product);

      if (category && category !== 'all') {
        list = list.filter((p) => p.category_id === category || p.category_name?.toLowerCase() === category.toLowerCase());
      }
      if (subCategory) {
        list = list.filter((p) => p.sub_category.toLowerCase() === subCategory.toLowerCase());
      }
      if (brand) {
        const bList = brand.split(',').map((b) => b.trim().toLowerCase());
        list = list.filter((p) => bList.includes(p.brand.toLowerCase()));
      }
      if (minPrice > 0) list = list.filter((p) => p.price_pkr >= minPrice);
      if (maxPrice > 0) list = list.filter((p) => p.price_pkr <= maxPrice);
      if (inStock) list = list.filter((p) => p.stock_qty > 0 || p.allow_backorder);
      if (onSale) list = list.filter((p) => p.compare_at_pkr > p.price_pkr || p.is_deal);
      if (minRating > 0) list = list.filter((p) => p.rating_avg >= minRating);
      if (connectivity) {
        list = list.filter((p) => String(p.attributes.connectivity || '').toLowerCase().includes(connectivity));
      }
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

      if (sort === 'price_asc') {
        list.sort((a, b) => a.price_pkr - b.price_pkr);
      } else if (sort === 'price_desc') {
        list.sort((a, b) => b.price_pkr - a.price_pkr);
      } else if (sort === 'newest') {
        list.sort((a, b) => (a.is_new_arrival === b.is_new_arrival ? 0 : a.is_new_arrival ? -1 : 1));
      } else if (sort === 'best_selling') {
        list.sort((a, b) => b.sales_count - a.sales_count);
      } else if (sort === 'top_rated') {
        list.sort((a, b) => b.rating_avg - a.rating_avg);
      } else if (q) {
        const scoreMap = new Map(filtered.map((f) => [f.product.id, f.searchScore]));
        list.sort((a, b) => (scoreMap.get(b.id) || 0) - (scoreMap.get(a.id) || 0));
      } else {
        list.sort((a, b) => (a.is_featured === b.is_featured ? b.sales_count - a.sales_count : a.is_featured ? -1 : 1));
      }

      const brands = Array.from(new Set(rows.map((p) => p.brand))).sort();
      res.json({ products: list, total: list.length, available_brands: brands });
    })
  );

  app.get(
    '/api/search/suggest',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const q = String(req.query.q || '').trim();
      if (q.length < 2) {
        res.json({ products: [], categories: [], brands: [] });
        return;
      }

      const [cats, prods] = await Promise.all([
        store.getCategories(true),
        store.getProducts({ publishedOnly: true }),
      ]);

      const matchedCats = cats
        .filter((c) => matchesFuzzySearch(`${c.name} ${c.sub_categories.join(' ')}`, q) > 0)
        .slice(0, 4);

      const scoredProds = prods
        .map((p) => ({
          p,
          score: matchesFuzzySearch(`${p.name} ${p.brand} ${p.sub_category} ${p.tags.join(' ')}`, q),
        }))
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

      const brands = Array.from(new Set(prods.map((p) => p.brand)))
        .filter((b) => matchesFuzzySearch(b, q) > 0)
        .slice(0, 4);

      res.json({ products: scoredProds, categories: matchedCats, brands });
    })
  );

  app.get(
    '/api/products/:idOrSlug',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const param = String(req.params.idOrSlug);
      const product = await store.getProductByIdOrSlug(param);
      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }

      const [reviews, allPublished] = await Promise.all([
        store.getReviews({ productId: product.id, approvedOnly: true }),
        store.getProducts({ publishedOnly: true }),
      ]);

      const related = allPublished
        .filter((p) => p.id !== product.id && p.category_id === product.category_id)
        .slice(0, 4);
      const fbt = allPublished
        .filter((p) => p.id !== product.id && p.category_id !== product.category_id)
        .sort((a, b) => b.sales_count - a.sales_count)
        .slice(0, 2);

      res.json({
        product,
        reviews,
        related,
        frequently_bought_together: fbt,
      });
    })
  );

  app.post(
    '/api/analytics/event',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const eventType = String(req.body?.event_type || '');
      const productId = String(req.body?.product_id || '');
      if (['visit', 'product_view', 'add_to_cart', 'checkout_started'].includes(eventType)) {
        await store.trackAnalyticsEvent(eventType, productId);
      }
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/newsletter',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const contact = String(req.body?.contact || '').trim();
      const channel = String(req.body?.channel || 'email');
      if (!contact || contact.length < 5) {
        res.status(400).json({ error: 'Please enter a valid email or WhatsApp number.' });
        return;
      }
      await store.subscribeNewsletter(contact, channel);
      res.json({ ok: true, message: 'Subscribed to IS Tech drops and deal alerts.' });
    })
  );

  // =========================================================================
  // 2. CUSTOMER AUTH, OTP, PROFILE, ADDRESSES, CART & WISHLIST
  // =========================================================================
  app.post(
    '/api/auth/register',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const name = String(req.body?.name || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const rawPhone = String(req.body?.phone || '').trim();
      const phone = rawPhone ? normalizePkPhone(rawPhone) : '';
      const password = String(req.body?.password || '');

      if (!name || password.length < 6 || (!email && !phone)) {
        res.status(400).json({ error: 'Name, email or Pakistani mobile number, and 6+ char password required.' });
        return;
      }
      if (rawPhone && !phone) {
        res.status(400).json({ error: 'Enter a valid Pakistani mobile number (03XX-XXXXXXX or +923XX).' });
        return;
      }
      if (email && (await store.getUserByEmail(email))) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      if (phone && (await store.getUserByPhone(phone))) {
        res.status(409).json({ error: 'An account with this mobile number already exists.' });
        return;
      }

      const id = newId('usr');
      const now = new Date().toISOString();
      const created = await store.createUser({
        id,
        name,
        email,
        phone,
        password_hash: hashPasswordScrypt(password),
        role: 'customer',
        is_blocked: false,
        is_cod_flagged: false,
        notes: 'Registered account',
        created_at: now,
        updated_at: now,
      });

      const token = createSignedSessionToken(created.id, created.role);
      res.json({ token, user: toPublicUser(created) });
    })
  );

  app.post(
    '/api/auth/login',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const identifier = String(req.body?.identifier || '').trim();
      const password = String(req.body?.password || '');
      if (!identifier || !password) {
        res.status(400).json({ error: 'Email/phone and password are required.' });
        return;
      }

      const phone = normalizePkPhone(identifier);
      const record = phone ? await store.getUserByPhone(phone) : await store.getUserByEmail(identifier);

      if (!record || !record.password_hash || !verifyPasswordScrypt(password, record.password_hash)) {
        res.status(401).json({ error: 'Invalid credentials.' });
        return;
      }
      if (record.is_blocked) {
        res.status(403).json({ error: 'This account has been suspended. Please contact support.' });
        return;
      }

      const token = createSignedSessionToken(record.id, record.role);
      res.json({ token, user: toPublicUser(record) });
    })
  );

  app.post(
    '/api/auth/otp/request',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const rawPhone = String(req.body?.phone || '').trim();
      const purpose = String(req.body?.purpose || 'login');
      const phone = normalizePkPhone(rawPhone);
      if (!phone) {
        res.status(400).json({ error: 'Enter a valid Pakistani mobile number (03XX-XXXXXXX).' });
        return;
      }

      const lastReq = otpRateMap.get(`${purpose}:${phone}`) || 0;
      if (Date.now() - lastReq < 15_000) {
        res.status(429).json({ error: 'Please wait 15 seconds before requesting another OTP.' });
        return;
      }
      otpRateMap.set(`${purpose}:${phone}`, Date.now());

      const code = String(crypto.randomInt(100000, 999999));
      const challengeId = createSignedOtpChallenge(phone, code, purpose);
      await store.logNotification('', 'sms', phone, `otp_${purpose}`, `Your IS Tech verification OTP is ${code}. Valid for 5 minutes.`);

      res.json({
        challengeId,
        phone,
        expiresInSeconds: 300,
        devPreviewCode: code,
        message: `OTP sent via SMS/WhatsApp to ${phone}`,
      });
    })
  );

  app.post(
    '/api/auth/otp/verify',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const challengeId = String(req.body?.challengeId || '');
      const code = String(req.body?.code || '').trim();
      const nameInput = String(req.body?.name || '').trim();

      const verified = verifySignedOtpChallenge(challengeId, code);
      if (!verified.ok) {
        res.status(verified.status).json({ error: verified.error });
        return;
      }

      if (verified.purpose === 'cod_confirm') {
        res.json({ verified: true, verificationToken: verified.verificationToken, phone: verified.target });
        return;
      }

      let record = await store.getUserByPhone(verified.target);
      if (!record) {
        record = await store.createUser({
          id: newId('usr'),
          name: nameInput || `Customer ${verified.target.slice(-4)}`,
          email: '',
          phone: verified.target,
          password_hash: '',
          role: 'customer',
          is_blocked: false,
          is_cod_flagged: false,
          notes: 'Registered via OTP',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      if (record.is_blocked) {
        res.status(403).json({ error: 'This account is suspended.' });
        return;
      }

      const token = createSignedSessionToken(record.id, record.role);
      res.json({ token, user: toPublicUser(record) });
    })
  );

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  app.get(
    '/api/auth/me',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const [addresses, wishlist, cart] = await Promise.all([
        store.getAddresses(req.user!.id),
        store.getWishlist(req.user!.id),
        store.getCart(req.user!.id),
      ]);
      res.json({ user: req.user, addresses, wishlist, cart });
    })
  );

  app.patch(
    '/api/auth/profile',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const name = String(req.body?.name || req.user!.name).trim();
      const email = String(req.body?.email ?? req.user!.email).trim().toLowerCase();
      const newPassword = String(req.body?.new_password || '');
      if (newPassword && newPassword.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      const patch: Partial<StoredUserRecord> = { name, email };
      if (newPassword) patch.password_hash = hashPasswordScrypt(newPassword);
      const updated = await store.updateUser(req.user!.id, patch);
      res.json({ user: updated ? toPublicUser(updated) : req.user });
    })
  );

  app.post(
    '/api/addresses',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const b = req.body || {};
      const phone = normalizePkPhone(String(b.phone || ''));
      if (!b.full_name || !phone || !b.city || !b.area || !b.street || !b.house_no) {
        res.status(400).json({ error: 'Complete address and valid Pakistani phone required.' });
        return;
      }
      const addresses = await store.addAddress(req.user!.id, {
        id: newId('adr'),
        label: (String(b.label || 'Home') as 'Home' | 'Office' | 'Other'),
        full_name: String(b.full_name).trim(),
        phone,
        province: String(b.province || 'Punjab'),
        city: String(b.city).trim(),
        area: String(b.area).trim(),
        street: String(b.street).trim(),
        house_no: String(b.house_no).trim(),
        landmark: String(b.landmark || '').trim(),
        postal_code: String(b.postal_code || '').trim(),
        is_default: Boolean(b.is_default),
      });
      res.json({ addresses });
    })
  );

  app.delete(
    '/api/addresses/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      await store.deleteAddress(req.user!.id, String(req.params.id));
      res.json({ ok: true });
    })
  );

  app.put(
    '/api/cart',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      await store.saveCart(req.user!.id, items);
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/cart/merge',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const guestItems: CartItem[] = Array.isArray(req.body?.guest_items) ? req.body.guest_items : [];
      const [serverItems, products] = await Promise.all([
        store.getCart(req.user!.id),
        store.getProducts({ publishedOnly: false }),
      ]);
      const prodMap = new Map(products.map((p) => [p.id, p]));

      const mergedMap = new Map<string, CartItem>();
      for (const item of [...serverItems, ...guestItems]) {
        const key = `${item.product_id}::${item.variant_id || ''}`;
        const existing = mergedMap.get(key);
        if (existing) {
          existing.quantity += item.quantity;
        } else {
          mergedMap.set(key, { ...item });
        }
      }

      const alerts: string[] = [];
      const validated: CartItem[] = [];
      for (const item of mergedMap.values()) {
        const p = prodMap.get(item.product_id);
        if (!p) continue;
        let price = p.price_pkr;
        let stock = p.stock_qty;
        if (item.variant_id) {
          const v = p.variants.find((x) => x.id === item.variant_id);
          if (v) {
            price = v.price_pkr;
            stock = v.stock_qty;
          }
        }
        if (price !== item.unit_price_pkr) {
          alerts.push(`Price updated for ${p.name}: now Rs. ${price.toLocaleString('en-PK')}`);
        }
        if (!p.allow_backorder && stock <= 0) {
          alerts.push(`${p.name} is currently out of stock and was removed.`);
          continue;
        }
        const qty = p.allow_backorder ? item.quantity : Math.min(item.quantity, stock);
        if (qty < item.quantity) {
          alerts.push(`${p.name} quantity adjusted to available stock (${qty}).`);
        }
        validated.push({ ...item, unit_price_pkr: price, quantity: qty });
      }

      await store.saveCart(req.user!.id, validated);
      res.json({ items: validated, alerts });
    })
  );

  app.post(
    '/api/wishlist/toggle',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const productId = String(req.body?.product_id || '');
      if (!productId) {
        res.status(400).json({ error: 'product_id required' });
        return;
      }
      const saved = await store.toggleWishlist(req.user!.id, productId);
      res.json({ saved });
    })
  );

  app.patch(
    '/api/wishlist/:productId',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      await store.updateWishlistPrefs(
        req.user!.id,
        String(req.params.productId),
        Boolean(req.body?.notify_restock),
        Boolean(req.body?.notify_price_drop)
      );
      res.json({ ok: true });
    })
  );

  app.get(
    '/api/account/export',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const [addresses, allOrders] = await Promise.all([
        store.getAddresses(req.user!.id),
        store.getOrders(),
      ]);
      const orders = allOrders.filter((o) => o.user_id === req.user!.id);
      res.json({
        exported_at: new Date().toISOString(),
        profile: req.user,
        addresses,
        orders,
      });
    })
  );

  app.delete(
    '/api/account',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      await store.deleteUserAndData(req.user!.id);
      res.json({ ok: true });
    })
  );

  // =========================================================================
  // 3. COUPONS, DELIVERY ESTIMATE, CHECKOUT & PAYMENT GATEWAY
  // =========================================================================
  app.post(
    '/api/coupons/validate',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const code = String(req.body?.code || '').trim().toUpperCase();
      const items: CartItem[] = Array.isArray(req.body?.items) ? req.body.items : [];
      const phone = normalizePkPhone(String(req.body?.phone || req.user?.phone || ''));

      if (!code) {
        res.status(400).json({ error: 'Enter a coupon code.' });
        return;
      }
      const cpn = await store.getCouponByCode(code);
      if (!cpn) {
        res.status(404).json({ error: 'Coupon code not recognized.' });
        return;
      }
      if (!cpn.is_active) {
        res.status(400).json({ error: 'This coupon is currently inactive.' });
        return;
      }
      if (cpn.expires_at && new Date(cpn.expires_at).getTime() < Date.now()) {
        res.status(400).json({ error: 'This coupon has expired.' });
        return;
      }
      if (cpn.used_count >= cpn.max_uses) {
        res.status(400).json({ error: 'Coupon usage limit reached.' });
        return;
      }

      let eligibleSubtotal = items.reduce((sum, it) => sum + it.unit_price_pkr * it.quantity, 0);
      if (cpn.category_id) {
        const products = await store.getProducts({ publishedOnly: false });
        const catProductIds = new Set(products.filter((p) => p.category_id === cpn.category_id).map((p) => p.id));
        eligibleSubtotal = items
          .filter((it) => catProductIds.has(it.product_id))
          .reduce((sum, it) => sum + it.unit_price_pkr * it.quantity, 0);
        if (eligibleSubtotal <= 0) {
          res.status(400).json({ error: 'This coupon applies only to eligible category items in your cart.' });
          return;
        }
      }

      const totalSubtotal = items.reduce((sum, it) => sum + it.unit_price_pkr * it.quantity, 0);
      if (totalSubtotal < cpn.min_cart_pkr) {
        res.status(400).json({
          error: `Minimum order of Rs. ${cpn.min_cart_pkr.toLocaleString('en-PK')} required for ${cpn.code}.`,
        });
        return;
      }

      if (cpn.first_order_only && (req.user || phone)) {
        const orders = await store.getOrders();
        const prior = orders.filter(
          (o) =>
            o.status !== 'cancelled' &&
            ((req.user?.id && o.user_id === req.user.id) || (phone && o.customer_phone === phone))
        );
        if (prior.length > 0) {
          res.status(400).json({ error: `${cpn.code} is valid for first-time orders only.` });
          return;
        }
      }

      const discountPkr =
        cpn.type === 'percent'
          ? Math.round((eligibleSubtotal * cpn.value) / 100)
          : Math.min(eligibleSubtotal, cpn.value);

      res.json({
        coupon: cpn,
        discount_pkr: discountPkr,
        message: `Applied ${cpn.code}: saved Rs. ${discountPkr.toLocaleString('en-PK')}`,
      });
    })
  );

  app.post(
    '/api/delivery/estimate',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const city = String(req.body?.city || '').trim();
      const subtotalAfterDiscount = Number(req.body?.subtotal_after_discount || 0);
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const [settings, zones] = await Promise.all([store.getStoreSettings(), store.getDeliveryZones()]);
      res.json(calculateDeliveryForCity(city, subtotalAfterDiscount, items, settings, zones));
    })
  );

  app.post(
    '/api/orders',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const b = req.body || {};
      const idempotencyKey = String(b.idempotency_key || newId('idem'));

      const existingIdem = await store.getOrderByIdempotencyKey(idempotencyKey);
      if (existingIdem) {
        res.json({ order: existingIdem, duplicate: true });
        return;
      }

      const customerName = String(b.customer_name || '').trim();
      const customerPhone = normalizePkPhone(String(b.customer_phone || ''));
      const customerEmail = String(b.customer_email || '').trim().toLowerCase();
      const address = b.address || {};
      const deliveryMethod = b.delivery_method === 'express' ? 'express' : 'standard';
      const paymentMethod = b.payment_method === 'card' ? 'card' : 'cod';
      const couponCode = String(b.coupon_code || '').trim().toUpperCase();
      const orderNotes = String(b.order_notes || '').trim();
      const codVerificationToken = String(b.cod_verification_token || '').trim();
      const reqItems: CartItem[] = Array.isArray(b.items) ? b.items : [];

      if (!customerName || !customerPhone) {
        res.status(400).json({ error: 'Valid full name and Pakistani mobile number (03XX / +92) are required.' });
        return;
      }
      if (!address.city || !address.area || !address.street || !address.house_no) {
        res.status(400).json({ error: 'Complete shipping address (city, area, street, house/flat) is required.' });
        return;
      }
      if (reqItems.length === 0) {
        res.status(400).json({ error: 'Your cart is empty.' });
        return;
      }

      const [settings, zones, liveProducts, allOrders] = await Promise.all([
        store.getStoreSettings(),
        store.getDeliveryZones(),
        store.getProducts({ publishedOnly: false, forceRefresh: true }),
        store.getOrders({ forceRefresh: true }),
      ]);

      const prodMap = new Map(liveProducts.map((p) => [p.id, p]));
      const priorFailedCod = allOrders.filter(
        (o) => o.customer_phone === customerPhone && o.payment_method === 'cod' && ['failed_delivery', 'returned'].includes(o.status)
      ).length;
      const flaggedUser = req.user?.is_cod_flagged || priorFailedCod >= 2;

      const resolvedItems: CartItem[] = [];
      for (const item of reqItems) {
        const prod = prodMap.get(item.product_id);
        if (!prod) {
          res.status(400).json({ error: `Product ${item.name} is no longer available.` });
          return;
        }
        let unitPrice = prod.price_pkr;
        let availableStock = prod.stock_qty;
        let sku = prod.sku;
        let variantLabel = item.variant_label || '';

        if (item.variant_id) {
          const variant = prod.variants.find((v) => v.id === item.variant_id);
          if (!variant) {
            res.status(400).json({ error: `Selected option for ${prod.name} is unavailable.` });
            return;
          }
          unitPrice = variant.price_pkr;
          availableStock = variant.stock_qty;
          sku = variant.sku;
          variantLabel = variant.label;
        }

        const qty = Math.max(1, Math.floor(Number(item.quantity || 1)));
        if (!prod.allow_backorder && qty > availableStock) {
          res.status(400).json({
            error: `Only ${availableStock} unit(s) of ${prod.name} (${variantLabel || sku}) available.`,
          });
          return;
        }

        resolvedItems.push({
          product_id: prod.id,
          variant_id: item.variant_id,
          variant_label: variantLabel,
          sku,
          name: prod.name,
          brand: prod.brand,
          artwork_key: prod.artwork_key,
          image: prod.images[0] || '',
          unit_price_pkr: unitPrice,
          quantity: qty,
          free_shipping: prod.free_shipping,
          weight_grams: prod.weight_grams,
        });
      }

      const subtotalPkr = resolvedItems.reduce((sum, it) => sum + it.unit_price_pkr * it.quantity, 0);

      let discountPkr = 0;
      let appliedCoupon = '';
      if (couponCode) {
        const cpn = await store.getCouponByCode(couponCode);
        if (
          cpn &&
          cpn.is_active &&
          (!cpn.expires_at || new Date(cpn.expires_at).getTime() >= Date.now()) &&
          cpn.used_count < cpn.max_uses &&
          subtotalPkr >= cpn.min_cart_pkr
        ) {
          discountPkr =
            cpn.type === 'percent'
              ? Math.round((subtotalPkr * cpn.value) / 100)
              : Math.min(subtotalPkr, cpn.value);
          appliedCoupon = cpn.code;
        }
      }

      const afterDiscount = Math.max(0, subtotalPkr - discountPkr);
      const deliveryInfo = calculateDeliveryForCity(String(address.city), afterDiscount, resolvedItems, settings, zones);
      if (!deliveryInfo.serviceable || !deliveryInfo.zone) {
        res.status(400).json({ error: `Delivery is not currently available to ${address.city}.` });
        return;
      }

      if (deliveryMethod === 'express' && !deliveryInfo.zone.express_enabled) {
        res.status(400).json({ error: `Express delivery is not enabled for ${address.city}.` });
        return;
      }

      const deliveryFeePkr = deliveryMethod === 'express' ? deliveryInfo.expressFeePkr : deliveryInfo.standardFeePkr;

      let codFeePkr = 0;
      let codVerified = false;
      if (paymentMethod === 'cod') {
        if (afterDiscount + deliveryFeePkr > settings.cod_max_order_pkr) {
          res.status(400).json({
            error: `Cash on Delivery is available up to Rs. ${settings.cod_max_order_pkr.toLocaleString('en-PK')}. Please pay by card for this order.`,
          });
          return;
        }
        if (flaggedUser) {
          res.status(403).json({
            error: 'Cash on Delivery is restricted for this number due to prior refused deliveries. Please pay by Debit/Credit Card.',
          });
          return;
        }
        codFeePkr = settings.cod_fee_pkr;

        const priorDelivered = allOrders.filter((o) => o.customer_phone === customerPhone && o.status === 'delivered').length;
        const isFirstTimeCod = priorDelivered === 0;
        if (settings.cod_require_otp_first_time && isFirstTimeCod) {
          if (!codVerificationToken) {
            res.status(400).json({ error: 'First-time COD orders require OTP verification.' });
            return;
          }
          if (!verifyCodVerificationToken(codVerificationToken, customerPhone)) {
            res.status(400).json({ error: 'Invalid or expired COD verification token.' });
            return;
          }
          codVerified = true;
        } else {
          codVerified = true;
        }
      }

      const taxPkr = settings.tax_inclusive ? 0 : Math.round((afterDiscount * settings.tax_rate_percent) / 100);
      const totalPkr = afterDiscount + deliveryFeePkr + codFeePkr + taxPkr;

      const orderNumber = `IST-2026-${1044 + allOrders.length}`;
      const orderId = newId('ord');
      const now = new Date().toISOString();

      const timeline = [
        {
          status: 'placed' as OrderStatus,
          label:
            paymentMethod === 'card'
              ? 'Order Placed · Awaiting Card Payment Confirmation'
              : codVerified
                ? 'Order Placed · COD Verified'
                : 'Order Placed · Pending Verification',
          timestamp: now,
        },
      ];

      const cleanAddress = {
        province: String(address.province || 'Punjab'),
        city: String(address.city),
        area: String(address.area),
        street: String(address.street),
        house_no: String(address.house_no),
        landmark: String(address.landmark || ''),
        postal_code: String(address.postal_code || ''),
      };

      const createdOrder = await store.createOrder({
        id: orderId,
        order_number: orderNumber,
        user_id: req.user?.id || null,
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_email: customerEmail,
        address: cleanAddress,
        order_notes: orderNotes,
        delivery_method: deliveryMethod,
        delivery_zone: deliveryInfo.zone.zone_name,
        courier_name: '',
        tracking_number: '',
        payment_method: paymentMethod,
        payment_status: 'pending',
        payment_gateway_ref: '',
        idempotency_key: idempotencyKey,
        cod_verified: codVerified,
        cod_collected: false,
        status: 'placed',
        failure_reason: '',
        subtotal_pkr: subtotalPkr,
        discount_pkr: discountPkr,
        coupon_code: appliedCoupon,
        delivery_fee_pkr: deliveryFeePkr,
        cod_fee_pkr: codFeePkr,
        tax_pkr: taxPkr,
        total_pkr: totalPkr,
        items: resolvedItems,
        timeline,
        internal_notes: '',
        is_risky: flaggedUser,
        created_at: now,
        updated_at: now,
      });

      // Save/update customer record in Customers sheet, reserve inventory, increment sales & coupon usage
      await store.upsertCustomerFromOrder({
        userId: req.user?.id || null,
        name: customerName,
        phone: customerPhone,
        email: customerEmail,
        city: cleanAddress.city,
        addressSummary: `${cleanAddress.house_no}, ${cleanAddress.street}, ${cleanAddress.area}, ${cleanAddress.city}`,
        orderTotalPkr: totalPkr,
      });

      for (const item of resolvedItems) {
        await store.adjustProductStock(item.product_id, item.variant_id, -item.quantity, `Order ${orderNumber}`, customerName);
        await store.incrementProductSales(item.product_id, item.quantity);
      }

      if (appliedCoupon) {
        const cpn = await store.getCouponByCode(appliedCoupon);
        if (cpn) {
          await store.updateCoupon(cpn.id, { used_count: cpn.used_count + 1 });
        }
      }

      if (req.user) {
        await store.clearCart(req.user.id);
      }

      await store.logNotification(
        orderNumber,
        'sms',
        customerPhone,
        'order_placed',
        `IS Tech: Order ${orderNumber} placed for Rs. ${totalPkr.toLocaleString('en-PK')}.`
      );
      if (customerEmail) {
        await store.logNotification(
          orderNumber,
          'email',
          customerEmail,
          'order_placed',
          `Order ${orderNumber} confirmation and invoice ready.`
        );
      }

      res.json({
        order: createdOrder,
        estimated_days: deliveryMethod === 'express' ? deliveryInfo.zone.express_days : deliveryInfo.zone.standard_days,
      });
    })
  );

  // Payment Gateway Session & Webhook
  app.post(
    '/api/payments/session',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const orderId = String(req.body?.order_id || '');
      const order = (await store.getOrderById(orderId)) || (await store.getOrderByNumber(orderId));
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      if (order.payment_status === 'paid') {
        res.status(400).json({ error: 'Order is already paid.' });
        return;
      }
      res.json({
        session_id: newId('pgs'),
        gateway: 'PayFast Pakistan (PCI-DSS Hosted)',
        order_id: order.id,
        order_number: order.order_number,
        amount_pkr: order.total_pkr,
        accepted_cards: ['Visa', 'Mastercard', 'PayPak', 'UnionPay'],
      });
    })
  );

  async function processSignedWebhook(store: DataStore, rawBody: string, signature: string): Promise<{ ok: boolean; error?: string }> {
    const expected = signWebhookPayload(rawBody);
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { ok: false, error: 'Invalid webhook HMAC signature.' };
    }

    const payload = JSON.parse(rawBody) as {
      order_id: string;
      order_number: string;
      gateway: string;
      gateway_ref: string;
      amount_pkr: number;
      outcome: 'success' | 'failed' | 'pending' | 'cancelled';
      card_last4?: string;
      idempotency_key: string;
    };

    const order = await store.getOrderById(payload.order_id);
    if (!order) return { ok: false, error: 'Order not found' };

    if (await store.hasTransactionIdempotency(payload.idempotency_key)) {
      return { ok: true };
    }

    const now = new Date().toISOString();
    const mappedStatus: Order['payment_status'] =
      payload.outcome === 'success' ? 'paid' : payload.outcome === 'failed' ? 'failed' : 'pending';

    await store.createTransaction({
      id: newId('txn'),
      order_id: order.id,
      order_number: order.order_number,
      gateway: payload.gateway,
      gateway_ref: payload.gateway_ref,
      amount_pkr: payload.amount_pkr,
      currency: 'PKR',
      type: 'charge',
      status: mappedStatus,
      idempotency_key: payload.idempotency_key,
      payload_json: rawBody,
      created_at: now,
    });

    const timeline = [...order.timeline];
    let nextOrderStatus = order.status;

    if (payload.outcome === 'success') {
      nextOrderStatus = 'confirmed';
      timeline.push({
        status: 'confirmed',
        label: `Card Payment Verified (•••• ${payload.card_last4 || '4242'}) · Ref ${payload.gateway_ref}`,
        timestamp: now,
      });
      await store.logNotification(
        order.order_number,
        'sms',
        order.customer_phone,
        'payment_success',
        `IS Tech: Payment of Rs. ${order.total_pkr.toLocaleString('en-PK')} confirmed for ${order.order_number}.`
      );
    } else if (payload.outcome === 'failed') {
      timeline.push({
        status: order.status,
        label: `Card Payment Failed · Ref ${payload.gateway_ref} (Retry available)`,
        timestamp: now,
      });
      await store.logNotification(
        order.order_number,
        'sms',
        order.customer_phone,
        'payment_failed',
        `IS Tech: Card payment failed for ${order.order_number}. You can retry payment or switch to COD.`
      );
    } else if (payload.outcome === 'cancelled') {
      timeline.push({
        status: order.status,
        label: 'Card Checkout Cancelled by User (Retry available)',
        timestamp: now,
      });
    } else {
      timeline.push({
        status: order.status,
        label: `Card Payment Pending Bank Verification · Ref ${payload.gateway_ref}`,
        timestamp: now,
      });
    }

    await store.updateOrder(order.id, {
      payment_status: mappedStatus,
      payment_gateway_ref: payload.gateway_ref,
      status: nextOrderStatus,
      timeline,
      updated_at: now,
    });

    return { ok: true };
  }

  app.post(
    '/api/payments/gateway-process',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const orderId = String(req.body?.order_id || '');
      const outcome = String(req.body?.outcome || 'success') as 'success' | 'failed' | 'pending' | 'cancelled';
      const last4 = String(req.body?.card_last4 || '4242').slice(-4);
      const otp3ds = String(req.body?.otp_3ds || '');

      const order = await store.getOrderById(orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      if (order.payment_status === 'paid') {
        res.json({ order, outcome: 'success', gateway_ref: order.payment_gateway_ref });
        return;
      }

      if (outcome === 'success' && otp3ds !== '123456' && otp3ds.length < 4) {
        res.status(400).json({ error: 'Enter the 3-D Secure bank OTP (use 123456 in sandbox).' });
        return;
      }

      const gatewayRef = `PF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const webhookBody = JSON.stringify({
        order_id: order.id,
        order_number: order.order_number,
        gateway: 'PayFast Pakistan',
        gateway_ref: gatewayRef,
        amount_pkr: order.total_pkr,
        outcome,
        card_last4: last4,
        idempotency_key: `wh-${order.id}-${gatewayRef}`,
      });
      const signature = signWebhookPayload(webhookBody);
      const result = await processSignedWebhook(store, webhookBody, signature);
      if (!result.ok) {
        res.status(500).json({ error: result.error });
        return;
      }

      const updatedOrder = await store.getOrderById(order.id);
      res.json({
        order: updatedOrder,
        outcome,
        gateway_ref: gatewayRef,
        webhook_verified: true,
      });
    })
  );

  app.post(
    '/api/payments/webhook',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const signature = String(req.headers['x-istech-signature'] || '');
      const rawBody = JSON.stringify(req.body || {});
      const result = await processSignedWebhook(store, rawBody, signature);
      if (!result.ok) {
        res.status(401).json({ error: result.error });
        return;
      }
      res.json({ received: true });
    })
  );

  // =========================================================================
  // 4. CUSTOMER ORDER TRACKING, CANCELLATION, RETURNS & REVIEWS
  // =========================================================================
  app.get(
    '/api/orders/my',
    requireAuth,
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const all = await store.getOrders();
      const orders = all.filter(
        (o) =>
          o.user_id === req.user!.id ||
          (req.user!.phone && o.customer_phone === req.user!.phone)
      );
      res.json({ orders });
    })
  );

  app.post(
    '/api/orders/track',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const orderNumber = String(req.body?.order_number || '').trim().toUpperCase();
      const phone = normalizePkPhone(String(req.body?.phone || ''));
      if (!orderNumber) {
        res.status(400).json({ error: 'Order number is required.' });
        return;
      }
      const order = await store.getOrderByNumber(orderNumber);
      if (!order) {
        res.status(404).json({ error: 'No order found with that order number.' });
        return;
      }
      const ownsViaUser = req.user && (order.user_id === req.user.id || (req.user.phone && order.customer_phone === req.user.phone));
      const ownsViaPhone = phone && order.customer_phone === phone;

      if (!ownsViaUser && !ownsViaPhone) {
        res.status(403).json({ error: 'Mobile number does not match this order.' });
        return;
      }

      const returns = await store.getReturnsByOrderId(order.id);
      res.json({ order, returns });
    })
  );

  app.post(
    '/api/orders/:id/cancel',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const orderId = String(req.params.id);
      const phone = normalizePkPhone(String(req.body?.phone || ''));
      const order = await store.getOrderById(orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const authorized =
        (req.user && (order.user_id === req.user.id || isStaffRole(req.user.role))) ||
        (phone && order.customer_phone === phone);

      if (!authorized) {
        res.status(403).json({ error: 'Not authorized to cancel this order.' });
        return;
      }
      if (!['placed', 'confirmed'].includes(order.status)) {
        res.status(400).json({ error: 'Order can only be cancelled while status is Placed or Confirmed.' });
        return;
      }

      const now = new Date().toISOString();
      const timeline = [
        ...order.timeline,
        {
          status: 'cancelled' as OrderStatus,
          label:
            order.payment_method === 'card' && order.payment_status === 'paid'
              ? 'Cancelled by customer · Automatic card refund issued'
              : 'Cancelled by customer',
          timestamp: now,
        },
      ];

      let nextPaymentStatus = order.payment_status;
      if (order.payment_method === 'card' && order.payment_status === 'paid') {
        nextPaymentStatus = 'refunded';
        await store.createTransaction({
          id: newId('txn'),
          order_id: order.id,
          order_number: order.order_number,
          gateway: 'PayFast Pakistan',
          gateway_ref: `RF-${order.payment_gateway_ref || newId('ref')}`,
          amount_pkr: order.total_pkr,
          currency: 'PKR',
          type: 'refund',
          status: 'refunded',
          idempotency_key: `cancel-refund-${order.id}`,
          payload_json: '{}',
          created_at: now,
        });
      }

      const updated = await store.updateOrder(order.id, {
        status: 'cancelled',
        payment_status: nextPaymentStatus,
        timeline,
        updated_at: now,
      });

      for (const item of order.items) {
        await store.adjustProductStock(item.product_id, item.variant_id, item.quantity, `Order ${order.order_number} cancelled`, order.customer_name);
      }

      await store.logNotification(
        order.order_number,
        'sms',
        order.customer_phone,
        'order_cancelled',
        `Your IS Tech order ${order.order_number} has been cancelled.`
      );

      res.json({ order: updated });
    })
  );

  app.post(
    '/api/orders/:id/returns',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const orderId = String(req.params.id);
      const phone = normalizePkPhone(String(req.body?.phone || req.user?.phone || ''));
      const reason = String(req.body?.reason || '').trim();
      const outcome = String(req.body?.outcome_requested || 'replacement') as 'replacement' | 'store_credit' | 'refund';
      const photoData = String(req.body?.photo_data || '');

      const order = await store.getOrderById(orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const authorized = (req.user && order.user_id === req.user.id) || (phone && order.customer_phone === phone);
      if (!authorized) {
        res.status(403).json({ error: 'Verification failed for this order.' });
        return;
      }
      if (order.status !== 'delivered') {
        res.status(400).json({ error: 'Return requests are available after delivery.' });
        return;
      }
      if (!reason || reason.length < 5) {
        res.status(400).json({ error: 'Please describe the reason for return or replacement.' });
        return;
      }
      if (!validateSafeUrl(photoData)) {
        res.status(400).json({ error: 'Invalid photo attachment format or file too large (max 1 MB).' });
        return;
      }

      const retId = newId('ret');
      const now = new Date().toISOString();
      const return_request = await store.createReturn({
        id: retId,
        order_id: order.id,
        order_number: order.order_number,
        user_id: req.user?.id || null,
        customer_phone: order.customer_phone,
        items: order.items,
        reason,
        outcome_requested: outcome,
        photo_data: photoData,
        status: 'requested',
        restocked: false,
        admin_notes: '',
        created_at: now,
      });

      await store.logNotification(
        order.order_number,
        'sms',
        order.customer_phone,
        'return_requested',
        `Return request ${retId} for order ${order.order_number} received. Support will review within 24h.`
      );

      res.json({ return_request });
    })
  );

  app.post(
    '/api/products/:id/reviews',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const productId = String(req.params.id);
      const rating = Math.min(5, Math.max(1, Math.round(Number(req.body?.rating || 5))));
      const title = String(req.body?.title || '').trim();
      const comment = String(req.body?.comment || '').trim();
      const authorName = String(req.body?.author_name || req.user?.name || '').trim();
      const photoUrl = String(req.body?.photo_url || '');

      if (!authorName || !comment) {
        res.status(400).json({ error: 'Name and review comment are required.' });
        return;
      }
      if (!validateSafeUrl(photoUrl)) {
        res.status(400).json({ error: 'Invalid image attachment.' });
        return;
      }

      let isVerified = false;
      if (req.user) {
        const orders = await store.getOrders();
        isVerified = orders.some(
          (o) =>
            o.status === 'delivered' &&
            (o.user_id === req.user!.id || (req.user!.phone && o.customer_phone === req.user!.phone)) &&
            o.items.some((i) => i.product_id === productId)
        );
      }

      const review = await store.createReview({
        id: newId('rev'),
        product_id: productId,
        user_id: req.user?.id || null,
        author_name: authorName,
        rating,
        title: title || 'Customer Review',
        comment,
        photo_url: photoUrl,
        is_verified_purchase: isVerified,
        status: 'approved',
        admin_reply: '',
        created_at: new Date().toISOString(),
      });

      res.json({ review });
    })
  );

  // =========================================================================
  // 5. ADMIN AUTHENTICATION & FIRST-RUN OWNER CLAIM
  // =========================================================================
  app.get(
    '/api/admin/auth-status',
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
      const ownerClaimed = await store.hasClaimedOwner();
      res.json({
        envPasscodeConfigured,
        ownerClaimed,
        backend: store.backendName,
      });
    })
  );

  app.post(
    '/api/admin/bootstrap',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      if (envPasscode) {
        res.status(403).json({ error: 'Owner passcode is managed via environment settings.' });
        return;
      }
      if (await store.hasClaimedOwner()) {
        res.status(403).json({ error: 'Owner account has already been claimed. Please sign in.' });
        return;
      }

      const name = String(req.body?.name || 'IS Tech Owner').trim();
      const email = String(req.body?.email || 'owner@istech.pk').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (password.length < 6) {
        res.status(400).json({ error: 'Choose an owner password of at least 6 characters.' });
        return;
      }

      const id = newId('usr');
      const created = await store.createUser({
        id,
        name,
        email,
        phone: '',
        password_hash: hashPasswordScrypt(password),
        role: 'owner',
        is_blocked: false,
        is_cod_flagged: false,
        notes: 'Owner account',
        created_at: new Date().toISOString(),
      });

      const token = createSignedSessionToken(created.id, created.role);
      const user = toPublicUser(created);
      await store.logAudit(user, 'owner_claimed', 'user', id, `Owner account initialized for ${email}`);
      res.json({ token, user });
    })
  );

  app.post(
    '/api/admin/login',
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const envPasscode = process.env.ADMIN_PASSCODE?.trim();

      if (envPasscode && password) {
        const a = Buffer.from(password);
        const b = Buffer.from(envPasscode);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          let owner = await store.getFirstOwner();
          if (!owner) {
            owner = await store.createUser({
              id: newId('usr'),
              name: 'IS Tech Owner',
              email: 'owner@istech.pk',
              phone: '',
              password_hash: '',
              role: 'owner',
              is_blocked: false,
              is_cod_flagged: false,
              notes: 'Environment passcode owner',
              created_at: new Date().toISOString(),
            });
          }
          const user = toPublicUser(owner);
          const token = createSignedSessionToken(user.id, user.role);
          await store.logAudit(user, 'admin_login', 'session', user.id, 'Logged in with owner passcode');
          res.json({ token, user });
          return;
        }
      }

      if (!email || !password) {
        res.status(400).json({ error: 'Staff email and password are required.' });
        return;
      }
      const record = await store.getUserByEmail(email);
      if (!record || !isStaffRole(record.role) || !record.password_hash || !verifyPasswordScrypt(password, record.password_hash)) {
        res.status(401).json({ error: 'Invalid staff credentials.' });
        return;
      }
      if (record.is_blocked) {
        res.status(403).json({ error: 'Staff account is disabled.' });
        return;
      }
      const user = toPublicUser(record);
      const token = createSignedSessionToken(user.id, user.role);
      await store.logAudit(user, 'admin_login', 'session', user.id, `Staff login (${user.role})`);
      res.json({ token, user });
    })
  );

  // =========================================================================
  // 6. ADMIN DASHBOARD, ANALYTICS, PRODUCTS, INVENTORY, ORDERS, FINANCE, SETTINGS
  // =========================================================================
  app.get(
    '/api/admin/overview',
    requireAdminScope('dashboard'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const period = String(req.query.period || 'daily');
      const [orders, products, returns, categories, evtMap] = await Promise.all([
        store.getOrders(),
        store.getProducts({ publishedOnly: false }),
        store.getReturns(),
        store.getCategories(false),
        store.getAnalyticsCounts(),
      ]);
      const catMap = new Map<string, string>(categories.map((c) => [c.id, c.name]));

      const todayStr = new Date().toISOString().slice(0, 10);
      const nonCancelled = orders.filter((o) => o.status !== 'cancelled');
      const todayOrders = nonCancelled.filter((o) => o.created_at.startsWith(todayStr));

      const snapshot = {
        today_orders: todayOrders.length,
        today_revenue_pkr: todayOrders.reduce((s, o) => s + o.total_pkr, 0),
        total_revenue_pkr: nonCancelled.reduce((s, o) => s + o.total_pkr, 0),
        total_orders: orders.length,
        pending_cod_confirmations: orders.filter((o) => o.payment_method === 'cod' && o.status === 'placed').length,
        orders_to_ship: orders.filter((o) => ['confirmed', 'packed'].includes(o.status)).length,
        failed_payments: orders.filter((o) => o.payment_status === 'failed').length,
        open_returns: returns.filter((r) => r.status === 'requested').length,
      };

      const lowStockProducts = products.filter((p) => p.stock_qty <= p.low_stock_threshold);
      const topSelling = [...products].sort((a, b) => b.sales_count - a.sales_count).slice(0, 5);
      const slowMoving = [...products].sort((a, b) => a.sales_count - b.sales_count).slice(0, 5);
      const inventoryValuationPkr = products.reduce(
        (s, p) => s + (p.cost_pkr || Math.round(p.price_pkr * 0.7)) * p.stock_qty,
        0
      );

      const buckets: { label: string; revenue: number; orders: number }[] = [];
      const count = period === 'monthly' ? 6 : period === 'weekly' ? 8 : 7;
      for (let i = count - 1; i >= 0; i--) {
        const d = new Date();
        if (period === 'monthly') {
          d.setMonth(d.getMonth() - i);
          const key = d.toISOString().slice(0, 7);
          const matched = nonCancelled.filter((o) => o.created_at.startsWith(key));
          buckets.push({
            label: d.toLocaleDateString('en-US', { month: 'short' }),
            revenue: matched.reduce((s, o) => s + o.total_pkr, 0),
            orders: matched.length,
          });
        } else if (period === 'weekly') {
          const end = new Date(d.getTime() - i * 7 * 86400000);
          const start = new Date(end.getTime() - 7 * 86400000);
          const matched = nonCancelled.filter((o) => {
            const t = new Date(o.created_at).getTime();
            return t >= start.getTime() && t < end.getTime();
          });
          buckets.push({
            label: `W${count - i}`,
            revenue: matched.reduce((s, o) => s + o.total_pkr, 0),
            orders: matched.length,
          });
        } else {
          d.setDate(d.getDate() - i);
          const key = d.toISOString().slice(0, 10);
          const matched = nonCancelled.filter((o) => o.created_at.startsWith(key));
          buckets.push({
            label: d.toLocaleDateString('en-US', { weekday: 'short' }),
            revenue: matched.reduce((s, o) => s + o.total_pkr, 0),
            orders: matched.length,
          });
        }
      }

      const funnel = {
        visits: Math.max(evtMap.visit || 0, orders.length * 12),
        product_views: Math.max(evtMap.product_view || 0, orders.length * 6),
        add_to_cart: Math.max(evtMap.add_to_cart || 0, orders.length * 2),
        checkout_started: Math.max(evtMap.checkout_started || 0, orders.length + 1),
        orders: orders.length,
      };

      const byCityMap = new Map<string, { city: string; orders: number; revenue: number }>();
      for (const o of nonCancelled) {
        const city = o.address.city || 'Other';
        const cur = byCityMap.get(city) || { city, orders: 0, revenue: 0 };
        cur.orders += 1;
        cur.revenue += o.total_pkr;
        byCityMap.set(city, cur);
      }

      const byCatMap = new Map<string, { category: string; units: number; revenue: number }>();
      const prodCatLookup = new Map<string, string>(products.map((p) => [p.id, catMap.get(p.category_id) || 'Other']));
      for (const o of nonCancelled) {
        for (const it of o.items) {
          const cname = prodCatLookup.get(it.product_id) || 'Other';
          const cur = byCatMap.get(cname) || { category: cname, units: 0, revenue: 0 };
          cur.units += it.quantity;
          cur.revenue += it.unit_price_pkr * it.quantity;
          byCatMap.set(cname, cur);
        }
      }

      const codOrders = nonCancelled.filter((o) => o.payment_method === 'cod');
      const cardOrders = nonCancelled.filter((o) => o.payment_method === 'card');
      const courierStats = new Map<string, { courier: string; shipped: number; delivered: number; failed: number }>();
      for (const o of orders) {
        if (!o.courier_name) continue;
        const cur = courierStats.get(o.courier_name) || { courier: o.courier_name, shipped: 0, delivered: 0, failed: 0 };
        cur.shipped += 1;
        if (o.status === 'delivered') cur.delivered += 1;
        if (['failed_delivery', 'returned'].includes(o.status)) cur.failed += 1;
        courierStats.set(o.courier_name, cur);
      }

      res.json({
        snapshot,
        trend: buckets,
        top_selling: topSelling,
        slow_moving: slowMoving,
        low_stock: lowStockProducts,
        inventory_valuation_pkr: inventoryValuationPkr,
        funnel,
        sales_by_city: Array.from(byCityMap.values()).sort((a, b) => b.revenue - a.revenue),
        sales_by_category: Array.from(byCatMap.values()).sort((a, b) => b.revenue - a.revenue),
        payment_split: {
          cod_count: codOrders.length,
          cod_revenue_pkr: codOrders.reduce((s, o) => s + o.total_pkr, 0),
          card_count: cardOrders.length,
          card_revenue_pkr: cardOrders.reduce((s, o) => s + o.total_pkr, 0),
        },
        courier_performance: Array.from(courierStats.values()),
      });
    })
  );

  // Admin Products CRUD & Bulk
  app.get(
    '/api/admin/products',
    requireAdminScope('products'),
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      const products = await store.getProducts({ publishedOnly: false, forceRefresh: true });
      res.json({ products });
    })
  );

  app.post(
    '/api/admin/products',
    requireAdminScope('products'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const b = req.body || {};
      if (!b.name || !b.brand || !b.category_id || !b.sku) {
        res.status(400).json({ error: 'Name, brand, category, and SKU are required.' });
        return;
      }
      const id = newId('prod');
      const slug = `${slugify(String(b.slug || b.name))}-${id.slice(-4)}`;
      const now = new Date().toISOString();
      const images = Array.isArray(b.images) ? b.images.map(String).filter(validateSafeUrl) : [];

      const product: Product = {
        id,
        name: String(b.name).trim(),
        slug,
        brand: String(b.brand).trim(),
        category_id: String(b.category_id),
        sub_category: String(b.sub_category || ''),
        sku: String(b.sku).trim(),
        barcode: String(b.barcode || ''),
        short_desc: String(b.short_desc || ''),
        long_desc: String(b.long_desc || ''),
        highlights: Array.isArray(b.highlights) ? b.highlights : [],
        price_pkr: Math.round(Number(b.price_pkr || 0)),
        compare_at_pkr: Math.round(Number(b.compare_at_pkr || 0)),
        cost_pkr: Math.round(Number(b.cost_pkr || 0)),
        weight_grams: Math.round(Number(b.weight_grams || 200)),
        warranty_text: String(b.warranty_text || '6-month warranty'),
        return_text: String(b.return_text || '7-day replacement guarantee'),
        specs: Array.isArray(b.specs) ? b.specs : [],
        attributes: b.attributes || {},
        variants: Array.isArray(b.variants) ? b.variants : [],
        artwork_key: String(b.artwork_key || 'other'),
        images,
        video_url: validateSafeUrl(String(b.video_url || '')) ? String(b.video_url || '') : '',
        tags: Array.isArray(b.tags) ? b.tags : [],
        stock_qty: Math.max(0, Math.round(Number(b.stock_qty || 0))),
        low_stock_threshold: Math.max(1, Math.round(Number(b.low_stock_threshold || 5))),
        allow_backorder: Boolean(b.allow_backorder),
        free_shipping: Boolean(b.free_shipping),
        visibility: (String(b.visibility || 'published') as Product['visibility']),
        is_featured: Boolean(b.is_featured),
        is_new_arrival: Boolean(b.is_new_arrival),
        is_best_seller: Boolean(b.is_best_seller),
        is_deal: Boolean(b.is_deal),
        rating_avg: 5.0,
        review_count: 0,
        sales_count: 0,
        created_at: now,
      };

      const created = await store.createProduct(product);
      await store.logAudit(req.user!, 'product_created', 'product', id, `Created ${b.name} (${b.sku})`);
      res.json({ product: created });
    })
  );

  app.patch(
    '/api/admin/products/:id',
    requireAdminScope('products'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      const b = req.body || {};
      const patch: Partial<Product> = { ...b };
      if (Array.isArray(b.images)) {
        patch.images = b.images.map(String).filter(validateSafeUrl);
      }
      if (b.video_url !== undefined) {
        patch.video_url = validateSafeUrl(String(b.video_url)) ? String(b.video_url) : '';
      }
      const updated = await store.updateProduct(id, patch);
      if (!updated) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      await store.logAudit(req.user!, 'product_updated', 'product', id, `Updated ${updated.name}`);
      res.json({ product: updated });
    })
  );

  app.post(
    '/api/admin/products/:id/duplicate',
    requireAdminScope('products'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const orig = await store.getProductByIdOrSlug(String(req.params.id));
      if (!orig) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      const newProdId = newId('prod');
      const copy = await store.createProduct({
        ...orig,
        id: newProdId,
        name: `${orig.name} (Copy)`,
        slug: `${orig.slug}-copy-${newProdId.slice(-4)}`,
        sku: `${orig.sku}-COPY-${newProdId.slice(-3).toUpperCase()}`,
        variants: [],
        visibility: 'draft',
        is_featured: false,
        is_new_arrival: false,
        is_best_seller: false,
        is_deal: false,
        rating_avg: 5.0,
        review_count: 0,
        sales_count: 0,
        created_at: new Date().toISOString(),
      });
      await store.logAudit(req.user!, 'product_duplicated', 'product', newProdId, `Duplicated from ${orig.id}`);
      res.json({ product: copy });
    })
  );

  app.delete(
    '/api/admin/products/:id',
    requireAdminScope('products'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      const removed = await store.deleteProduct(id);
      if (!removed) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      await store.logAudit(req.user!, 'product_deleted', 'product', id, `Deleted product ${id}`);
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/admin/products/bulk',
    requireAdminScope('products'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const action = String(req.body?.action || '');
      const value = req.body?.value;

      const products = await store.getProducts({ publishedOnly: false, forceRefresh: true });
      const prodMap = new Map(products.map((p) => [p.id, p]));

      for (const id of ids) {
        const cur = prodMap.get(id);
        if (!cur) continue;
        if (action === 'visibility') {
          await store.updateProduct(id, { visibility: String(value) as Product['visibility'] });
        } else if (action === 'category') {
          await store.updateProduct(id, { category_id: String(value) });
        } else if (action === 'price_percent') {
          const pct = Number(value || 0);
          const next = Math.max(100, Math.round(cur.price_pkr * (1 + pct / 100)));
          await store.updateProduct(id, { price_pkr: next });
        }
      }
      await store.logAudit(req.user!, 'product_bulk_update', 'product', ids.join(','), `Bulk ${action} on ${ids.length} items`);
      res.json({ ok: true });
    })
  );

  // Categories CRUD
  app.get(
    '/api/admin/categories',
    requireAdminScope('categories'),
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      res.json({ categories: await store.getCategories(false) });
    })
  );

  app.post(
    '/api/admin/categories',
    requireAdminScope('categories'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const b = req.body || {};
      if (!b.name) {
        res.status(400).json({ error: 'Category name is required.' });
        return;
      }
      const existing = await store.getCategories(false);
      const maxOrder = existing.reduce((m, c) => Math.max(m, c.sort_order), 0);
      const id = newId('cat');
      const category = await store.createCategory({
        id,
        name: String(b.name).trim(),
        slug: slugify(String(b.name)) + '-' + id.slice(-3),
        sub_categories: Array.isArray(b.sub_categories) ? b.sub_categories : [],
        description: String(b.description || ''),
        icon_key: String(b.icon_key || 'other'),
        sort_order: maxOrder + 1,
        is_visible: b.is_visible === false ? false : true,
        return_policy_days: Number(b.return_policy_days ?? 7),
        return_eligible: b.return_eligible === false ? false : true,
        warranty_default: String(b.warranty_default || '6-month warranty'),
      });
      await store.logAudit(req.user!, 'category_created', 'category', id, `Created category ${b.name}`);
      res.json({ category });
    })
  );

  app.patch(
    '/api/admin/categories/:id',
    requireAdminScope('categories'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      const updated = await store.updateCategory(id, req.body || {});
      if (!updated) {
        res.status(404).json({ error: 'Category not found' });
        return;
      }
      await store.logAudit(req.user!, 'category_updated', 'category', id, `Updated category ${updated.name}`);
      res.json({ category: updated });
    })
  );

  // Inventory adjustment & history
  app.get(
    '/api/admin/inventory/history',
    requireAdminScope('inventory'),
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      res.json({ history: await store.getStockHistory(100) });
    })
  );

  app.post(
    '/api/admin/inventory/adjust',
    requireAdminScope('inventory'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const productId = String(req.body?.product_id || '');
      const variantId = req.body?.variant_id ? String(req.body.variant_id) : undefined;
      const delta = Math.round(Number(req.body?.delta || 0));
      const reason = String(req.body?.reason || 'Manual stock adjustment').trim();
      if (!productId || delta === 0) {
        res.status(400).json({ error: 'Product and non-zero adjustment required.' });
        return;
      }
      const product = await store.adjustProductStock(productId, variantId, delta, reason, req.user!.name);
      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      await store.logAudit(req.user!, 'stock_adjusted', 'product', productId, `${delta > 0 ? '+' : ''}${delta}: ${reason}`);
      res.json({ product });
    })
  );

  // Reviews moderation
  app.get(
    '/api/admin/reviews',
    requireAdminScope('reviews'),
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      res.json({ reviews: await store.getReviews() });
    })
  );

  app.patch(
    '/api/admin/reviews/:id',
    requireAdminScope('reviews'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      const updated = await store.updateReview(id, {
        status: req.body?.status,
        admin_reply: req.body?.admin_reply,
      });
      if (!updated) {
        res.status(404).json({ error: 'Review not found' });
        return;
      }
      await store.logAudit(req.user!, 'review_moderated', 'review', id, `Status=${updated.status}`);
      res.json({ review: updated });
    })
  );

  // Orders Management
  app.get(
    '/api/admin/orders',
    requireAdminScope('orders'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const status = String(req.query.status || '');
      const paymentMethod = String(req.query.payment_method || '');
      const q = String(req.query.q || '').trim().toLowerCase();

      let orders = await store.getOrders({ forceRefresh: true });
      if (status && status !== 'all') orders = orders.filter((o) => o.status === status);
      if (paymentMethod && paymentMethod !== 'all') orders = orders.filter((o) => o.payment_method === paymentMethod);
      if (q) {
        orders = orders.filter(
          (o) =>
            o.order_number.toLowerCase().includes(q) ||
            o.customer_name.toLowerCase().includes(q) ||
            o.customer_phone.includes(q) ||
            o.address.city.toLowerCase().includes(q)
        );
      }
      res.json({ orders });
    })
  );

  app.patch(
    '/api/admin/orders/:id',
    requireAdminScope('orders'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      const order = await store.getOrderById(id);
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      const b = req.body || {};
      const nextStatus: OrderStatus = (b.status || order.status) as OrderStatus;
      const courierName = String(b.courier_name ?? order.courier_name);
      const trackingNumber = String(b.tracking_number ?? order.tracking_number);
      const failureReason = String(b.failure_reason ?? order.failure_reason);
      const internalNotes = String(b.internal_notes ?? order.internal_notes);
      const isRisky = b.is_risky !== undefined ? Boolean(b.is_risky) : order.is_risky;
      const codCollected = b.cod_collected !== undefined ? Boolean(b.cod_collected) : order.cod_collected;
      let paymentStatus = order.payment_status;
      if (codCollected && order.payment_method === 'cod') {
        paymentStatus = 'paid';
      }

      const address = b.address && ['placed', 'confirmed', 'packed'].includes(order.status) ? b.address : order.address;
      const now = new Date().toISOString();
      const timeline = [...order.timeline];

      if (nextStatus !== order.status) {
        const statusLabels: Record<OrderStatus, string> = {
          placed: 'Order Placed',
          confirmed: 'Confirmed by IS Tech Staff',
          packed: 'Packed · Invoice & Slip Printed',
          shipped: `Shipped via ${courierName || 'Courier'}${trackingNumber ? ` (${trackingNumber})` : ''}`,
          out_for_delivery: 'Out for Delivery',
          delivered: 'Delivered to Customer',
          cancelled: 'Cancelled by Staff',
          returned: 'Returned to IS Tech',
          failed_delivery: `Delivery Failed${failureReason ? `: ${failureReason}` : ''}`,
        };
        timeline.push({
          status: nextStatus,
          label: statusLabels[nextStatus] || nextStatus,
          actor: req.user!.name,
          timestamp: now,
        });

        if (['cancelled', 'returned'].includes(nextStatus) && !['cancelled', 'returned'].includes(order.status)) {
          for (const item of order.items) {
            await store.adjustProductStock(item.product_id, item.variant_id, item.quantity, `Order ${order.order_number} ${nextStatus}`, req.user!.name);
          }
        }

        if (nextStatus === 'shipped') {
          await store.logNotification(order.order_number, 'sms', order.customer_phone, 'order_shipped', `IS Tech: Order ${order.order_number} shipped via ${courierName}. Tracking: ${trackingNumber}`);
        } else if (nextStatus === 'out_for_delivery') {
          await store.logNotification(order.order_number, 'sms', order.customer_phone, 'out_for_delivery', `IS Tech: Order ${order.order_number} is out for delivery today.`);
        } else if (nextStatus === 'delivered') {
          await store.logNotification(order.order_number, 'email', order.customer_email || order.customer_phone, 'delivered', `Order ${order.order_number} delivered! We appreciate your review.`);
        } else if (nextStatus === 'confirmed') {
          await store.logNotification(order.order_number, 'sms', order.customer_phone, 'order_confirmed', `Order ${order.order_number} confirmed and being packed.`);
        }
      }

      const updated = await store.updateOrder(id, {
        status: nextStatus,
        courier_name: courierName,
        tracking_number: trackingNumber,
        failure_reason: failureReason,
        internal_notes: internalNotes,
        is_risky: isRisky,
        cod_collected: codCollected,
        payment_status: paymentStatus,
        address,
        timeline,
        updated_at: now,
      });

      await store.logAudit(req.user!, 'order_updated', 'order', order.order_number, `Status=${nextStatus}${trackingNumber ? ` Tracking=${trackingNumber}` : ''}`);
      res.json({ order: updated });
    })
  );

  app.post(
    '/api/admin/orders/:id/refund',
    requireAdminScope('orders'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      const order = await store.getOrderById(id);
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      const amountPkr = Math.min(order.total_pkr, Math.max(1, Math.round(Number(req.body?.amount_pkr || order.total_pkr))));
      const reason = String(req.body?.reason || 'Admin refund').trim();
      const isFull = amountPkr >= order.total_pkr;
      const now = new Date().toISOString();

      const nextPaymentStatus = isFull ? 'refunded' : 'partially_refunded';
      const timeline = [
        ...order.timeline,
        {
          status: order.status,
          label: `Refund issued: Rs. ${amountPkr.toLocaleString('en-PK')} (${reason})`,
          actor: req.user!.name,
          timestamp: now,
        },
      ];

      const updated = await store.updateOrder(id, {
        payment_status: nextPaymentStatus,
        timeline,
        updated_at: now,
      });

      await store.createTransaction({
        id: newId('txn'),
        order_id: order.id,
        order_number: order.order_number,
        gateway: order.payment_method === 'card' ? 'PayFast Pakistan' : 'COD Store Credit / Bank Transfer',
        gateway_ref: `RF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        amount_pkr: amountPkr,
        currency: 'PKR',
        type: 'refund',
        status: 'refunded',
        idempotency_key: `adm-ref-${order.id}-${Date.now()}`,
        payload_json: JSON.stringify({ reason }),
        created_at: now,
      });

      await store.logNotification(order.order_number, 'sms', order.customer_phone, 'refund_issued', `Refund of Rs. ${amountPkr.toLocaleString('en-PK')} processed for order ${order.order_number}.`);
      await store.logAudit(req.user!, 'refund_issued', 'order', order.order_number, `Rs. ${amountPkr} (${reason})`);
      res.json({ order: updated });
    })
  );

  // Returns Management
  app.get(
    '/api/admin/returns',
    requireAdminScope('returns'),
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      res.json({ returns: await store.getReturns() });
    })
  );

  app.patch(
    '/api/admin/returns/:id',
    requireAdminScope('returns'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      const ret = await store.getReturnById(id);
      if (!ret) {
        res.status(404).json({ error: 'Return request not found' });
        return;
      }
      const status = String(req.body?.status ?? ret.status) as typeof ret.status;
      const restocked = Boolean(req.body?.restocked);
      const adminNotes = String(req.body?.admin_notes ?? ret.admin_notes);

      if (restocked && !ret.restocked) {
        for (const item of ret.items) {
          await store.adjustProductStock(item.product_id, item.variant_id, item.quantity, `Return ${ret.id} restocked`, req.user!.name);
        }
      }

      const updated = await store.updateReturn(id, {
        status,
        restocked: restocked || ret.restocked,
        admin_notes: adminNotes,
      });
      await store.logNotification(ret.order_number, 'sms', ret.customer_phone, 'return_update', `Return ${ret.id} for order ${ret.order_number} is now ${status}.`);
      await store.logAudit(req.user!, 'return_updated', 'return', id, `Status=${status}, Restocked=${restocked}`);
      res.json({ return_request: updated });
    })
  );

  // Customers Management
  app.get(
    '/api/admin/customers',
    requireAdminScope('customers'),
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      const [customers, orders] = await Promise.all([store.getCustomers(), store.getOrders()]);
      const enriched = customers.map((u) => {
        const userOrders = orders.filter((o) => o.user_id === u.id || (u.phone && o.customer_phone === u.phone));
        return {
          ...toPublicUser(u),
          order_count: Math.max(userOrders.length, u.order_count || 0),
          total_spend_pkr: Math.max(
            userOrders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total_pkr, 0),
            u.total_spend_pkr || 0
          ),
        };
      });
      res.json({ customers: enriched });
    })
  );

  app.patch(
    '/api/admin/customers/:id',
    requireAdminScope('customers'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      const b = req.body || {};
      const updated = await store.updateUser(id, {
        is_blocked: b.is_blocked !== undefined ? Boolean(b.is_blocked) : undefined,
        is_cod_flagged: b.is_cod_flagged !== undefined ? Boolean(b.is_cod_flagged) : undefined,
        notes: b.notes !== undefined ? String(b.notes) : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Customer not found' });
        return;
      }
      await store.logAudit(req.user!, 'customer_updated', 'user', id, `Blocked=${updated.is_blocked} CODFlag=${updated.is_cod_flagged}`);
      res.json({ customer: toPublicUser(updated) });
    })
  );

  // Coupons Management
  app.get(
    '/api/admin/coupons',
    requireAdminScope('promotions'),
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      res.json({ coupons: await store.getCoupons() });
    })
  );

  app.post(
    '/api/admin/coupons',
    requireAdminScope('promotions'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const b = req.body || {};
      const code = String(b.code || '').trim().toUpperCase();
      if (!code || !b.value) {
        res.status(400).json({ error: 'Coupon code and discount value are required.' });
        return;
      }
      const id = newId('cpn');
      const coupon = await store.createCoupon({
        id,
        code,
        type: b.type === 'fixed' ? 'fixed' : 'percent',
        value: Math.round(Number(b.value)),
        min_cart_pkr: Math.round(Number(b.min_cart_pkr || 0)),
        max_uses: Math.round(Number(b.max_uses || 100)),
        used_count: 0,
        first_order_only: Boolean(b.first_order_only),
        category_id: String(b.category_id || ''),
        expires_at: String(b.expires_at || '2027-12-31'),
        is_active: true,
      });
      await store.logAudit(req.user!, 'coupon_created', 'coupon', id, `Code ${code}`);
      res.json({ coupon });
    })
  );

  app.patch(
    '/api/admin/coupons/:id',
    requireAdminScope('promotions'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      const coupon = await store.updateCoupon(id, { is_active: Boolean(req.body?.is_active) });
      if (!coupon) {
        res.status(404).json({ error: 'Coupon not found' });
        return;
      }
      await store.logAudit(req.user!, 'coupon_toggled', 'coupon', id, `Active=${coupon.is_active}`);
      res.json({ coupon });
    })
  );

  app.delete(
    '/api/admin/coupons/:id',
    requireAdminScope('promotions'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      await store.deleteCoupon(id);
      await store.logAudit(req.user!, 'coupon_deleted', 'coupon', id, 'Deleted coupon');
      res.json({ ok: true });
    })
  );

  // Finance
  app.get(
    '/api/admin/finance',
    requireAdminScope('reports'),
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      const [transactions, orders] = await Promise.all([store.getTransactions(100), store.getOrders()]);
      const codSettlements: Record<string, { courier: string; expected_pkr: number; collected_pkr: number; pending_orders: number }> = {};
      for (const o of orders) {
        if (o.payment_method !== 'cod' || o.status === 'cancelled') continue;
        const courier = o.courier_name || 'Unassigned';
        if (!codSettlements[courier]) {
          codSettlements[courier] = { courier, expected_pkr: 0, collected_pkr: 0, pending_orders: 0 };
        }
        codSettlements[courier].expected_pkr += o.total_pkr;
        if (o.cod_collected) {
          codSettlements[courier].collected_pkr += o.total_pkr;
        } else {
          codSettlements[courier].pending_orders += 1;
        }
      }
      res.json({
        transactions,
        cod_settlements: Object.values(codSettlements),
      });
    })
  );

  // Settings, Zones, Staff, Audit & Notifications
  app.get(
    '/api/admin/settings',
    requireAdminScope('dashboard'),
    asyncRoute(async (_req, res) => {
      const store = await getStore();
      const [settings, zones, staff, audit_logs, notifications] = await Promise.all([
        store.getStoreSettings(),
        store.getDeliveryZones(),
        store.getStaff(),
        store.getAuditLogs(100),
        store.getNotifications(60),
      ]);
      res.json({
        settings,
        zones,
        staff: staff.map(toPublicUser),
        audit_logs,
        notifications,
      });
    })
  );

  app.put(
    '/api/admin/settings',
    requireAdminScope('promotions'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const current = await store.getStoreSettings();
      const next = await store.saveStoreSettings({ ...current, ...(req.body || {}) });
      await store.logAudit(req.user!, 'settings_updated', 'settings', 'store_config', 'Updated store configuration / banners');
      res.json({ settings: next });
    })
  );

  app.patch(
    '/api/admin/delivery-zones/:id',
    requireAdminScope('settings'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const id = String(req.params.id);
      const updated = await store.updateDeliveryZone(id, req.body || {});
      if (!updated) {
        res.status(404).json({ error: 'Delivery zone not found' });
        return;
      }
      await store.logAudit(req.user!, 'zone_updated', 'delivery_zone', id, `Updated ${updated.zone_name}`);
      res.json({ zone: updated });
    })
  );

  app.post(
    '/api/admin/staff',
    requireAdminScope('settings'),
    asyncRoute(async (req, res) => {
      const store = await getStore();
      const b = req.body || {};
      const name = String(b.name || '').trim();
      const email = String(b.email || '').trim().toLowerCase();
      const password = String(b.password || '');
      const role = String(b.role || 'order_processor') as UserRole;

      if (!name || !email || password.length < 6 || !isStaffRole(role)) {
        res.status(400).json({ error: 'Valid name, email, role, and 6+ char password required.' });
        return;
      }
      if (await store.getUserByEmail(email)) {
        res.status(409).json({ error: 'Email already in use.' });
        return;
      }
      const id = newId('stf');
      const created = await store.createUser({
        id,
        name,
        email,
        phone: '',
        password_hash: hashPasswordScrypt(password),
        role,
        is_blocked: false,
        is_cod_flagged: false,
        notes: `Staff (${role})`,
        created_at: new Date().toISOString(),
      });
      await store.logAudit(req.user!, 'staff_created', 'user', id, `Created staff ${email} (${role})`);
      res.json({ staff: toPublicUser(created) });
    })
  );

  // Ensure unmatched /api/* paths always return JSON instead of HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Express JSON error boundary — never leak credentials or stack traces to client
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const rawMsg = err instanceof Error ? err.message : 'Server database error';
    const isConfigMissing =
      rawMsg.includes('GOOGLE_SERVICE_ACCOUNT_JSON') ||
      rawMsg.includes('GOOGLE_SHEET_ID') ||
      rawMsg.includes('not configured');
    console.error('[IS Tech API Error]:', rawMsg);
    res.status(isConfigMissing ? 503 : 500).json({
      error: isConfigMissing
        ? 'Google Sheets database is not configured or accessible. Verify GOOGLE_SERVICE_ACCOUNT_JSON, GOOGLE_SHEET_ID, and sheet sharing permissions.'
        : rawMsg,
    });
  });

  return app;
}
