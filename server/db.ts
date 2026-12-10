import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_STORE_SETTINGS,
  SEED_CATEGORIES,
  SEED_DELIVERY_ZONES,
  SEED_PRODUCTS,
} from './seedData.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'istech.db');
export const db = new DatabaseSync(DB_PATH);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashOtp(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

export function initDatabase() {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      sub_categories_json TEXT NOT NULL DEFAULT '[]',
      description TEXT NOT NULL DEFAULT '',
      icon_key TEXT NOT NULL DEFAULT 'other',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_visible INTEGER NOT NULL DEFAULT 1,
      return_policy_days INTEGER NOT NULL DEFAULT 7,
      return_eligible INTEGER NOT NULL DEFAULT 1,
      warranty_default TEXT NOT NULL DEFAULT '6-month warranty'
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      brand TEXT NOT NULL,
      category_id TEXT NOT NULL,
      sub_category TEXT NOT NULL DEFAULT '',
      sku TEXT UNIQUE NOT NULL,
      barcode TEXT NOT NULL DEFAULT '',
      short_desc TEXT NOT NULL DEFAULT '',
      long_desc TEXT NOT NULL DEFAULT '',
      highlights_json TEXT NOT NULL DEFAULT '[]',
      price_pkr INTEGER NOT NULL,
      compare_at_pkr INTEGER NOT NULL DEFAULT 0,
      cost_pkr INTEGER NOT NULL DEFAULT 0,
      weight_grams INTEGER NOT NULL DEFAULT 200,
      warranty_text TEXT NOT NULL DEFAULT '',
      return_text TEXT NOT NULL DEFAULT '',
      specs_json TEXT NOT NULL DEFAULT '[]',
      attributes_json TEXT NOT NULL DEFAULT '{}',
      variants_json TEXT NOT NULL DEFAULT '[]',
      artwork_key TEXT NOT NULL DEFAULT 'other',
      images_json TEXT NOT NULL DEFAULT '[]',
      video_url TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      stock_qty INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      allow_backorder INTEGER NOT NULL DEFAULT 0,
      free_shipping INTEGER NOT NULL DEFAULT 0,
      visibility TEXT NOT NULL DEFAULT 'published',
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_new_arrival INTEGER NOT NULL DEFAULT 0,
      is_best_seller INTEGER NOT NULL DEFAULT 0,
      is_deal INTEGER NOT NULL DEFAULT 0,
      rating_avg REAL NOT NULL DEFAULT 4.8,
      review_count INTEGER NOT NULL DEFAULT 0,
      sales_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'customer',
      is_blocked INTEGER NOT NULL DEFAULT 0,
      is_cod_flagged INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      id TEXT PRIMARY KEY,
      target TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      purpose TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT 'Home',
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      province TEXT NOT NULL,
      city TEXT NOT NULL,
      area TEXT NOT NULL,
      street TEXT NOT NULL,
      house_no TEXT NOT NULL,
      landmark TEXT NOT NULL DEFAULT '',
      postal_code TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS carts (
      user_id TEXT PRIMARY KEY,
      items_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wishlists (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      notify_restock INTEGER NOT NULL DEFAULT 1,
      notify_price_drop INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      user_id TEXT,
      author_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      title TEXT NOT NULL,
      comment TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      is_verified_purchase INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'approved',
      admin_reply TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      type TEXT NOT NULL,
      value INTEGER NOT NULL,
      min_cart_pkr INTEGER NOT NULL DEFAULT 0,
      max_uses INTEGER NOT NULL DEFAULT 100,
      used_count INTEGER NOT NULL DEFAULT 0,
      first_order_only INTEGER NOT NULL DEFAULT 0,
      category_id TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS delivery_zones (
      id TEXT PRIMARY KEY,
      zone_name TEXT NOT NULL,
      cities_json TEXT NOT NULL DEFAULT '[]',
      standard_fee_pkr INTEGER NOT NULL,
      express_fee_pkr INTEGER NOT NULL DEFAULT 0,
      standard_days TEXT NOT NULL,
      express_days TEXT NOT NULL DEFAULT '',
      express_enabled INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS store_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT UNIQUE NOT NULL,
      user_id TEXT,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_email TEXT NOT NULL DEFAULT '',
      address_json TEXT NOT NULL,
      order_notes TEXT NOT NULL DEFAULT '',
      delivery_method TEXT NOT NULL DEFAULT 'standard',
      delivery_zone TEXT NOT NULL DEFAULT '',
      courier_name TEXT NOT NULL DEFAULT '',
      tracking_number TEXT NOT NULL DEFAULT '',
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      payment_gateway_ref TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT UNIQUE,
      cod_verified INTEGER NOT NULL DEFAULT 0,
      cod_collected INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'placed',
      failure_reason TEXT NOT NULL DEFAULT '',
      subtotal_pkr INTEGER NOT NULL,
      discount_pkr INTEGER NOT NULL DEFAULT 0,
      coupon_code TEXT NOT NULL DEFAULT '',
      delivery_fee_pkr INTEGER NOT NULL DEFAULT 0,
      cod_fee_pkr INTEGER NOT NULL DEFAULT 0,
      tax_pkr INTEGER NOT NULL DEFAULT 0,
      total_pkr INTEGER NOT NULL,
      items_json TEXT NOT NULL,
      timeline_json TEXT NOT NULL,
      internal_notes TEXT NOT NULL DEFAULT '',
      is_risky INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_transactions (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      order_number TEXT NOT NULL,
      gateway TEXT NOT NULL,
      gateway_ref TEXT NOT NULL,
      amount_pkr INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'PKR',
      type TEXT NOT NULL DEFAULT 'charge',
      status TEXT NOT NULL,
      idempotency_key TEXT NOT NULL DEFAULT '',
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS returns (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      order_number TEXT NOT NULL,
      user_id TEXT,
      customer_phone TEXT NOT NULL,
      items_json TEXT NOT NULL,
      reason TEXT NOT NULL,
      outcome_requested TEXT NOT NULL DEFAULT 'replacement',
      photo_data TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'requested',
      restocked INTEGER NOT NULL DEFAULT 0,
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_history (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      variant_sku TEXT NOT NULL DEFAULT '',
      delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications_log (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL DEFAULT '',
      channel TEXT NOT NULL,
      recipient TEXT NOT NULL,
      event TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'sent',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analytics_events (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      product_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id TEXT PRIMARY KEY,
      contact TEXT UNIQUE NOT NULL,
      channel TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  seedIfEmpty();
  syncSeedAssets();
}

function seedIfEmpty() {
  const catCount = (db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number }).c;
  if (catCount === 0) {
    const stmt = db.prepare(`
      INSERT INTO categories (id, name, slug, sub_categories_json, description, icon_key, sort_order, is_visible, return_policy_days, return_eligible, warranty_default)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of SEED_CATEGORIES) {
      stmt.run(
        c.id,
        c.name,
        c.slug,
        JSON.stringify(c.sub_categories),
        c.description,
        c.icon_key,
        c.sort_order,
        c.is_visible ? 1 : 0,
        c.return_policy_days,
        c.return_eligible ? 1 : 0,
        c.warranty_default
      );
    }
  }

  const prodCount = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  if (prodCount === 0) {
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO products (
        id, name, slug, brand, category_id, sub_category, sku, barcode,
        short_desc, long_desc, highlights_json, price_pkr, compare_at_pkr, cost_pkr,
        weight_grams, warranty_text, return_text, specs_json, attributes_json, variants_json,
        artwork_key, images_json, video_url, tags_json, stock_qty, low_stock_threshold,
        allow_backorder, free_shipping, visibility, is_featured, is_new_arrival,
        is_best_seller, is_deal, rating_avg, review_count, sales_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of SEED_PRODUCTS) {
      stmt.run(
        p.id, p.name, p.slug, p.brand, p.category_id, p.sub_category, p.sku, p.barcode,
        p.short_desc, p.long_desc, JSON.stringify(p.highlights), p.price_pkr, p.compare_at_pkr, p.cost_pkr,
        p.weight_grams, p.warranty_text, p.return_text, JSON.stringify(p.specs), JSON.stringify(p.attributes),
        JSON.stringify(p.variants), p.artwork_key, JSON.stringify(p.images || []), '', JSON.stringify(p.tags), p.stock_qty,
        p.low_stock_threshold, p.allow_backorder ? 1 : 0, p.free_shipping ? 1 : 0, 'published',
        p.is_featured ? 1 : 0, p.is_new_arrival ? 1 : 0, p.is_best_seller ? 1 : 0, p.is_deal ? 1 : 0,
        p.rating_avg, p.review_count, p.sales_count, now
      );
    }
  }

  const zoneCount = (db.prepare('SELECT COUNT(*) as c FROM delivery_zones').get() as { c: number }).c;
  if (zoneCount === 0) {
    const stmt = db.prepare(`
      INSERT INTO delivery_zones (id, zone_name, cities_json, standard_fee_pkr, express_fee_pkr, standard_days, express_days, express_enabled)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const z of SEED_DELIVERY_ZONES) {
      stmt.run(z.id, z.zone_name, JSON.stringify(z.cities), z.standard_fee_pkr, z.express_fee_pkr, z.standard_days, z.express_days, z.express_enabled ? 1 : 0);
    }
  }

  const settingsCount = (db.prepare('SELECT COUNT(*) as c FROM store_settings').get() as { c: number }).c;
  if (settingsCount === 0) {
    db.prepare('INSERT INTO store_settings (key, value_json) VALUES (?, ?)').run(
      'store_config',
      JSON.stringify(DEFAULT_STORE_SETTINGS)
    );
  }

  const couponCount = (db.prepare('SELECT COUNT(*) as c FROM coupons').get() as { c: number }).c;
  if (couponCount === 0) {
    const insertCoupon = db.prepare(`
      INSERT INTO coupons (id, code, type, value, min_cart_pkr, max_uses, used_count, first_order_only, category_id, expires_at, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertCoupon.run('cpn-1', 'ISTECH10', 'percent', 10, 3000, 500, 12, 0, '', '2027-12-31', 1);
    insertCoupon.run('cpn-2', 'WELCOME500', 'fixed', 500, 2500, 500, 8, 1, '', '2027-12-31', 1);
    insertCoupon.run('cpn-3', 'CREATOR1500', 'fixed', 1500, 15000, 100, 2, 0, 'cat-gopro', '2027-12-31', 1);
  }

  const revCount = (db.prepare('SELECT COUNT(*) as c FROM reviews').get() as { c: number }).c;
  if (revCount === 0) {
    const stmt = db.prepare(`
      INSERT INTO reviews (id, product_id, user_id, author_name, rating, title, comment, photo_url, is_verified_purchase, status, admin_reply, created_at)
      VALUES (?, ?, NULL, ?, ?, ?, ?, '', 1, 'approved', ?, ?)
    `);
    const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
    stmt.run('rev-1', 'prod-mx-master-3s', 'Bilal Tariq · Lahore', 5, 'Genuine seal and next-day TCS delivery', 'Ordered at 1 PM from Lahore and received next morning via TCS. Serial verified on Logitech portal.', 'Thank you Bilal! Glad you are enjoying the MX Master 3S.', daysAgo(9));
    stmt.run('rev-2', 'prod-soundcore-r50i-nc', 'Ayesha Kamran · Islamabad', 5, 'Best ANC under Rs. 7,000', 'The phone stand inside the case is genius and noise cancellation cuts out generator hum completely.', '', daysAgo(6));
    stmt.run('rev-3', 'prod-baseus-20k-65w', 'Saad Mehmood · Karachi', 5, 'Charges my MacBook Air effortlessly', 'Used COD in Karachi. Real 65W PD output verified on screen.', '', daysAgo(4));
    stmt.run('rev-4', 'prod-ugreen-gan-65w', 'Hamza Siddiqui · Rawalpindi', 5, 'Finally a proper UK 3-pin GaN charger', 'No wobble in Pakistani wall sockets. Powers my laptop and S24 together.', '', daysAgo(2));
  }

  const orderCount = (db.prepare('SELECT COUNT(*) as c FROM orders').get() as { c: number }).c;
  if (orderCount === 0) {
    const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
    const insOrder = db.prepare(`
      INSERT INTO orders (
        id, order_number, user_id, customer_name, customer_phone, customer_email,
        address_json, order_notes, delivery_method, delivery_zone, courier_name, tracking_number,
        payment_method, payment_status, payment_gateway_ref, idempotency_key,
        cod_verified, cod_collected, status, failure_reason,
        subtotal_pkr, discount_pkr, coupon_code, delivery_fee_pkr, cod_fee_pkr, tax_pkr, total_pkr,
        items_json, timeline_json, internal_notes, is_risky, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insOrder.run(
      'ord-seed-1', 'IST-2026-1041', 'Zainab Farooq', '03014829104', 'zainab@example.pk',
      JSON.stringify({ province: 'Punjab', city: 'Lahore', area: 'DHA Phase 5', street: 'Street 14', house_no: '42-B', landmark: 'Near Sector K Park', postal_code: '54792' }),
      'Call before arrival', 'standard', 'Major Metros (Express Eligible)', 'TCS', 'TCS-778920411',
      'cod', 'paid', '', 'seed-idem-1', 1, 1, 'delivered', '',
      24500, 0, '', 0, 100, 0, 24600,
      JSON.stringify([{ product_id: 'prod-mx-master-3s', variant_id: 'v-mx-graphite', variant_label: 'Graphite', sku: 'IST-MSE-001-GRP', name: 'Logitech MX Master 3S Wireless Mouse', brand: 'Logitech', artwork_key: 'mouse-ergo', unit_price_pkr: 24500, quantity: 1 }]),
      JSON.stringify([
        { status: 'placed', label: 'Order Placed', timestamp: daysAgo(5) },
        { status: 'confirmed', label: 'Confirmed', timestamp: daysAgo(5) },
        { status: 'packed', label: 'Packed', timestamp: daysAgo(4) },
        { status: 'shipped', label: 'Shipped via TCS (TCS-778920411)', timestamp: daysAgo(4) },
        { status: 'delivered', label: 'Delivered & COD Reconciled', timestamp: daysAgo(3) },
      ]),
      'COD settled with TCS batch #44', 0, daysAgo(5), daysAgo(3)
    );

    insOrder.run(
      'ord-seed-2', 'IST-2026-1042', 'Usman Raza', '03219841205', 'usman.raza@example.pk',
      JSON.stringify({ province: 'Sindh', city: 'Karachi', area: 'Clifton Block 4', street: 'Khayaban-e-Jami', house_no: 'Apt 8C', landmark: 'Near Boat Basin', postal_code: '75600' }),
      '', 'express', 'Major Metros (Express Eligible)', 'Leopards', 'LEO-9940128',
      'card', 'paid', 'PF-TXN-884120', 'seed-idem-2', 1, 0, 'shipped', '',
      15900, 1590, 'ISTECH10', 450, 0, 0, 14760,
      JSON.stringify([{ product_id: 'prod-aula-f75', variant_id: 'v-f75-glacier', variant_label: 'Glacier Blue / White', sku: 'IST-KBD-002-BLU', name: 'AULA F75 Gasket Wireless Mechanical Keyboard', brand: 'AULA', artwork_key: 'keyboard-mech', unit_price_pkr: 15900, quantity: 1 }]),
      JSON.stringify([
        { status: 'placed', label: 'Order Placed', timestamp: daysAgo(2) },
        { status: 'confirmed', label: 'Card Payment Verified & Confirmed', timestamp: daysAgo(2) },
        { status: 'packed', label: 'Packed', timestamp: daysAgo(1) },
        { status: 'shipped', label: 'Shipped via Leopards (LEO-9940128)', timestamp: daysAgo(1) },
      ]),
      '', 0, daysAgo(2), daysAgo(1)
    );

    insOrder.run(
      'ord-seed-3', 'IST-2026-1043', 'Fahad Malik', '03335190234', 'fahad.m@example.pk',
      JSON.stringify({ province: 'ICT', city: 'Islamabad', area: 'F-10/3', street: 'Street 22', house_no: '19', landmark: 'F-10 Markaz', postal_code: '44000' }),
      'Evening delivery preferred', 'standard', 'Major Metros (Express Eligible)', '', '',
      'cod', 'pending', '', 'seed-idem-3', 1, 0, 'placed', '',
      13900, 0, '', 0, 100, 0, 14000,
      JSON.stringify([{ product_id: 'prod-soundcore-r50i-nc', variant_id: 'v-r50i-blk', variant_label: 'Matte Black', sku: 'IST-EAR-002-BLK', name: 'Anker Soundcore R50i NC True Wireless Earbuds', brand: 'Anker', artwork_key: 'earbuds-tws', unit_price_pkr: 6950, quantity: 2 }]),
      JSON.stringify([
        { status: 'placed', label: 'Order Placed (COD OTP Verified)', timestamp: daysAgo(0) },
      ]),
      'Ready for staff confirmation', 0, daysAgo(0), daysAgo(0)
    );

    db.prepare(`
      INSERT INTO payment_transactions (id, order_id, order_number, gateway, gateway_ref, amount_pkr, currency, type, status, idempotency_key, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'PKR', 'charge', 'paid', ?, '{}', ?)
    `).run('txn-seed-1', 'ord-seed-2', 'IST-2026-1042', 'PayFast Pakistan', 'PF-TXN-884120', 14760, 'seed-idem-2', daysAgo(2));
  }
}

function syncSeedAssets() {
  const updateProdImg = db.prepare('UPDATE products SET images_json = ? WHERE id = ? AND (images_json = ? OR images_json = ?)');
  for (const p of SEED_PRODUCTS) {
    if (p.images && p.images.length > 0) {
      updateProdImg.run(JSON.stringify(p.images), p.id, '[]', '');
    }
  }

  const settingsRow = db.prepare('SELECT value_json FROM store_settings WHERE key = ?').get('store_config');
  if (settingsRow && typeof settingsRow.value_json === 'string') {
    try {
      const parsed = JSON.parse(settingsRow.value_json) as StoreSettingsShape;
      if (Array.isArray(parsed.banners)) {
        const defaultMap = new Map(DEFAULT_STORE_SETTINGS.banners.map((b) => [b.id, b]));
        let changed = false;
        parsed.banners = parsed.banners.map((b) => {
          const def = defaultMap.get(b.id);
          if (!def) return b;
          const next = { ...b };
          if (!next.image && def.image) {
            next.image = def.image;
            changed = true;
          }
          if (next.artwork_key !== def.artwork_key && (next.artwork_key === 'powerbank' || next.artwork_key === 'gopro')) {
            next.artwork_key = def.artwork_key;
            changed = true;
          }
          return next;
        });
        if (changed) {
          db.prepare('UPDATE store_settings SET value_json = ? WHERE key = ?').run(JSON.stringify(parsed), 'store_config');
        }
      }
    } catch {
      // ignore malformed settings JSON
    }
  }
}

interface StoreSettingsShape {
  banners?: { id: string; artwork_key: string; image?: string }[];
}
