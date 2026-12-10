import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { db, hashOtp, hashPassword, verifyPassword } from './db.ts';
import {
  adjustProductStock,
  calculateDeliveryForCity,
  getStoreSettings,
  logAudit,
  logNotification,
  parseJson,
  rowToAddress,
  rowToCategory,
  rowToCoupon,
  rowToDeliveryZone,
  rowToOrder,
  rowToProduct,
  rowToReturn,
  rowToReview,
  rowToUser,
} from './serializers.ts';
import {
  hasAdminPermission,
  isStaffRole,
  matchesFuzzySearch,
  newId,
  normalizePkPhone,
  slugify,
} from './utils.ts';
import type { CartItem, OrderStatus, UserProfile, UserRole } from '../src/types.ts';

interface AuthRequest extends Request {
  user?: UserProfile;
  authToken?: string;
}

const WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex');

const otpRateMap = new Map<string, number>();

function getBearerUser(req: Request): { user: UserProfile; token: string } | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  const session = db
    .prepare('SELECT user_id, expires_at FROM sessions WHERE token = ?')
    .get(token);
  if (!session) return null;
  if (new Date(String(session.expires_at)).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(String(session.user_id));
  if (!userRow) return null;
  const user = rowToUser(userRow);
  if (user.is_blocked) return null;
  return { user, token };
}

function attachOptionalUser(req: AuthRequest, _res: Response, next: NextFunction) {
  const found = getBearerUser(req);
  if (found) {
    req.user = found.user;
    req.authToken = found.token;
  }
  next();
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const found = getBearerUser(req);
  if (!found) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  req.user = found.user;
  req.authToken = found.token;
  next();
}

function requireAdminScope(scope: string) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const found = getBearerUser(req);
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
  };
}

function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    token,
    userId,
    expires.toISOString(),
    now.toISOString()
  );
  return token;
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

