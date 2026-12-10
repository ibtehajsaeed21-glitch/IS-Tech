import type {
  Address,
  AuditLog,
  CartItem,
  Category,
  Coupon,
  DeliveryZone,
  Order,
  PaymentTransaction,
  Product,
  ReturnRequest,
  Review,
  StoreSettings,
} from '../src/types.ts';
import { db, initDatabase } from './db.ts';
import {
  adjustProductStock as sqliteAdjustStock,
  getStoreSettings as sqliteGetSettings,
  logAudit as sqliteLogAudit,
  logNotification as sqliteLogNotification,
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
import type {
  DataStore,
  NotificationRecord,
  StockHistoryRecord,
  StoreHealthStatus,
  StoredUserRecord,
  WishlistRecord,
} from './store.ts';
import { newId, normalizePkPhone } from './utils.ts';

function rowToStoredUser(r: Record<string, unknown>): StoredUserRecord {
  const base = rowToUser(r);
  return {
    ...base,
    password_hash: String(r.password_hash || ''),
  };
}

export class SqliteStore implements DataStore {
  readonly backendName = 'sqlite-local' as const;
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    initDatabase();
    this.initialized = true;
  }

  async healthCheck(): Promise<StoreHealthStatus> {
    await this.init();
    return {
      ok: true,
      backend: 'sqlite-local',
      sheetsConfigured: false,
      sheetsConnected: false,
      error: 'Running in local SQLite dev mode because GOOGLE_SERVICE_ACCOUNT_JSON / GOOGLE_SHEET_ID are not set.',
    };
  }

  async getCategories(visibleOnly = false): Promise<Category[]> {
    await this.init();
    const sql = visibleOnly
      ? 'SELECT * FROM categories WHERE is_visible = 1 ORDER BY sort_order ASC'
      : 'SELECT * FROM categories ORDER BY sort_order ASC';
    return db.prepare(sql).all().map(rowToCategory);
  }

  async createCategory(cat: Category): Promise<Category> {
    await this.init();
    db.prepare(`
      INSERT INTO categories (id, name, slug, sub_categories_json, description, icon_key, sort_order, is_visible, return_policy_days, return_eligible, warranty_default)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cat.id,
      cat.name,
      cat.slug,
      JSON.stringify(cat.sub_categories || []),
      cat.description,
      cat.icon_key,
      cat.sort_order,
      cat.is_visible ? 1 : 0,
      cat.return_policy_days,
      cat.return_eligible ? 1 : 0,
      cat.warranty_default
    );
    return cat;
  }

  async updateCategory(id: string, patch: Partial<Category>): Promise<Category | null> {
    await this.init();
    const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    if (!existing) return null;
    const cur = rowToCategory(existing);
    const next = { ...cur, ...patch, id };
    db.prepare(`
      UPDATE categories SET name = ?, sub_categories_json = ?, description = ?, sort_order = ?, is_visible = ?, return_eligible = ?, warranty_default = ?
      WHERE id = ?
    `).run(
      next.name,
      JSON.stringify(next.sub_categories),
      next.description,
      next.sort_order,
      next.is_visible ? 1 : 0,
      next.return_eligible ? 1 : 0,
      next.warranty_default,
      id
    );
    return next;
  }

  async getProducts(options: { publishedOnly?: boolean; forceRefresh?: boolean } = {}): Promise<Product[]> {
    await this.init();
    const cats = db.prepare('SELECT id, name FROM categories').all();
    const catMap = new Map<string, string>(cats.map((c) => [String(c.id), String(c.name)]));
    const sql = options.publishedOnly
      ? "SELECT * FROM products WHERE visibility = 'published'"
      : 'SELECT * FROM products ORDER BY created_at DESC';
    return db.prepare(sql).all().map((r) => rowToProduct(r, catMap.get(String(r.category_id))));
  }

  async getProductByIdOrSlug(idOrSlug: string): Promise<Product | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM products WHERE id = ? OR slug = ?').get(idOrSlug, idOrSlug);
    if (!row) return null;
    const cat = db.prepare('SELECT name FROM categories WHERE id = ?').get(String(row.category_id));
    return rowToProduct(row, cat ? String(cat.name) : undefined);
  }

  async createProduct(p: Product): Promise<Product> {
    await this.init();
    db.prepare(`
      INSERT INTO products (
        id, name, slug, brand, category_id, sub_category, sku, barcode,
        short_desc, long_desc, highlights_json, price_pkr, compare_at_pkr, cost_pkr,
        weight_grams, warranty_text, return_text, specs_json, attributes_json, variants_json,
        artwork_key, images_json, video_url, tags_json, stock_qty, low_stock_threshold,
        allow_backorder, free_shipping, visibility, is_featured, is_new_arrival,
        is_best_seller, is_deal, rating_avg, review_count, sales_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      p.id, p.name, p.slug, p.brand, p.category_id, p.sub_category, p.sku, p.barcode,
      p.short_desc, p.long_desc, JSON.stringify(p.highlights), p.price_pkr, p.compare_at_pkr, p.cost_pkr,
      p.weight_grams, p.warranty_text, p.return_text, JSON.stringify(p.specs), JSON.stringify(p.attributes),
      JSON.stringify(p.variants), p.artwork_key, JSON.stringify(p.images || []), p.video_url || '',
      JSON.stringify(p.tags), p.stock_qty, p.low_stock_threshold, p.allow_backorder ? 1 : 0,
      p.free_shipping ? 1 : 0, p.visibility, p.is_featured ? 1 : 0, p.is_new_arrival ? 1 : 0,
      p.is_best_seller ? 1 : 0, p.is_deal ? 1 : 0, p.rating_avg, p.review_count, p.sales_count, p.created_at
    );
    return (await this.getProductByIdOrSlug(p.id))!;
  }

  async updateProduct(id: string, patch: Partial<Product>): Promise<Product | null> {
    await this.init();
    const cur = await this.getProductByIdOrSlug(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id };
    db.prepare(`
      UPDATE products SET
        name = ?, brand = ?, category_id = ?, sub_category = ?, sku = ?, barcode = ?,
        short_desc = ?, long_desc = ?, highlights_json = ?, price_pkr = ?, compare_at_pkr = ?,
        cost_pkr = ?, weight_grams = ?, warranty_text = ?, return_text = ?, specs_json = ?,
        attributes_json = ?, variants_json = ?, artwork_key = ?, images_json = ?, tags_json = ?,
        stock_qty = ?, low_stock_threshold = ?, allow_backorder = ?, free_shipping = ?,
        visibility = ?, is_featured = ?, is_new_arrival = ?, is_best_seller = ?, is_deal = ?,
        rating_avg = ?, review_count = ?, sales_count = ?
      WHERE id = ?
    `).run(
      next.name, next.brand, next.category_id, next.sub_category, next.sku, next.barcode,
      next.short_desc, next.long_desc, JSON.stringify(next.highlights), next.price_pkr, next.compare_at_pkr,
      next.cost_pkr, next.weight_grams, next.warranty_text, next.return_text, JSON.stringify(next.specs),
      JSON.stringify(next.attributes), JSON.stringify(next.variants), next.artwork_key, JSON.stringify(next.images),
      JSON.stringify(next.tags), next.stock_qty, next.low_stock_threshold, next.allow_backorder ? 1 : 0,
      next.free_shipping ? 1 : 0, next.visibility, next.is_featured ? 1 : 0, next.is_new_arrival ? 1 : 0,
      next.is_best_seller ? 1 : 0, next.is_deal ? 1 : 0, next.rating_avg, next.review_count, next.sales_count, id
    );
    return this.getProductByIdOrSlug(id);
  }

  async deleteProduct(id: string): Promise<boolean> {
    await this.init();
    const res = db.prepare('DELETE FROM products WHERE id = ?').run(id);
    return Number(res.changes || 0) > 0;
  }

  async adjustProductStock(
    productId: string,
    variantId: string | undefined,
    delta: number,
    reason: string,
    actorName: string
  ): Promise<Product | null> {
    await this.init();
    sqliteAdjustStock(productId, variantId, delta, reason, actorName);
    return this.getProductByIdOrSlug(productId);
  }

  async incrementProductSales(productId: string, qty: number): Promise<void> {
    await this.init();
    db.prepare('UPDATE products SET sales_count = sales_count + ? WHERE id = ?').run(qty, productId);
  }

  async getStockHistory(limit = 100): Promise<StockHistoryRecord[]> {
    await this.init();
    return db.prepare('SELECT * FROM stock_history ORDER BY created_at DESC LIMIT ?').all(limit) as unknown as StockHistoryRecord[];
  }

  async getUserById(id: string): Promise<StoredUserRecord | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    return row ? rowToStoredUser(row) : null;
  }

  async getUserByEmail(email: string): Promise<StoredUserRecord | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
    return row ? rowToStoredUser(row) : null;
  }

  async getUserByPhone(phone: string): Promise<StoredUserRecord | null> {
    await this.init();
    const target = normalizePkPhone(phone);
    if (!target) return null;
    const row = db.prepare('SELECT * FROM users WHERE phone = ?').get(target);
    return row ? rowToStoredUser(row) : null;
  }

  async getCustomers(): Promise<StoredUserRecord[]> {
    await this.init();
    return db.prepare("SELECT * FROM users WHERE role = 'customer' ORDER BY created_at DESC").all().map(rowToStoredUser);
  }

  async getStaff(): Promise<StoredUserRecord[]> {
    await this.init();
    return db.prepare("SELECT * FROM users WHERE role != 'customer' ORDER BY created_at ASC").all().map(rowToStoredUser);
  }

  async hasClaimedOwner(): Promise<boolean> {
    await this.init();
    const row = db.prepare("SELECT id FROM users WHERE role = 'owner' AND password_hash != ''").get();
    return Boolean(row);
  }

  async getFirstOwner(): Promise<StoredUserRecord | null> {
    await this.init();
    const row = db.prepare("SELECT * FROM users WHERE role = 'owner' LIMIT 1").get();
    return row ? rowToStoredUser(row) : null;
  }

  async createUser(u: StoredUserRecord): Promise<StoredUserRecord> {
    await this.init();
    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, role, is_blocked, is_cod_flagged, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(u.id, u.name, u.email, u.phone, u.password_hash, u.role, u.is_blocked ? 1 : 0, u.is_cod_flagged ? 1 : 0, u.notes, u.created_at);
    return (await this.getUserById(u.id))!;
  }

  async updateUser(id: string, patch: Partial<StoredUserRecord>): Promise<StoredUserRecord | null> {
    await this.init();
    const cur = await this.getUserById(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id };
    db.prepare(`
      UPDATE users SET name = ?, email = ?, phone = ?, password_hash = ?, is_blocked = ?, is_cod_flagged = ?, notes = ?
      WHERE id = ?
    `).run(
      next.name,
      next.email,
      next.phone,
      next.password_hash,
      next.is_blocked ? 1 : 0,
      next.is_cod_flagged ? 1 : 0,
      next.notes,
      id
    );
    return this.getUserById(id);
  }

  async upsertCustomerFromOrder(input: {
    userId?: string | null;
    name: string;
    phone: string;
    email?: string;
    city: string;
    addressSummary: string;
    orderTotalPkr: number;
  }): Promise<void> {
    await this.init();
    const existing = input.userId
      ? await this.getUserById(input.userId)
      : await this.getUserByPhone(input.phone);
    if (!existing) {
      db.prepare(`
        INSERT INTO users (id, name, email, phone, password_hash, role, notes, created_at)
        VALUES (?, ?, ?, ?, '', 'customer', ?, ?)
      `).run(
        newId('cust'),
        input.name,
        input.email || '',
        input.phone,
        `${input.city} · ${input.addressSummary}`,
        new Date().toISOString()
      );
    }
  }

  async deleteUserAndData(userId: string): Promise<void> {
    await this.init();
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM addresses WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM wishlists WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM carts WHERE user_id = ?').run(userId);
    db.prepare("UPDATE orders SET user_id = NULL, customer_email = '' WHERE user_id = ?").run(userId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  }

  async getAddresses(userId: string): Promise<Address[]> {
    await this.init();
    return db.prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC').all(userId).map(rowToAddress);
  }

  async addAddress(userId: string, a: Address): Promise<Address[]> {
    await this.init();
    if (a.is_default) {
      db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(userId);
    }
    db.prepare(`
      INSERT INTO addresses (id, user_id, label, full_name, phone, province, city, area, street, house_no, landmark, postal_code, is_default)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(a.id, userId, a.label, a.full_name, a.phone, a.province, a.city, a.area, a.street, a.house_no, a.landmark, a.postal_code, a.is_default ? 1 : 0);
    return this.getAddresses(userId);
  }

  async deleteAddress(userId: string, addressId: string): Promise<void> {
    await this.init();
    db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(addressId, userId);
  }

  async getCart(userId: string): Promise<CartItem[]> {
    await this.init();
    const row = db.prepare('SELECT items_json FROM carts WHERE user_id = ?').get(userId);
    return row ? parseJson<CartItem[]>(row.items_json, []) : [];
  }

  async saveCart(userId: string, items: CartItem[]): Promise<void> {
    await this.init();
    db.prepare(`
      INSERT INTO carts (user_id, items_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET items_json = excluded.items_json, updated_at = excluded.updated_at
    `).run(userId, JSON.stringify(items), new Date().toISOString());
  }

  async clearCart(userId: string): Promise<void> {
    await this.init();
    db.prepare('DELETE FROM carts WHERE user_id = ?').run(userId);
  }

  async getWishlist(userId: string): Promise<WishlistRecord[]> {
    await this.init();
    const rows = db.prepare('SELECT * FROM wishlists WHERE user_id = ?').all(userId);
    return rows.map((r) => ({
      id: String(r.id),
      user_id: String(r.user_id),
      product_id: String(r.product_id),
      notify_restock: Boolean(r.notify_restock),
      notify_price_drop: Boolean(r.notify_price_drop),
      created_at: String(r.created_at),
    }));
  }

  async toggleWishlist(userId: string, productId: string): Promise<boolean> {
    await this.init();
    const existing = db.prepare('SELECT id FROM wishlists WHERE user_id = ? AND product_id = ?').get(userId, productId);
    if (existing) {
      db.prepare('DELETE FROM wishlists WHERE id = ?').run(String(existing.id));
      return false;
    }
    db.prepare(`
      INSERT INTO wishlists (id, user_id, product_id, notify_restock, notify_price_drop, created_at)
      VALUES (?, ?, ?, 1, 1, ?)
    `).run(newId('wsh'), userId, productId, new Date().toISOString());
    return true;
  }

  async updateWishlistPrefs(userId: string, productId: string, notifyRestock: boolean, notifyPriceDrop: boolean): Promise<void> {
    await this.init();
    db.prepare('UPDATE wishlists SET notify_restock = ?, notify_price_drop = ? WHERE user_id = ? AND product_id = ?').run(
      notifyRestock ? 1 : 0,
      notifyPriceDrop ? 1 : 0,
      userId,
      productId
    );
  }

  async getOrders(): Promise<Order[]> {
    await this.init();
    return db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all().map(rowToOrder);
  }

  async getOrderById(id: string): Promise<Order | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    return row ? rowToOrder(row) : null;
  }

  async getOrderByNumber(orderNumber: string): Promise<Order | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM orders WHERE UPPER(order_number) = ?').get(orderNumber.trim().toUpperCase());
    return row ? rowToOrder(row) : null;
  }

  async getOrderByIdempotencyKey(key: string): Promise<Order | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM orders WHERE idempotency_key = ?').get(key);
    return row ? rowToOrder(row) : null;
  }

  async createOrder(o: Order & { idempotency_key?: string }): Promise<Order> {
    await this.init();
    db.prepare(`
      INSERT INTO orders (
        id, order_number, user_id, customer_name, customer_phone, customer_email,
        address_json, order_notes, delivery_method, delivery_zone, courier_name, tracking_number,
        payment_method, payment_status, payment_gateway_ref, idempotency_key,
        cod_verified, cod_collected, status, failure_reason,
        subtotal_pkr, discount_pkr, coupon_code, delivery_fee_pkr, cod_fee_pkr, tax_pkr, total_pkr,
        items_json, timeline_json, internal_notes, is_risky, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      o.id, o.order_number, o.user_id, o.customer_name, o.customer_phone, o.customer_email,
      JSON.stringify(o.address), o.order_notes, o.delivery_method, o.delivery_zone, o.courier_name, o.tracking_number,
      o.payment_method, o.payment_status, o.payment_gateway_ref, o.idempotency_key || newId('idem'),
      o.cod_verified ? 1 : 0, o.cod_collected ? 1 : 0, o.status, o.failure_reason,
      o.subtotal_pkr, o.discount_pkr, o.coupon_code, o.delivery_fee_pkr, o.cod_fee_pkr, o.tax_pkr, o.total_pkr,
      JSON.stringify(o.items), JSON.stringify(o.timeline), o.internal_notes, o.is_risky ? 1 : 0, o.created_at, o.updated_at
    );
    return (await this.getOrderById(o.id))!;
  }

  async updateOrder(id: string, patch: Partial<Order>): Promise<Order | null> {
    await this.init();
    const cur = await this.getOrderById(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id };
    db.prepare(`
      UPDATE orders SET
        user_id = ?, customer_email = ?, status = ?, courier_name = ?, tracking_number = ?,
        failure_reason = ?, internal_notes = ?, is_risky = ?, cod_collected = ?,
        payment_status = ?, payment_gateway_ref = ?, address_json = ?, timeline_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      next.user_id, next.customer_email, next.status, next.courier_name, next.tracking_number,
      next.failure_reason, next.internal_notes, next.is_risky ? 1 : 0, next.cod_collected ? 1 : 0,
      next.payment_status, next.payment_gateway_ref, JSON.stringify(next.address), JSON.stringify(next.timeline), next.updated_at, id
    );
    return this.getOrderById(id);
  }

  async getTransactions(limit = 100): Promise<PaymentTransaction[]> {
    await this.init();
    return db.prepare('SELECT * FROM payment_transactions ORDER BY created_at DESC LIMIT ?').all(limit) as unknown as PaymentTransaction[];
  }

  async hasTransactionIdempotency(key: string): Promise<boolean> {
    await this.init();
    return Boolean(db.prepare('SELECT id FROM payment_transactions WHERE idempotency_key = ?').get(key));
  }

  async createTransaction(txn: PaymentTransaction & { idempotency_key?: string; payload_json?: string }): Promise<void> {
    await this.init();
    db.prepare(`
      INSERT INTO payment_transactions (id, order_id, order_number, gateway, gateway_ref, amount_pkr, currency, type, status, idempotency_key, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(txn.id, txn.order_id, txn.order_number, txn.gateway, txn.gateway_ref, txn.amount_pkr, txn.currency, txn.type, txn.status, txn.idempotency_key || '', txn.payload_json || '{}', txn.created_at);
  }

  async getReturns(): Promise<ReturnRequest[]> {
    await this.init();
    return db.prepare('SELECT * FROM returns ORDER BY created_at DESC').all().map(rowToReturn);
  }

  async getReturnsByOrderId(orderId: string): Promise<ReturnRequest[]> {
    await this.init();
    return db.prepare('SELECT * FROM returns WHERE order_id = ?').all(orderId).map(rowToReturn);
  }

  async getReturnById(id: string): Promise<ReturnRequest | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM returns WHERE id = ?').get(id);
    return row ? rowToReturn(row) : null;
  }

  async createReturn(r: ReturnRequest): Promise<ReturnRequest> {
    await this.init();
    db.prepare(`
      INSERT INTO returns (id, order_id, order_number, user_id, customer_phone, items_json, reason, outcome_requested, photo_data, status, restocked, admin_notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(r.id, r.order_id, r.order_number, r.user_id, r.customer_phone, JSON.stringify(r.items), r.reason, r.outcome_requested, r.photo_data, r.status, r.restocked ? 1 : 0, r.admin_notes, r.created_at);
    return (await this.getReturnById(r.id))!;
  }

  async updateReturn(id: string, patch: Partial<ReturnRequest>): Promise<ReturnRequest | null> {
    await this.init();
    const cur = await this.getReturnById(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id };
    db.prepare('UPDATE returns SET status = ?, restocked = ?, admin_notes = ? WHERE id = ?').run(
      next.status,
      next.restocked ? 1 : 0,
      next.admin_notes,
      id
    );
    return this.getReturnById(id);
  }

  async getReviews(options: { productId?: string; approvedOnly?: boolean } = {}): Promise<Review[]> {
    await this.init();
    let sql = 'SELECT * FROM reviews';
    const clauses: string[] = [];
    const args: string[] = [];
    if (options.productId) {
      clauses.push('product_id = ?');
      args.push(options.productId);
    }
    if (options.approvedOnly) {
      clauses.push("status = 'approved'");
    }
    if (clauses.length > 0) sql += ' WHERE ' + clauses.join(' AND ');
    sql += ' ORDER BY created_at DESC';
    return db.prepare(sql).all(...args).map(rowToReview);
  }

  async getReviewById(id: string): Promise<Review | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM reviews WHERE id = ?').get(id);
    return row ? rowToReview(row) : null;
  }

  async createReview(rev: Review): Promise<Review> {
    await this.init();
    db.prepare(`
      INSERT INTO reviews (id, product_id, user_id, author_name, rating, title, comment, photo_url, is_verified_purchase, status, admin_reply, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(rev.id, rev.product_id, rev.user_id, rev.author_name, rev.rating, rev.title, rev.comment, rev.photo_url, rev.is_verified_purchase ? 1 : 0, rev.status, rev.admin_reply, rev.created_at);
    this.recalcRating(rev.product_id);
    return (await this.getReviewById(rev.id))!;
  }

  async updateReview(id: string, patch: Partial<Review>): Promise<Review | null> {
    await this.init();
    const cur = await this.getReviewById(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id };
    db.prepare('UPDATE reviews SET status = ?, admin_reply = ? WHERE id = ?').run(next.status, next.admin_reply, id);
    this.recalcRating(cur.product_id);
    return this.getReviewById(id);
  }

  private recalcRating(productId: string) {
    const row = db.prepare("SELECT AVG(rating) as avg_r, COUNT(*) as cnt FROM reviews WHERE product_id = ? AND status = 'approved'").get(productId);
    db.prepare('UPDATE products SET rating_avg = ?, review_count = ? WHERE id = ?').run(
      Math.round(Number(row?.avg_r || 4.8) * 10) / 10,
      Number(row?.cnt || 0),
      productId
    );
  }

  async getCoupons(): Promise<Coupon[]> {
    await this.init();
    return db.prepare('SELECT * FROM coupons').all().map(rowToCoupon);
  }

  async getCouponByCode(code: string): Promise<Coupon | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = ?').get(code.trim().toUpperCase());
    return row ? rowToCoupon(row) : null;
  }

  async createCoupon(c: Coupon): Promise<Coupon> {
    await this.init();
    db.prepare(`
      INSERT INTO coupons (id, code, type, value, min_cart_pkr, max_uses, used_count, first_order_only, category_id, expires_at, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(c.id, c.code, c.type, c.value, c.min_cart_pkr, c.max_uses, c.used_count, c.first_order_only ? 1 : 0, c.category_id, c.expires_at, c.is_active ? 1 : 0);
    return c;
  }

  async updateCoupon(id: string, patch: Partial<Coupon>): Promise<Coupon | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
    if (!row) return null;
    const next = { ...rowToCoupon(row), ...patch, id };
    db.prepare('UPDATE coupons SET is_active = ?, used_count = ? WHERE id = ?').run(next.is_active ? 1 : 0, next.used_count, id);
    return next;
  }

  async deleteCoupon(id: string): Promise<void> {
    await this.init();
    db.prepare('DELETE FROM coupons WHERE id = ?').run(id);
  }

  async getDeliveryZones(): Promise<DeliveryZone[]> {
    await this.init();
    return db.prepare('SELECT * FROM delivery_zones').all().map(rowToDeliveryZone);
  }

  async updateDeliveryZone(id: string, patch: Partial<DeliveryZone>): Promise<DeliveryZone | null> {
    await this.init();
    const row = db.prepare('SELECT * FROM delivery_zones WHERE id = ?').get(id);
    if (!row) return null;
    const next = { ...rowToDeliveryZone(row), ...patch, id };
    db.prepare(`
      UPDATE delivery_zones SET zone_name = ?, cities_json = ?, standard_fee_pkr = ?, express_fee_pkr = ?, standard_days = ?, express_days = ?, express_enabled = ?
      WHERE id = ?
    `).run(next.zone_name, JSON.stringify(next.cities), next.standard_fee_pkr, next.express_fee_pkr, next.standard_days, next.express_days, next.express_enabled ? 1 : 0, id);
    return next;
  }

  async getStoreSettings(): Promise<StoreSettings> {
    await this.init();
    return sqliteGetSettings();
  }

  async saveStoreSettings(settings: StoreSettings): Promise<StoreSettings> {
    await this.init();
    db.prepare('INSERT OR REPLACE INTO store_settings (key, value_json) VALUES (?, ?)').run('store_config', JSON.stringify(settings));
    return settings;
  }

  async logAudit(actor: { id: string; name: string; role: string }, action: string, targetType: string, targetId: string, details: string): Promise<void> {
    await this.init();
    sqliteLogAudit(actor, action, targetType, targetId, details);
  }

  async getAuditLogs(limit = 100): Promise<AuditLog[]> {
    await this.init();
    return db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?').all(limit) as unknown as AuditLog[];
  }

  async logNotification(orderNumber: string, channel: 'email' | 'sms' | 'whatsapp', recipient: string, event: string, message: string): Promise<void> {
    await this.init();
    sqliteLogNotification(orderNumber, channel, recipient, event, message);
  }

  async getNotifications(limit = 60): Promise<NotificationRecord[]> {
    await this.init();
    return db.prepare('SELECT * FROM notifications_log ORDER BY created_at DESC LIMIT ?').all(limit) as unknown as NotificationRecord[];
  }

  async trackAnalyticsEvent(eventType: string, productId = ''): Promise<void> {
    await this.init();
    db.prepare('INSERT INTO analytics_events (id, event_type, product_id, created_at) VALUES (?, ?, ?, ?)').run(
      newId('evt'),
      eventType,
      productId,
      new Date().toISOString()
    );
  }

  async getAnalyticsCounts(): Promise<Record<string, number>> {
    await this.init();
    const rows = db.prepare('SELECT event_type, COUNT(*) as c FROM analytics_events GROUP BY event_type').all();
    const map: Record<string, number> = {};
    for (const r of rows) map[String(r.event_type)] = Number(r.c);
    return map;
  }

  async subscribeNewsletter(contact: string, channel: string): Promise<void> {
    await this.init();
    db.prepare('INSERT OR IGNORE INTO newsletter_subscribers (id, contact, channel, created_at) VALUES (?, ?, ?, ?)').run(
      newId('sub'),
      contact,
      channel,
      new Date().toISOString()
    );
  }
}