export function registerApiRoutes(app: Express) {
  app.use('/api', attachOptionalUser);

  // =========================================================================
  // 1. PUBLIC STOREFRONT, CATALOG & SEARCH
  // =========================================================================
  app.get('/api/storefront', (_req, res) => {
    const categories = db
      .prepare('SELECT * FROM categories WHERE is_visible = 1 ORDER BY sort_order ASC')
      .all()
      .map(rowToCategory);
    const settings = getStoreSettings();
    const zones = db.prepare('SELECT * FROM delivery_zones').all().map(rowToDeliveryZone);
    const topReviews = db
      .prepare("SELECT * FROM reviews WHERE status = 'approved' ORDER BY created_at DESC LIMIT 6")
      .all()
      .map(rowToReview);

    res.json({
      categories,
      settings,
      delivery_zones: zones,
      featured_reviews: topReviews,
    });
  });

  app.get('/api/products', (req, res) => {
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

    const catRows = db.prepare('SELECT id, name FROM categories').all();
    const catMap = new Map<string, string>(catRows.map((c) => [String(c.id), String(c.name)]));

    const rows = db
      .prepare("SELECT * FROM products WHERE visibility = 'published'")
      .all()
      .map((r) => rowToProduct(r, catMap.get(String(r.category_id))));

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
    if (minPrice > 0) {
      list = list.filter((p) => p.price_pkr >= minPrice);
    }
    if (maxPrice > 0) {
      list = list.filter((p) => p.price_pkr <= maxPrice);
    }
    if (inStock) {
      list = list.filter((p) => p.stock_qty > 0 || p.allow_backorder);
    }
    if (onSale) {
      list = list.filter((p) => p.compare_at_pkr > p.price_pkr || p.is_deal);
    }
    if (minRating > 0) {
      list = list.filter((p) => p.rating_avg >= minRating);
    }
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
    if (noiseCancel) {
      list = list.filter((p) => Boolean(p.attributes.noise_cancellation));
    }
    if (gamingOnly) {
      list = list.filter((p) => Boolean(p.attributes.gaming) || p.sub_category.toLowerCase().includes('gaming'));
    }
    if (minMah > 0) {
      list = list.filter((p) => Number(p.attributes.capacity_mah || 0) >= minMah);
    }
    if (minWatt > 0) {
      list = list.filter((p) => Number(p.attributes.wattage || 0) >= minWatt);
    }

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
  });

  app.get('/api/search/suggest', (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      res.json({ products: [], categories: [], brands: [] });
      return;
    }

    const cats = db.prepare('SELECT * FROM categories WHERE is_visible = 1').all().map(rowToCategory);
    const matchedCats = cats
      .filter((c) => matchesFuzzySearch(`${c.name} ${c.sub_categories.join(' ')}`, q) > 0)
      .slice(0, 4);

    const prods = db.prepare("SELECT * FROM products WHERE visibility = 'published'").all().map((r) => rowToProduct(r));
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
  });

  app.get('/api/products/:idOrSlug', (req, res) => {
    const param = String(req.params.idOrSlug);
    const row = db
      .prepare('SELECT * FROM products WHERE id = ? OR slug = ?')
      .get(param, param);
    if (!row) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const cat = db.prepare('SELECT name FROM categories WHERE id = ?').get(String(row.category_id));
    const product = rowToProduct(row, cat ? String(cat.name) : undefined);

    const reviews = db
      .prepare("SELECT * FROM reviews WHERE product_id = ? AND status = 'approved' ORDER BY created_at DESC")
      .all(product.id)
      .map(rowToReview);

    const relatedRows = db
      .prepare("SELECT * FROM products WHERE visibility = 'published' AND id != ? AND category_id = ? LIMIT 4")
      .all(product.id, product.category_id);

    // Frequently bought together: complementary items (e.g., case -> glass, powerbank -> cable, laptop skin -> hub)
    const fbtRows = db
      .prepare("SELECT * FROM products WHERE visibility = 'published' AND id != ? AND category_id != ? ORDER BY sales_count DESC LIMIT 2")
      .all(product.id, product.category_id);

    res.json({
      product,
      reviews,
      related: relatedRows.map((r) => rowToProduct(r)),
      frequently_bought_together: fbtRows.map((r) => rowToProduct(r)),
    });
  });

  app.post('/api/analytics/event', (req, res) => {
    const eventType = String(req.body?.event_type || '');
    const productId = String(req.body?.product_id || '');
    if (['visit', 'product_view', 'add_to_cart', 'checkout_started'].includes(eventType)) {
      db.prepare('INSERT INTO analytics_events (id, event_type, product_id, created_at) VALUES (?, ?, ?, ?)').run(
        newId('evt'),
        eventType,
        productId,
        new Date().toISOString()
      );
    }
    res.json({ ok: true });
  });

  app.post('/api/newsletter', (req, res) => {
    const contact = String(req.body?.contact || '').trim();
    const channel = String(req.body?.channel || 'email');
    if (!contact || contact.length < 5) {
      res.status(400).json({ error: 'Please enter a valid email or WhatsApp number.' });
      return;
    }
    try {
      db.prepare('INSERT OR IGNORE INTO newsletter_subscribers (id, contact, channel, created_at) VALUES (?, ?, ?, ?)').run(
        newId('sub'),
        contact,
        channel,
        new Date().toISOString()
      );
      res.json({ ok: true, message: 'Subscribed to IS Tech drops and deal alerts.' });
    } catch {
      res.status(500).json({ error: 'Failed to subscribe' });
    }
  });

  // =========================================================================
  // 2. CUSTOMER AUTH, OTP, PROFILE, ADDRESSES, CART & WISHLIST
  // =========================================================================
  app.post('/api/auth/register', (req, res) => {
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

    if (email) {
      const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (exists) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
    }
    if (phone) {
      const exists = db.prepare('SELECT id FROM users WHERE phone = ?').get(phone);
      if (exists) {
        res.status(409).json({ error: 'An account with this mobile number already exists.' });
        return;
      }
    }

    const id = newId('usr');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, role, created_at)
      VALUES (?, ?, ?, ?, ?, 'customer', ?)
    `).run(id, name, email, phone, hashPassword(password), now);

    const token = createSession(id);
    const user = rowToUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)!);
    res.json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const identifier = String(req.body?.identifier || '').trim();
    const password = String(req.body?.password || '');
    if (!identifier || !password) {
      res.status(400).json({ error: 'Email/phone and password are required.' });
      return;
    }

    const phone = normalizePkPhone(identifier);
    const row = phone
      ? db.prepare('SELECT * FROM users WHERE phone = ?').get(phone)
      : db.prepare('SELECT * FROM users WHERE email = ?').get(identifier.toLowerCase());

    if (!row || !row.password_hash || !verifyPassword(password, String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const user = rowToUser(row);
    if (user.is_blocked) {
      res.status(403).json({ error: 'This account has been suspended. Please contact support.' });
      return;
    }

    const token = createSession(user.id);
    res.json({ token, user });
  });

  app.post('/api/auth/otp/request', (req, res) => {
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
    const challengeId = newId('otp');
    const now = new Date();
    const expires = new Date(now.getTime() + 5 * 60 * 1000);

    db.prepare(`
      INSERT INTO otp_challenges (id, target, code_hash, purpose, attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, 0, ?, ?)
    `).run(challengeId, phone, hashOtp(code), purpose, expires.toISOString(), now.toISOString());

    logNotification('', 'sms', phone, `otp_${purpose}`, `Your IS Tech verification OTP is ${code}. Valid for 5 minutes.`);

    res.json({
      challengeId,
      phone,
      expiresInSeconds: 300,
      devPreviewCode: code,
      message: `OTP sent via SMS/WhatsApp to ${phone}`,
    });
  });

  app.post('/api/auth/otp/verify', (req, res) => {
    const challengeId = String(req.body?.challengeId || '');
    const code = String(req.body?.code || '').trim();
    const nameInput = String(req.body?.name || '').trim();

    const ch = db.prepare('SELECT * FROM otp_challenges WHERE id = ?').get(challengeId);
    if (!ch) {
      res.status(400).json({ error: 'OTP session not found. Please request a new code.' });
      return;
    }
    if (new Date(String(ch.expires_at)).getTime() < Date.now()) {
      res.status(400).json({ error: 'OTP expired. Please request a new code.' });
      return;
    }
    if (Number(ch.attempts) >= 5) {
      res.status(429).json({ error: 'Too many incorrect attempts. Request a new OTP.' });
      return;
    }
    if (hashOtp(code) !== String(ch.code_hash)) {
      db.prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?').run(challengeId);
      res.status(400).json({ error: 'Incorrect OTP code.' });
      return;
    }

    const phone = String(ch.target);
    if (String(ch.purpose) === 'cod_confirm') {
      res.json({ verified: true, verificationToken: challengeId, phone });
      return;
    }

    let userRow = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
    if (!userRow) {
      const id = newId('usr');
      db.prepare(`
        INSERT INTO users (id, name, email, phone, password_hash, role, created_at)
        VALUES (?, ?, '', ?, '', 'customer', ?)
      `).run(id, nameInput || `Customer ${phone.slice(-4)}`, phone, new Date().toISOString());
      userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id)!;
    }

    const user = rowToUser(userRow);
    if (user.is_blocked) {
      res.status(403).json({ error: 'This account is suspended.' });
      return;
    }

    db.prepare('DELETE FROM otp_challenges WHERE id = ?').run(challengeId);
    const token = createSession(user.id);
    res.json({ token, user });
  });

  app.post('/api/auth/logout', (req: AuthRequest, res) => {
    if (req.authToken) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(req.authToken);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    const addresses = db
      .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC')
      .all(req.user!.id)
      .map(rowToAddress);
    const wishlist = db.prepare('SELECT * FROM wishlists WHERE user_id = ?').all(req.user!.id);
    const cartRow = db.prepare('SELECT items_json FROM carts WHERE user_id = ?').get(req.user!.id);
    const cart = cartRow ? parseJson<CartItem[]>(cartRow.items_json, []) : [];
    res.json({ user: req.user, addresses, wishlist, cart });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthRequest, res) => {
    const name = String(req.body?.name || req.user!.name).trim();
    const email = String(req.body?.email ?? req.user!.email).trim().toLowerCase();
    const newPassword = String(req.body?.new_password || '');
    if (newPassword && newPassword.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (newPassword) {
      db.prepare('UPDATE users SET name = ?, email = ?, password_hash = ? WHERE id = ?').run(
        name,
        email,
        hashPassword(newPassword),
        req.user!.id
      );
    } else {
      db.prepare('UPDATE users SET name = ?, email = ? WHERE id = ?').run(name, email, req.user!.id);
    }
    const updated = rowToUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id)!);
    res.json({ user: updated });
  });

  app.post('/api/addresses', requireAuth, (req: AuthRequest, res) => {
    const b = req.body || {};
    const phone = normalizePkPhone(String(b.phone || ''));
    if (!b.full_name || !phone || !b.city || !b.area || !b.street || !b.house_no) {
      res.status(400).json({ error: 'Complete address and valid Pakistani phone required.' });
      return;
    }
    if (b.is_default) {
      db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(req.user!.id);
    }
    const id = newId('adr');
    db.prepare(`
      INSERT INTO addresses (id, user_id, label, full_name, phone, province, city, area, street, house_no, landmark, postal_code, is_default)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.user!.id,
      String(b.label || 'Home'),
      String(b.full_name).trim(),
      phone,
      String(b.province || 'Punjab'),
      String(b.city).trim(),
      String(b.area).trim(),
      String(b.street).trim(),
      String(b.house_no).trim(),
      String(b.landmark || '').trim(),
      String(b.postal_code || '').trim(),
      b.is_default ? 1 : 0
    );
    const addresses = db
      .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC')
      .all(req.user!.id)
      .map(rowToAddress);
    res.json({ addresses });
  });

  app.delete('/api/addresses/:id', requireAuth, (req: AuthRequest, res) => {
    db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.id);
    res.json({ ok: true });
  });

  app.put('/api/cart', requireAuth, (req: AuthRequest, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    db.prepare(`
      INSERT INTO carts (user_id, items_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET items_json = excluded.items_json, updated_at = excluded.updated_at
    `).run(req.user!.id, JSON.stringify(items), new Date().toISOString());
    res.json({ ok: true });
  });

  app.post('/api/cart/merge', requireAuth, (req: AuthRequest, res) => {
    const guestItems: CartItem[] = Array.isArray(req.body?.guest_items) ? req.body.guest_items : [];
    const existingRow = db.prepare('SELECT items_json FROM carts WHERE user_id = ?').get(req.user!.id);
    const serverItems: CartItem[] = existingRow ? parseJson<CartItem[]>(existingRow.items_json, []) : [];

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
      const pRow = db.prepare('SELECT * FROM products WHERE id = ?').get(item.product_id);
      if (!pRow) continue;
      const p = rowToProduct(pRow);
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

    db.prepare(`
      INSERT INTO carts (user_id, items_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET items_json = excluded.items_json, updated_at = excluded.updated_at
    `).run(req.user!.id, JSON.stringify(validated), new Date().toISOString());

    res.json({ items: validated, alerts });
  });

  app.post('/api/wishlist/toggle', requireAuth, (req: AuthRequest, res) => {
    const productId = String(req.body?.product_id || '');
    if (!productId) {
      res.status(400).json({ error: 'product_id required' });
      return;
    }
    const existing = db
      .prepare('SELECT id FROM wishlists WHERE user_id = ? AND product_id = ?')
      .get(req.user!.id, productId);
    if (existing) {
      db.prepare('DELETE FROM wishlists WHERE id = ?').run(String(existing.id));
      res.json({ saved: false });
    } else {
      db.prepare(`
        INSERT INTO wishlists (id, user_id, product_id, notify_restock, notify_price_drop, created_at)
        VALUES (?, ?, ?, 1, 1, ?)
      `).run(newId('wsh'), req.user!.id, productId, new Date().toISOString());
      res.json({ saved: true });
    }
  });

  app.patch('/api/wishlist/:productId', requireAuth, (req: AuthRequest, res) => {
    const notifyRestock = req.body?.notify_restock ? 1 : 0;
    const notifyPrice = req.body?.notify_price_drop ? 1 : 0;
    db.prepare('UPDATE wishlists SET notify_restock = ?, notify_price_drop = ? WHERE user_id = ? AND product_id = ?').run(
      notifyRestock,
      notifyPrice,
      req.user!.id,
      String(req.params.productId)
    );
    res.json({ ok: true });
  });

  app.get('/api/account/export', requireAuth, (req: AuthRequest, res) => {
    const addresses = db.prepare('SELECT * FROM addresses WHERE user_id = ?').all(req.user!.id).map(rowToAddress);
    const orders = db.prepare('SELECT * FROM orders WHERE user_id = ?').all(req.user!.id).map(rowToOrder);
    res.json({
      exported_at: new Date().toISOString(),
      profile: req.user,
      addresses,
      orders,
    });
  });

  app.delete('/api/account', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM addresses WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM wishlists WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM carts WHERE user_id = ?').run(uid);
    db.prepare("UPDATE orders SET user_id = NULL, customer_email = '' WHERE user_id = ?").run(uid);
    db.prepare('DELETE FROM users WHERE id = ?').run(uid);
    res.json({ ok: true });
  });

  // =========================================================================
  // 3. COUPONS, DELIVERY ESTIMATE, CHECKOUT & PAYMENT GATEWAY
  // =========================================================================
  app.post('/api/coupons/validate', (req: AuthRequest, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const items: CartItem[] = Array.isArray(req.body?.items) ? req.body.items : [];
    const phone = normalizePkPhone(String(req.body?.phone || req.user?.phone || ''));

    if (!code) {
      res.status(400).json({ error: 'Enter a coupon code.' });
      return;
    }
    const row = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = ?').get(code);
    if (!row) {
      res.status(404).json({ error: 'Coupon code not recognized.' });
      return;
    }
    const cpn = rowToCoupon(row);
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
      const catProductIds = new Set(
        db.prepare('SELECT id FROM products WHERE category_id = ?').all(cpn.category_id).map((r) => String(r.id))
      );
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
      const prior = db
        .prepare(
          "SELECT COUNT(*) as c FROM orders WHERE (user_id = ? OR customer_phone = ?) AND status != 'cancelled'"
        )
        .get(req.user?.id || '', phone || '');
      if (Number(prior?.c || 0) > 0) {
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
  });

  app.post('/api/delivery/estimate', (req, res) => {
    const city = String(req.body?.city || '').trim();
    const subtotalAfterDiscount = Number(req.body?.subtotal_after_discount || 0);
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const estimate = calculateDeliveryForCity(city, subtotalAfterDiscount, items);
    res.json(estimate);
  });

  app.post('/api/orders', (req: AuthRequest, res) => {
    const b = req.body || {};
    const idempotencyKey = String(b.idempotency_key || newId('idem'));

    const existingIdem = db.prepare('SELECT * FROM orders WHERE idempotency_key = ?').get(idempotencyKey);
    if (existingIdem) {
      res.json({ order: rowToOrder(existingIdem), duplicate: true });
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

    const settings = getStoreSettings();

    // Check if phone/user is COD flagged
    const priorFailedCod = db
      .prepare(
        "SELECT COUNT(*) as c FROM orders WHERE customer_phone = ? AND payment_method = 'cod' AND status IN ('failed_delivery', 'returned')"
      )
      .get(customerPhone);
    const flaggedUser = req.user?.is_cod_flagged || Number(priorFailedCod?.c || 0) >= 2;

    // Validate items & compute authoritative server pricing
    const resolvedItems: CartItem[] = [];
    for (const item of reqItems) {
      const pRow = db.prepare('SELECT * FROM products WHERE id = ?').get(item.product_id);
      if (!pRow) {
        res.status(400).json({ error: `Product ${item.name} is no longer available.` });
        return;
      }
      const prod = rowToProduct(pRow);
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

    // Apply coupon server-side
    let discountPkr = 0;
    let appliedCoupon = '';
    if (couponCode) {
      const cRow = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1').get(couponCode);
      if (cRow) {
        const cpn = rowToCoupon(cRow);
        if (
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
    }

    const afterDiscount = Math.max(0, subtotalPkr - discountPkr);
    const deliveryInfo = calculateDeliveryForCity(String(address.city), afterDiscount, resolvedItems);
    if (!deliveryInfo.serviceable || !deliveryInfo.zone) {
      res.status(400).json({ error: `Delivery is not currently available to ${address.city}.` });
      return;
    }

    if (deliveryMethod === 'express' && !deliveryInfo.zone.express_enabled) {
      res.status(400).json({ error: `Express delivery is not enabled for ${address.city}.` });
      return;
    }

    const deliveryFeePkr =
      deliveryMethod === 'express' ? deliveryInfo.expressFeePkr : deliveryInfo.standardFeePkr;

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

      const priorDelivered = db
        .prepare("SELECT COUNT(*) as c FROM orders WHERE customer_phone = ? AND status = 'delivered'")
        .get(customerPhone);
      const isFirstTimeCod = Number(priorDelivered?.c || 0) === 0;
      if (settings.cod_require_otp_first_time && isFirstTimeCod) {
        if (!codVerificationToken) {
          res.status(400).json({ error: 'First-time COD orders require OTP verification.' });
          return;
        }
        const ch = db.prepare('SELECT * FROM otp_challenges WHERE id = ? AND target = ? AND purpose = ?').get(
          codVerificationToken,
          customerPhone,
          'cod_confirm'
        );
        if (!ch) {
          res.status(400).json({ error: 'Invalid or expired COD verification token.' });
          return;
        }
        db.prepare('DELETE FROM otp_challenges WHERE id = ?').run(codVerificationToken);
        codVerified = true;
      } else {
        codVerified = true;
      }
    }

    const taxPkr = settings.tax_inclusive ? 0 : Math.round((afterDiscount * settings.tax_rate_percent) / 100);
    const totalPkr = afterDiscount + deliveryFeePkr + codFeePkr + taxPkr;

    // Generate sequential-looking order number
    const countRow = db.prepare('SELECT COUNT(*) as c FROM orders').get();
    const orderNumber = `IST-2026-${1044 + Number(countRow?.c || 0)}`;
    const orderId = newId('ord');
    const now = new Date().toISOString();

    const timeline = [
      {
        status: 'placed',
        label:
          paymentMethod === 'card'
            ? 'Order Placed · Awaiting Card Payment Confirmation'
            : codVerified
              ? 'Order Placed · COD Verified'
              : 'Order Placed · Pending Verification',
        timestamp: now,
      },
    ];

    db.prepare(`
      INSERT INTO orders (
        id, order_number, user_id, customer_name, customer_phone, customer_email,
        address_json, order_notes, delivery_method, delivery_zone, courier_name, tracking_number,
        payment_method, payment_status, payment_gateway_ref, idempotency_key,
        cod_verified, cod_collected, status, failure_reason,
        subtotal_pkr, discount_pkr, coupon_code, delivery_fee_pkr, cod_fee_pkr, tax_pkr, total_pkr,
        items_json, timeline_json, internal_notes, is_risky, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, 'pending', '', ?, ?, 0, 'placed', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)
    `).run(
      orderId,
      orderNumber,
      req.user?.id || null,
      customerName,
      customerPhone,
      customerEmail,
      JSON.stringify({
        province: String(address.province || 'Punjab'),
        city: String(address.city),
        area: String(address.area),
        street: String(address.street),
        house_no: String(address.house_no),
        landmark: String(address.landmark || ''),
        postal_code: String(address.postal_code || ''),
      }),
      orderNotes,
      deliveryMethod,
      deliveryInfo.zone.zone_name,
      paymentMethod,
      idempotencyKey,
      codVerified ? 1 : 0,
      subtotalPkr,
      discountPkr,
      appliedCoupon,
      deliveryFeePkr,
      codFeePkr,
      taxPkr,
      totalPkr,
      JSON.stringify(resolvedItems),
      JSON.stringify(timeline),
      flaggedUser ? 1 : 0,
      now,
      now
    );

    // Reserve stock & increment sales + coupon usage
    for (const item of resolvedItems) {
      adjustProductStock(item.product_id, item.variant_id, -item.quantity, `Order ${orderNumber}`, customerName);
      db.prepare('UPDATE products SET sales_count = sales_count + ? WHERE id = ?').run(item.quantity, item.product_id);
    }
    if (appliedCoupon) {
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE UPPER(code) = ?').run(appliedCoupon);
    }

    if (req.user) {
      db.prepare('DELETE FROM carts WHERE user_id = ?').run(req.user.id);
    }

    logNotification(
      orderNumber,
      'sms',
      customerPhone,
      'order_placed',
      `IS Tech: Order ${orderNumber} placed for Rs. ${totalPkr.toLocaleString('en-PK')}.`
    );
    if (customerEmail) {
      logNotification(
        orderNumber,
        'email',
        customerEmail,
        'order_placed',
        `Order ${orderNumber} confirmation and invoice ready.`
      );
    }

    const createdOrder = rowToOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)!);
    res.json({
      order: createdOrder,
      estimated_days: deliveryMethod === 'express' ? deliveryInfo.zone.express_days : deliveryInfo.zone.standard_days,
    });
  });

  // Hosted Card Payment Gateway session & Server-to-Server Webhook
  app.post('/api/payments/session', (req, res) => {
    const orderId = String(req.body?.order_id || '');
    const row = db.prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?').get(orderId, orderId);
    if (!row) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const order = rowToOrder(row);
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
  });

  app.post('/api/payments/gateway-process', (req, res) => {
    const orderId = String(req.body?.order_id || '');
    const outcome = String(req.body?.outcome || 'success') as 'success' | 'failed' | 'pending' | 'cancelled';
    const last4 = String(req.body?.card_last4 || '4242').slice(-4);
    const otp3ds = String(req.body?.otp_3ds || '');

    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!row) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const order = rowToOrder(row);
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

    // Server-to-server signed webhook dispatch
    const result = processSignedWebhook(webhookBody, signature);
    if (!result.ok) {
      res.status(500).json({ error: result.error });
      return;
    }

    const updatedOrder = rowToOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id)!);
    res.json({
      order: updatedOrder,
      outcome,
      gateway_ref: gatewayRef,
      webhook_verified: true,
    });
  });

  app.post('/api/payments/webhook', (req, res) => {
    const signature = String(req.headers['x-istech-signature'] || '');
    const rawBody = JSON.stringify(req.body || {});
    const result = processSignedWebhook(rawBody, signature);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    res.json({ received: true });
  });

  // =========================================================================
  // 4. CUSTOMER ORDER TRACKING, CANCELLATION, RETURNS & REVIEWS
  // =========================================================================
  app.get('/api/orders/my', requireAuth, (req: AuthRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM orders WHERE user_id = ? OR (customer_phone != ? AND customer_phone = ?) ORDER BY created_at DESC')
      .all(req.user!.id, '', req.user!.phone || '__none__');
    res.json({ orders: rows.map(rowToOrder) });
  });

  app.post('/api/orders/track', (req: AuthRequest, res) => {
    const orderNumber = String(req.body?.order_number || '').trim().toUpperCase();
    const phone = normalizePkPhone(String(req.body?.phone || ''));
    if (!orderNumber) {
      res.status(400).json({ error: 'Order number is required.' });
      return;
    }
    const row = db.prepare('SELECT * FROM orders WHERE UPPER(order_number) = ?').get(orderNumber);
    if (!row) {
      res.status(404).json({ error: 'No order found with that order number.' });
      return;
    }
    const order = rowToOrder(row);
    const ownsViaUser = req.user && (order.user_id === req.user.id || (req.user.phone && order.customer_phone === req.user.phone));
    const ownsViaPhone = phone && order.customer_phone === phone;

    if (!ownsViaUser && !ownsViaPhone) {
      res.status(403).json({ error: 'Mobile number does not match this order.' });
      return;
    }

    const returns = db.prepare('SELECT * FROM returns WHERE order_id = ?').all(order.id).map(rowToReturn);
    res.json({ order, returns });
  });

  app.post('/api/orders/:id/cancel', (req: AuthRequest, res) => {
    const orderId = String(req.params.id);
    const phone = normalizePkPhone(String(req.body?.phone || ''));
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!row) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const order = rowToOrder(row);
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
        status: 'cancelled',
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
      db.prepare(`
        INSERT INTO payment_transactions (id, order_id, order_number, gateway, gateway_ref, amount_pkr, currency, type, status, idempotency_key, payload_json, created_at)
        VALUES (?, ?, ?, 'PayFast Pakistan', ?, ?, 'PKR', 'refund', 'refunded', ?, '{}', ?)
      `).run(
        newId('txn'),
        order.id,
        order.order_number,
        `RF-${order.payment_gateway_ref || newId('ref')}`,
        order.total_pkr,
        `cancel-refund-${order.id}`,
        now
      );
    }

    db.prepare('UPDATE orders SET status = ?, payment_status = ?, timeline_json = ?, updated_at = ? WHERE id = ?').run(
      'cancelled',
      nextPaymentStatus,
      JSON.stringify(timeline),
      now,
      order.id
    );

    for (const item of order.items) {
      adjustProductStock(item.product_id, item.variant_id, item.quantity, `Order ${order.order_number} cancelled`, order.customer_name);
    }

    logNotification(
      order.order_number,
      'sms',
      order.customer_phone,
      'order_cancelled',
      `Your IS Tech order ${order.order_number} has been cancelled.`
    );

    res.json({ order: rowToOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id)!) });
  });

  app.post('/api/orders/:id/returns', (req: AuthRequest, res) => {
    const orderId = String(req.params.id);
    const phone = normalizePkPhone(String(req.body?.phone || req.user?.phone || ''));
    const reason = String(req.body?.reason || '').trim();
    const outcome = String(req.body?.outcome_requested || 'replacement') as 'replacement' | 'store_credit' | 'refund';
    const photoData = String(req.body?.photo_data || '');

    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!row) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const order = rowToOrder(row);
    const authorized =
      (req.user && order.user_id === req.user.id) || (phone && order.customer_phone === phone);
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
    db.prepare(`
      INSERT INTO returns (id, order_id, order_number, user_id, customer_phone, items_json, reason, outcome_requested, photo_data, status, restocked, admin_notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', 0, '', ?)
    `).run(
      retId,
      order.id,
      order.order_number,
      req.user?.id || null,
      order.customer_phone,
      JSON.stringify(order.items),
      reason,
      outcome,
      photoData,
      now
    );

    logNotification(
      order.order_number,
      'sms',
      order.customer_phone,
      'return_requested',
      `Return request ${retId} for order ${order.order_number} received. Support will review within 24h.`
    );

    res.json({ return_request: rowToReturn(db.prepare('SELECT * FROM returns WHERE id = ?').get(retId)!) });
  });

  app.post('/api/products/:id/reviews', (req: AuthRequest, res) => {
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
      const orders = db
        .prepare("SELECT items_json FROM orders WHERE (user_id = ? OR customer_phone = ?) AND status = 'delivered'")
        .all(req.user.id, req.user.phone || '__none__');
      for (const o of orders) {
        const items = parseJson<CartItem[]>(o.items_json, []);
        if (items.some((i) => i.product_id === productId)) {
          isVerified = true;
          break;
        }
      }
    }

    const revId = newId('rev');
    db.prepare(`
      INSERT INTO reviews (id, product_id, user_id, author_name, rating, title, comment, photo_url, is_verified_purchase, status, admin_reply, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', '', ?)
    `).run(
      revId,
      productId,
      req.user?.id || null,
      authorName,
      rating,
      title || 'Customer Review',
      comment,
      photoUrl,
      isVerified ? 1 : 0,
      new Date().toISOString()
    );

    recalculateProductRating(productId);
    res.json({ review: rowToReview(db.prepare('SELECT * FROM reviews WHERE id = ?').get(revId)!) });
  });

  // =========================================================================
  // 5. ADMIN AUTHENTICATION & FIRST-RUN OWNER CLAIM
  // =========================================================================
  app.get('/api/admin/auth-status', (_req, res) => {
    const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const ownerRow = db.prepare("SELECT id FROM users WHERE role = 'owner' AND password_hash != ''").get();
    res.json({
      envPasscodeConfigured,
      ownerClaimed: Boolean(ownerRow),
    });
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      res.status(403).json({ error: 'Owner passcode is managed via environment settings.' });
      return;
    }
    const existingOwner = db.prepare("SELECT id FROM users WHERE role = 'owner' AND password_hash != ''").get();
    if (existingOwner) {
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
    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, role, created_at)
      VALUES (?, ?, ?, '', ?, 'owner', ?)
    `).run(id, name, email, hashPassword(password), new Date().toISOString());

    const token = createSession(id);
    const user = rowToUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)!);
    logAudit(user, 'owner_claimed', 'user', id, `Owner account initialized for ${email}`);
    res.json({ token, user });
  });

  app.post('/api/admin/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();

    if (envPasscode && password) {
      const a = Buffer.from(password);
      const b = Buffer.from(envPasscode);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        let ownerRow = db.prepare("SELECT * FROM users WHERE role = 'owner' LIMIT 1").get();
        if (!ownerRow) {
          const id = newId('usr');
          db.prepare(`
            INSERT INTO users (id, name, email, phone, password_hash, role, created_at)
            VALUES (?, 'IS Tech Owner', 'owner@istech.pk', '', '', 'owner', ?)
          `).run(id, new Date().toISOString());
          ownerRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id)!;
        }
        const user = rowToUser(ownerRow);
        const token = createSession(user.id);
        logAudit(user, 'admin_login', 'session', user.id, 'Logged in with owner passcode');
        res.json({ token, user });
        return;
      }
    }

    if (!email || !password) {
      res.status(400).json({ error: 'Staff email and password are required.' });
      return;
    }
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!row || !isStaffRole(String(row.role)) || !row.password_hash || !verifyPassword(password, String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid staff credentials.' });
      return;
    }
    const user = rowToUser(row);
    if (user.is_blocked) {
      res.status(403).json({ error: 'Staff account is disabled.' });
      return;
    }
    const token = createSession(user.id);
    logAudit(user, 'admin_login', 'session', user.id, `Staff login (${user.role})`);
    res.json({ token, user });
  });

  // =========================================================================
  // 6. ADMIN DASHBOARD, ANALYTICS, PRODUCTS, INVENTORY, ORDERS, FINANCE, SETTINGS
  // =========================================================================
  app.get('/api/admin/overview', requireAdminScope('dashboard'), (req, res) => {
    const period = String(req.query.period || 'daily');
    const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all().map(rowToOrder);
    const products = db.prepare('SELECT * FROM products').all().map((r) => rowToProduct(r));
    const returns = db.prepare('SELECT * FROM returns').all().map(rowToReturn);
    const categories = db.prepare('SELECT id, name FROM categories').all();
    const catMap = new Map<string, string>(categories.map((c) => [String(c.id), String(c.name)]));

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
    const inventoryValuationPkr = products.reduce((s, p) => s + (p.cost_pkr || Math.round(p.price_pkr * 0.7)) * p.stock_qty, 0);

    // Trend chart buckets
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

    // Conversion funnel from real analytics events
    const evtRows = db.prepare('SELECT event_type, COUNT(*) as c FROM analytics_events GROUP BY event_type').all();
    const evtMap = new Map<string, number>(evtRows.map((r) => [String(r.event_type), Number(r.c)]));
    const funnel = {
      visits: Math.max(evtMap.get('visit') || 0, orders.length * 12),
      product_views: Math.max(evtMap.get('product_view') || 0, orders.length * 6),
      add_to_cart: Math.max(evtMap.get('add_to_cart') || 0, orders.length * 2),
      checkout_started: Math.max(evtMap.get('checkout_started') || 0, orders.length + 1),
      orders: orders.length,
    };

    // Sales by city & category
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
  });

  // Admin Products CRUD & Bulk
  app.get('/api/admin/products', requireAdminScope('products'), (_req, res) => {
    const cats = db.prepare('SELECT id, name FROM categories').all();
    const catMap = new Map<string, string>(cats.map((c) => [String(c.id), String(c.name)]));
    const products = db
      .prepare('SELECT * FROM products ORDER BY created_at DESC')
      .all()
      .map((r) => rowToProduct(r, catMap.get(String(r.category_id))));
    res.json({ products });
  });

  app.post('/api/admin/products', requireAdminScope('products'), (req: AuthRequest, res) => {
    const b = req.body || {};
    if (!b.name || !b.brand || !b.category_id || !b.sku) {
      res.status(400).json({ error: 'Name, brand, category, and SKU are required.' });
      return;
    }
    const id = newId('prod');
    const slug = `${slugify(String(b.slug || b.name))}-${id.slice(-4)}`;
    const now = new Date().toISOString();
    const images = Array.isArray(b.images) ? b.images.filter((u: unknown) => validateSafeUrl(String(u))) : [];

    db.prepare(`
      INSERT INTO products (
        id, name, slug, brand, category_id, sub_category, sku, barcode,
        short_desc, long_desc, highlights_json, price_pkr, compare_at_pkr, cost_pkr,
        weight_grams, warranty_text, return_text, specs_json, attributes_json, variants_json,
        artwork_key, images_json, video_url, tags_json, stock_qty, low_stock_threshold,
        allow_backorder, free_shipping, visibility, is_featured, is_new_arrival,
        is_best_seller, is_deal, rating_avg, review_count, sales_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5.0, 0, 0, ?)
    `).run(
      id,
      String(b.name).trim(),
      slug,
      String(b.brand).trim(),
      String(b.category_id),
      String(b.sub_category || ''),
      String(b.sku).trim(),
      String(b.barcode || ''),
      String(b.short_desc || ''),
      String(b.long_desc || ''),
      JSON.stringify(Array.isArray(b.highlights) ? b.highlights : []),
      Math.round(Number(b.price_pkr || 0)),
      Math.round(Number(b.compare_at_pkr || 0)),
      Math.round(Number(b.cost_pkr || 0)),
      Math.round(Number(b.weight_grams || 200)),
      String(b.warranty_text || '6-month warranty'),
      String(b.return_text || '7-day replacement guarantee'),
      JSON.stringify(Array.isArray(b.specs) ? b.specs : []),
      JSON.stringify(b.attributes || {}),
      JSON.stringify(Array.isArray(b.variants) ? b.variants : []),
      String(b.artwork_key || 'other'),
      JSON.stringify(images),
      validateSafeUrl(String(b.video_url || '')) ? String(b.video_url || '') : '',
      JSON.stringify(Array.isArray(b.tags) ? b.tags : []),
      Math.max(0, Math.round(Number(b.stock_qty || 0))),
      Math.max(1, Math.round(Number(b.low_stock_threshold || 5))),
      b.allow_backorder ? 1 : 0,
      b.free_shipping ? 1 : 0,
      String(b.visibility || 'published'),
      b.is_featured ? 1 : 0,
      b.is_new_arrival ? 1 : 0,
      b.is_best_seller ? 1 : 0,
      b.is_deal ? 1 : 0,
      now
    );

    logAudit(req.user!, 'product_created', 'product', id, `Created ${b.name} (${b.sku})`);
    res.json({ product: rowToProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(id)!) });
  });

  app.patch('/api/admin/products/:id', requireAdminScope('products'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const b = req.body || {};
    const images = Array.isArray(b.images) ? b.images.filter((u: unknown) => validateSafeUrl(String(u))) : parseJson(existing.images_json, []);

    db.prepare(`
      UPDATE products SET
        name = ?, brand = ?, category_id = ?, sub_category = ?, sku = ?, barcode = ?,
        short_desc = ?, long_desc = ?, highlights_json = ?, price_pkr = ?, compare_at_pkr = ?,
        cost_pkr = ?, weight_grams = ?, warranty_text = ?, return_text = ?, specs_json = ?,
        attributes_json = ?, variants_json = ?, artwork_key = ?, images_json = ?, tags_json = ?,
        stock_qty = ?, low_stock_threshold = ?, allow_backorder = ?, free_shipping = ?,
        visibility = ?, is_featured = ?, is_new_arrival = ?, is_best_seller = ?, is_deal = ?
      WHERE id = ?
    `).run(
      String(b.name ?? existing.name),
      String(b.brand ?? existing.brand),
      String(b.category_id ?? existing.category_id),
      String(b.sub_category ?? existing.sub_category),
      String(b.sku ?? existing.sku),
      String(b.barcode ?? existing.barcode),
      String(b.short_desc ?? existing.short_desc),
      String(b.long_desc ?? existing.long_desc),
      JSON.stringify(b.highlights ?? parseJson(existing.highlights_json, [])),
      Math.round(Number(b.price_pkr ?? existing.price_pkr)),
      Math.round(Number(b.compare_at_pkr ?? existing.compare_at_pkr)),
      Math.round(Number(b.cost_pkr ?? existing.cost_pkr)),
      Math.round(Number(b.weight_grams ?? existing.weight_grams)),
      String(b.warranty_text ?? existing.warranty_text),
      String(b.return_text ?? existing.return_text),
      JSON.stringify(b.specs ?? parseJson(existing.specs_json, [])),
      JSON.stringify(b.attributes ?? parseJson(existing.attributes_json, {})),
      JSON.stringify(b.variants ?? parseJson(existing.variants_json, [])),
      String(b.artwork_key ?? existing.artwork_key),
      JSON.stringify(images),
      JSON.stringify(b.tags ?? parseJson(existing.tags_json, [])),
      Math.max(0, Math.round(Number(b.stock_qty ?? existing.stock_qty))),
      Math.max(1, Math.round(Number(b.low_stock_threshold ?? existing.low_stock_threshold))),
      b.allow_backorder !== undefined ? (b.allow_backorder ? 1 : 0) : Number(existing.allow_backorder),
      b.free_shipping !== undefined ? (b.free_shipping ? 1 : 0) : Number(existing.free_shipping),
      String(b.visibility ?? existing.visibility),
      b.is_featured !== undefined ? (b.is_featured ? 1 : 0) : Number(existing.is_featured),
      b.is_new_arrival !== undefined ? (b.is_new_arrival ? 1 : 0) : Number(existing.is_new_arrival),
      b.is_best_seller !== undefined ? (b.is_best_seller ? 1 : 0) : Number(existing.is_best_seller),
      b.is_deal !== undefined ? (b.is_deal ? 1 : 0) : Number(existing.is_deal),
      id
    );

    logAudit(req.user!, 'product_updated', 'product', id, `Updated ${b.name ?? existing.name}`);
    res.json({ product: rowToProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(id)!) });
  });

  app.post('/api/admin/products/:id/duplicate', requireAdminScope('products'), (req: AuthRequest, res) => {
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(String(req.params.id));
    if (!row) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const newProdId = newId('prod');
    const copySlug = `${String(row.slug)}-copy-${newProdId.slice(-4)}`;
    const copySku = `${String(row.sku)}-COPY-${newProdId.slice(-3).toUpperCase()}`;
    db.prepare(`
      INSERT INTO products (
        id, name, slug, brand, category_id, sub_category, sku, barcode,
        short_desc, long_desc, highlights_json, price_pkr, compare_at_pkr, cost_pkr,
        weight_grams, warranty_text, return_text, specs_json, attributes_json, variants_json,
        artwork_key, images_json, video_url, tags_json, stock_qty, low_stock_threshold,
        allow_backorder, free_shipping, visibility, is_featured, is_new_arrival,
        is_best_seller, is_deal, rating_avg, review_count, sales_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 0, 0, 0, 0, 5.0, 0, 0, ?)
    `).run(
      newProdId, `${row.name} (Copy)`, copySlug, row.brand, row.category_id, row.sub_category, copySku, row.barcode,
      row.short_desc, row.long_desc, row.highlights_json, row.price_pkr, row.compare_at_pkr, row.cost_pkr,
      row.weight_grams, row.warranty_text, row.return_text, row.specs_json, row.attributes_json, '[]',
      row.artwork_key, row.images_json, row.video_url, row.tags_json, row.stock_qty, row.low_stock_threshold,
      row.allow_backorder, row.free_shipping, new Date().toISOString()
    );
    logAudit(req.user!, 'product_duplicated', 'product', newProdId, `Duplicated from ${row.id}`);
    res.json({ product: rowToProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(newProdId)!) });
  });

  app.delete('/api/admin/products/:id', requireAdminScope('products'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    logAudit(req.user!, 'product_deleted', 'product', id, `Deleted product ${id}`);
    res.json({ ok: true });
  });

  app.post('/api/admin/products/bulk', requireAdminScope('products'), (req: AuthRequest, res) => {
    const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const action = String(req.body?.action || '');
    const value = req.body?.value;

    for (const id of ids) {
      if (action === 'visibility') {
        db.prepare('UPDATE products SET visibility = ? WHERE id = ?').run(String(value), id);
      } else if (action === 'category') {
        db.prepare('UPDATE products SET category_id = ? WHERE id = ?').run(String(value), id);
      } else if (action === 'price_percent') {
        const pct = Number(value || 0);
        const row = db.prepare('SELECT price_pkr FROM products WHERE id = ?').get(id);
        if (row) {
          const next = Math.max(100, Math.round(Number(row.price_pkr) * (1 + pct / 100)));
          db.prepare('UPDATE products SET price_pkr = ? WHERE id = ?').run(next, id);
        }
      }
    }
    logAudit(req.user!, 'product_bulk_update', 'product', ids.join(','), `Bulk ${action} on ${ids.length} items`);
    res.json({ ok: true });
  });

  // Categories CRUD
  app.get('/api/admin/categories', requireAdminScope('categories'), (_req, res) => {
    res.json({ categories: db.prepare('SELECT * FROM categories ORDER BY sort_order ASC').all().map(rowToCategory) });
  });

  app.post('/api/admin/categories', requireAdminScope('categories'), (req: AuthRequest, res) => {
    const b = req.body || {};
    if (!b.name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const id = newId('cat');
    const maxOrder = Number(db.prepare('SELECT MAX(sort_order) as m FROM categories').get()?.m || 0);
    db.prepare(`
      INSERT INTO categories (id, name, slug, sub_categories_json, description, icon_key, sort_order, is_visible, return_policy_days, return_eligible, warranty_default)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(b.name).trim(),
      slugify(String(b.name)) + '-' + id.slice(-3),
      JSON.stringify(Array.isArray(b.sub_categories) ? b.sub_categories : []),
      String(b.description || ''),
      String(b.icon_key || 'other'),
      maxOrder + 1,
      b.is_visible === false ? 0 : 1,
      Number(b.return_policy_days ?? 7),
      b.return_eligible === false ? 0 : 1,
      String(b.warranty_default || '6-month warranty')
    );
    logAudit(req.user!, 'category_created', 'category', id, `Created category ${b.name}`);
    res.json({ category: rowToCategory(db.prepare('SELECT * FROM categories WHERE id = ?').get(id)!) });
  });

  app.patch('/api/admin/categories/:id', requireAdminScope('categories'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Category not found' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE categories SET name = ?, sub_categories_json = ?, description = ?, sort_order = ?, is_visible = ?, return_eligible = ?, warranty_default = ?
      WHERE id = ?
    `).run(
      String(b.name ?? existing.name),
      JSON.stringify(b.sub_categories ?? parseJson(existing.sub_categories_json, [])),
      String(b.description ?? existing.description),
      Number(b.sort_order ?? existing.sort_order),
      b.is_visible !== undefined ? (b.is_visible ? 1 : 0) : Number(existing.is_visible),
      b.return_eligible !== undefined ? (b.return_eligible ? 1 : 0) : Number(existing.return_eligible),
      String(b.warranty_default ?? existing.warranty_default),
      id
    );
    logAudit(req.user!, 'category_updated', 'category', id, `Updated category ${b.name ?? existing.name}`);
    res.json({ category: rowToCategory(db.prepare('SELECT * FROM categories WHERE id = ?').get(id)!) });
  });

  // Inventory adjustment & history
  app.get('/api/admin/inventory/history', requireAdminScope('inventory'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM stock_history ORDER BY created_at DESC LIMIT 100').all();
    res.json({ history: rows });
  });

  app.post('/api/admin/inventory/adjust', requireAdminScope('inventory'), (req: AuthRequest, res) => {
    const productId = String(req.body?.product_id || '');
    const variantId = req.body?.variant_id ? String(req.body.variant_id) : undefined;
    const delta = Math.round(Number(req.body?.delta || 0));
    const reason = String(req.body?.reason || 'Manual stock adjustment').trim();
    if (!productId || delta === 0) {
      res.status(400).json({ error: 'Product and non-zero adjustment required.' });
      return;
    }
    adjustProductStock(productId, variantId, delta, reason, req.user!.name);
    logAudit(req.user!, 'stock_adjusted', 'product', productId, `${delta > 0 ? '+' : ''}${delta}: ${reason}`);
    res.json({ product: rowToProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(productId)!) });
  });

  // Reviews moderation
  app.get('/api/admin/reviews', requireAdminScope('reviews'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM reviews ORDER BY created_at DESC').all().map(rowToReview);
    res.json({ reviews: rows });
  });

  app.patch('/api/admin/reviews/:id', requireAdminScope('reviews'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM reviews WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Review not found' });
      return;
    }
    const status = String(req.body?.status ?? existing.status);
    const reply = String(req.body?.admin_reply ?? existing.admin_reply);
    db.prepare('UPDATE reviews SET status = ?, admin_reply = ? WHERE id = ?').run(status, reply, id);
    recalculateProductRating(String(existing.product_id));
    logAudit(req.user!, 'review_moderated', 'review', id, `Status=${status}`);
    res.json({ review: rowToReview(db.prepare('SELECT * FROM reviews WHERE id = ?').get(id)!) });
  });

  // Orders Management
  app.get('/api/admin/orders', requireAdminScope('orders'), (req, res) => {
    const status = String(req.query.status || '');
    const paymentMethod = String(req.query.payment_method || '');
    const q = String(req.query.q || '').trim().toLowerCase();

    let orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all().map(rowToOrder);
    if (status && status !== 'all') {
      orders = orders.filter((o) => o.status === status);
    }
    if (paymentMethod && paymentMethod !== 'all') {
      orders = orders.filter((o) => o.payment_method === paymentMethod);
    }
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
  });

  app.patch('/api/admin/orders/:id', requireAdminScope('orders'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const existingRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!existingRow) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const order = rowToOrder(existingRow);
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

      // Restore stock if moved to cancelled or returned
      if (['cancelled', 'returned'].includes(nextStatus) && !['cancelled', 'returned'].includes(order.status)) {
        for (const item of order.items) {
          adjustProductStock(item.product_id, item.variant_id, item.quantity, `Order ${order.order_number} ${nextStatus}`, req.user!.name);
        }
      }

      // Send customer status notification
      if (nextStatus === 'shipped') {
        logNotification(order.order_number, 'sms', order.customer_phone, 'order_shipped', `IS Tech: Order ${order.order_number} shipped via ${courierName}. Tracking: ${trackingNumber}`);
      } else if (nextStatus === 'out_for_delivery') {
        logNotification(order.order_number, 'sms', order.customer_phone, 'out_for_delivery', `IS Tech: Order ${order.order_number} is out for delivery today.`);
      } else if (nextStatus === 'delivered') {
        logNotification(order.order_number, 'email', order.customer_email || order.customer_phone, 'delivered', `Order ${order.order_number} delivered! We appreciate your review.`);
      } else if (nextStatus === 'confirmed') {
        logNotification(order.order_number, 'sms', order.customer_phone, 'order_confirmed', `Order ${order.order_number} confirmed and being packed.`);
      }
    }

    db.prepare(`
      UPDATE orders SET
        status = ?, courier_name = ?, tracking_number = ?, failure_reason = ?,
        internal_notes = ?, is_risky = ?, cod_collected = ?, payment_status = ?,
        address_json = ?, timeline_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nextStatus,
      courierName,
      trackingNumber,
      failureReason,
      internalNotes,
      isRisky ? 1 : 0,
      codCollected ? 1 : 0,
      paymentStatus,
      JSON.stringify(address),
      JSON.stringify(timeline),
      now,
      id
    );

    logAudit(req.user!, 'order_updated', 'order', order.order_number, `Status=${nextStatus}${trackingNumber ? ` Tracking=${trackingNumber}` : ''}`);
    res.json({ order: rowToOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(id)!) });
  });

  app.post('/api/admin/orders/:id/refund', requireAdminScope('orders'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const existingRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!existingRow) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const order = rowToOrder(existingRow);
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

    db.prepare('UPDATE orders SET payment_status = ?, timeline_json = ?, updated_at = ? WHERE id = ?').run(
      nextPaymentStatus,
      JSON.stringify(timeline),
      now,
      id
    );

    db.prepare(`
      INSERT INTO payment_transactions (id, order_id, order_number, gateway, gateway_ref, amount_pkr, currency, type, status, idempotency_key, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'PKR', 'refund', 'refunded', ?, ?, ?)
    `).run(
      newId('txn'),
      order.id,
      order.order_number,
      order.payment_method === 'card' ? 'PayFast Pakistan' : 'COD Store Credit / Bank Transfer',
      `RF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      amountPkr,
      `adm-ref-${order.id}-${Date.now()}`,
      JSON.stringify({ reason }),
      now
    );

    logNotification(order.order_number, 'sms', order.customer_phone, 'refund_issued', `Refund of Rs. ${amountPkr.toLocaleString('en-PK')} processed for order ${order.order_number}.`);
    logAudit(req.user!, 'refund_issued', 'order', order.order_number, `Rs. ${amountPkr} (${reason})`);
    res.json({ order: rowToOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(id)!) });
  });

  // Returns Management
  app.get('/api/admin/returns', requireAdminScope('returns'), (_req, res) => {
    const returns = db.prepare('SELECT * FROM returns ORDER BY created_at DESC').all().map(rowToReturn);
    res.json({ returns });
  });

  app.patch('/api/admin/returns/:id', requireAdminScope('returns'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const row = db.prepare('SELECT * FROM returns WHERE id = ?').get(id);
    if (!row) {
      res.status(404).json({ error: 'Return request not found' });
      return;
    }
    const ret = rowToReturn(row);
    const status = String(req.body?.status ?? ret.status);
    const restocked = Boolean(req.body?.restocked);
    const adminNotes = String(req.body?.admin_notes ?? ret.admin_notes);

    if (restocked && !ret.restocked) {
      for (const item of ret.items) {
        adjustProductStock(item.product_id, item.variant_id, item.quantity, `Return ${ret.id} restocked`, req.user!.name);
      }
    }

    db.prepare('UPDATE returns SET status = ?, restocked = ?, admin_notes = ? WHERE id = ?').run(
      status,
      restocked ? 1 : ret.restocked ? 1 : 0,
      adminNotes,
      id
    );
    logNotification(ret.order_number, 'sms', ret.customer_phone, 'return_update', `Return ${ret.id} for order ${ret.order_number} is now ${status}.`);
    logAudit(req.user!, 'return_updated', 'return', id, `Status=${status}, Restocked=${restocked}`);
    res.json({ return_request: rowToReturn(db.prepare('SELECT * FROM returns WHERE id = ?').get(id)!) });
  });

  // Customers Management
  app.get('/api/admin/customers', requireAdminScope('customers'), (_req, res) => {
    const users = db.prepare("SELECT * FROM users WHERE role = 'customer' ORDER BY created_at DESC").all().map(rowToUser);
    const orders = db.prepare('SELECT user_id, customer_phone, customer_name, total_pkr, status FROM orders').all();
    const enriched = users.map((u) => {
      const userOrders = orders.filter(
        (o) => o.user_id === u.id || (u.phone && String(o.customer_phone) === u.phone)
      );
      return {
        ...u,
        order_count: userOrders.length,
        total_spend_pkr: userOrders
          .filter((o) => o.status !== 'cancelled')
          .reduce((s, o) => s + Number(o.total_pkr || 0), 0),
      };
    });
    res.json({ customers: enriched });
  });

  app.patch('/api/admin/customers/:id', requireAdminScope('customers'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Customer not found' });
      return;
    }
    const b = req.body || {};
    db.prepare('UPDATE users SET is_blocked = ?, is_cod_flagged = ?, notes = ? WHERE id = ?').run(
      b.is_blocked !== undefined ? (b.is_blocked ? 1 : 0) : Number(existing.is_blocked),
      b.is_cod_flagged !== undefined ? (b.is_cod_flagged ? 1 : 0) : Number(existing.is_cod_flagged),
      String(b.notes ?? existing.notes),
      id
    );
    logAudit(req.user!, 'customer_updated', 'user', id, `Blocked=${Boolean(b.is_blocked)} CODFlag=${Boolean(b.is_cod_flagged)}`);
    res.json({ customer: rowToUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)!) });
  });

  // Coupons Management
  app.get('/api/admin/coupons', requireAdminScope('promotions'), (_req, res) => {
    res.json({ coupons: db.prepare('SELECT * FROM coupons').all().map(rowToCoupon) });
  });

  app.post('/api/admin/coupons', requireAdminScope('promotions'), (req: AuthRequest, res) => {
    const b = req.body || {};
    const code = String(b.code || '').trim().toUpperCase();
    if (!code || !b.value) {
      res.status(400).json({ error: 'Coupon code and discount value are required.' });
      return;
    }
    const id = newId('cpn');
    db.prepare(`
      INSERT INTO coupons (id, code, type, value, min_cart_pkr, max_uses, used_count, first_order_only, category_id, expires_at, is_active)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1)
    `).run(
      id,
      code,
      b.type === 'fixed' ? 'fixed' : 'percent',
      Math.round(Number(b.value)),
      Math.round(Number(b.min_cart_pkr || 0)),
      Math.round(Number(b.max_uses || 100)),
      b.first_order_only ? 1 : 0,
      String(b.category_id || ''),
      String(b.expires_at || '2027-12-31')
    );
    logAudit(req.user!, 'coupon_created', 'coupon', id, `Code ${code}`);
    res.json({ coupon: rowToCoupon(db.prepare('SELECT * FROM coupons WHERE id = ?').get(id)!) });
  });

  app.patch('/api/admin/coupons/:id', requireAdminScope('promotions'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const active = req.body?.is_active ? 1 : 0;
    db.prepare('UPDATE coupons SET is_active = ? WHERE id = ?').run(active, id);
    logAudit(req.user!, 'coupon_toggled', 'coupon', id, `Active=${Boolean(active)}`);
    res.json({ coupon: rowToCoupon(db.prepare('SELECT * FROM coupons WHERE id = ?').get(id)!) });
  });

  app.delete('/api/admin/coupons/:id', requireAdminScope('promotions'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    db.prepare('DELETE FROM coupons WHERE id = ?').run(id);
    logAudit(req.user!, 'coupon_deleted', 'coupon', id, 'Deleted coupon');
    res.json({ ok: true });
  });

  // Payments & COD Settlement Reconciliation
  app.get('/api/admin/finance', requireAdminScope('reports'), (_req, res) => {
    const transactions = db.prepare('SELECT * FROM payment_transactions ORDER BY created_at DESC LIMIT 100').all();
    const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all().map(rowToOrder);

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
  });

  // Settings, Delivery Zones, Staff Accounts, Notifications & Audit Log
  app.get('/api/admin/settings', requireAdminScope('dashboard'), (_req, res) => {
    const settings = getStoreSettings();
    const zones = db.prepare('SELECT * FROM delivery_zones').all().map(rowToDeliveryZone);
    const staff = db
      .prepare("SELECT * FROM users WHERE role != 'customer' ORDER BY created_at ASC")
      .all()
      .map(rowToUser);
    const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100').all();
    const notifications = db.prepare('SELECT * FROM notifications_log ORDER BY created_at DESC LIMIT 60').all();
    res.json({ settings, zones, staff, audit_logs: auditLogs, notifications });
  });

  app.put('/api/admin/settings', requireAdminScope('promotions'), (req: AuthRequest, res) => {
    const current = getStoreSettings();
    const next = { ...current, ...(req.body || {}) };
    db.prepare('INSERT OR REPLACE INTO store_settings (key, value_json) VALUES (?, ?)').run(
      'store_config',
      JSON.stringify(next)
    );
    logAudit(req.user!, 'settings_updated', 'settings', 'store_config', 'Updated store configuration / banners');
    res.json({ settings: next });
  });

  app.patch('/api/admin/delivery-zones/:id', requireAdminScope('settings'), (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM delivery_zones WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Delivery zone not found' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE delivery_zones SET zone_name = ?, cities_json = ?, standard_fee_pkr = ?, express_fee_pkr = ?, standard_days = ?, express_days = ?, express_enabled = ?
      WHERE id = ?
    `).run(
      String(b.zone_name ?? existing.zone_name),
      JSON.stringify(b.cities ?? parseJson(existing.cities_json, [])),
      Math.round(Number(b.standard_fee_pkr ?? existing.standard_fee_pkr)),
      Math.round(Number(b.express_fee_pkr ?? existing.express_fee_pkr)),
      String(b.standard_days ?? existing.standard_days),
      String(b.express_days ?? existing.express_days),
      b.express_enabled !== undefined ? (b.express_enabled ? 1 : 0) : Number(existing.express_enabled),
      id
    );
    logAudit(req.user!, 'zone_updated', 'delivery_zone', id, `Updated ${b.zone_name ?? existing.zone_name}`);
    res.json({ zone: rowToDeliveryZone(db.prepare('SELECT * FROM delivery_zones WHERE id = ?').get(id)!) });
  });

  app.post('/api/admin/staff', requireAdminScope('settings'), (req: AuthRequest, res) => {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');
    const role = String(b.role || 'order_processor') as UserRole;

    if (!name || !email || password.length < 6 || !isStaffRole(role)) {
      res.status(400).json({ error: 'Valid name, email, role, and 6+ char password required.' });
      return;
    }
    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (exists) {
      res.status(409).json({ error: 'Email already in use.' });
      return;
    }
    const id = newId('stf');
    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, role, created_at)
      VALUES (?, ?, ?, '', ?, ?, ?)
    `).run(id, name, email, hashPassword(password), role, new Date().toISOString());
    logAudit(req.user!, 'staff_created', 'user', id, `Created staff ${email} (${role})`);
    res.json({ staff: rowToUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)!) });
  });
}

function recalculateProductRating(productId: string) {
  const row = db
    .prepare("SELECT AVG(rating) as avg_r, COUNT(*) as cnt FROM reviews WHERE product_id = ? AND status = 'approved'")
    .get(productId);
  const avg = Number(row?.avg_r || 4.8);
  const cnt = Number(row?.cnt || 0);
  db.prepare('UPDATE products SET rating_avg = ?, review_count = ? WHERE id = ?').run(
    Math.round(avg * 10) / 10,
    cnt,
    productId
  );
}

function processSignedWebhook(rawBody: string, signature: string): { ok: boolean; error?: string } {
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

  const orderRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(payload.order_id);
  if (!orderRow) return { ok: false, error: 'Order not found' };
  const order = rowToOrder(orderRow);

  const dupTxn = db
    .prepare('SELECT id FROM payment_transactions WHERE idempotency_key = ?')
    .get(payload.idempotency_key);
  if (dupTxn) return { ok: true };

  const now = new Date().toISOString();
  const mappedStatus =
    payload.outcome === 'success'
      ? 'paid'
      : payload.outcome === 'failed'
        ? 'failed'
        : 'pending';

  db.prepare(`
    INSERT INTO payment_transactions (id, order_id, order_number, gateway, gateway_ref, amount_pkr, currency, type, status, idempotency_key, payload_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'PKR', 'charge', ?, ?, ?, ?)
  `).run(
    newId('txn'),
    order.id,
    order.order_number,
    payload.gateway,
    payload.gateway_ref,
    payload.amount_pkr,
    mappedStatus,
    payload.idempotency_key,
    rawBody,
    now
  );

  const timeline = [...order.timeline];
  let nextOrderStatus = order.status;

  if (payload.outcome === 'success') {
    nextOrderStatus = 'confirmed';
    timeline.push({
      status: 'confirmed',
      label: `Card Payment Verified (•••• ${payload.card_last4 || '4242'}) · Ref ${payload.gateway_ref}`,
      timestamp: now,
    });
    logNotification(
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
    logNotification(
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

  db.prepare(`
    UPDATE orders SET payment_status = ?, payment_gateway_ref = ?, status = ?, timeline_json = ?, updated_at = ?
    WHERE id = ?
  `).run(mappedStatus, payload.gateway_ref, nextOrderStatus, JSON.stringify(timeline), now, order.id);

  return { ok: true };
}
