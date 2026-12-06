import { db } from './db.ts';
import { newId } from './utils.ts';
import type {
  Address,
  CartItem,
  Category,
  Coupon,
  DeliveryZone,
  Order,
  Product,
  Review,
  ReturnRequest,
  StoreSettings,
  UserProfile,
  UserRole,
} from '../src/types.ts';
import { DEFAULT_STORE_SETTINGS } from './seedData.ts';

export function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function rowToCategory(r: Record<string, unknown>): Category {
  return {
    id: String(r.id),
    name: String(r.name),
    slug: String(r.slug),
    sub_categories: parseJson<string[]>(r.sub_categories_json, []),
    description: String(r.description || ''),
    icon_key: String(r.icon_key || 'other'),
    sort_order: Number(r.sort_order || 0),
    is_visible: Boolean(r.is_visible),
    return_policy_days: Number(r.return_policy_days ?? 7),
    return_eligible: Boolean(r.return_eligible),
    warranty_default: String(r.warranty_default || ''),
  };
}

export function rowToProduct(r: Record<string, unknown>, categoryName?: string): Product {
  return {
    id: String(r.id),
    name: String(r.name),
    slug: String(r.slug),
    brand: String(r.brand),
    category_id: String(r.category_id),
    category_name: categoryName,
    sub_category: String(r.sub_category || ''),
    sku: String(r.sku),
    barcode: String(r.barcode || ''),
    short_desc: String(r.short_desc || ''),
    long_desc: String(r.long_desc || ''),
    highlights: parseJson<string[]>(r.highlights_json, []),
    price_pkr: Number(r.price_pkr || 0),
    compare_at_pkr: Number(r.compare_at_pkr || 0),
    cost_pkr: Number(r.cost_pkr || 0),
    weight_grams: Number(r.weight_grams || 200),
    warranty_text: String(r.warranty_text || ''),
    return_text: String(r.return_text || ''),
    specs: parseJson(r.specs_json, []),
    attributes: parseJson(r.attributes_json, {}),
    variants: parseJson(r.variants_json, []),
    artwork_key: String(r.artwork_key || 'other'),
    images: parseJson<string[]>(r.images_json, []),
    video_url: String(r.video_url || ''),
    tags: parseJson<string[]>(r.tags_json, []),
    stock_qty: Number(r.stock_qty || 0),
    low_stock_threshold: Number(r.low_stock_threshold || 5),
    allow_backorder: Boolean(r.allow_backorder),
    free_shipping: Boolean(r.free_shipping),
    visibility: (String(r.visibility || 'published') as Product['visibility']),
    is_featured: Boolean(r.is_featured),
    is_new_arrival: Boolean(r.is_new_arrival),
    is_best_seller: Boolean(r.is_best_seller),
    is_deal: Boolean(r.is_deal),
    rating_avg: Number(r.rating_avg || 4.8),
    review_count: Number(r.review_count || 0),
    sales_count: Number(r.sales_count || 0),
    created_at: String(r.created_at || ''),
  };
}

export function rowToOrder(r: Record<string, unknown>): Order {
  return {
    id: String(r.id),
    order_number: String(r.order_number),
    user_id: r.user_id ? String(r.user_id) : null,
    customer_name: String(r.customer_name),
    customer_phone: String(r.customer_phone),
    customer_email: String(r.customer_email || ''),
    address: parseJson(r.address_json, {
      province: '',
      city: '',
      area: '',
      street: '',
      house_no: '',
      landmark: '',
      postal_code: '',
    }),
    order_notes: String(r.order_notes || ''),
    delivery_method: (String(r.delivery_method || 'standard') as 'standard' | 'express'),
    delivery_zone: String(r.delivery_zone || ''),
    courier_name: String(r.courier_name || ''),
    tracking_number: String(r.tracking_number || ''),
    payment_method: (String(r.payment_method) as 'cod' | 'card'),
    payment_status: (String(r.payment_status) as Order['payment_status']),
    payment_gateway_ref: String(r.payment_gateway_ref || ''),
    cod_verified: Boolean(r.cod_verified),
    cod_collected: Boolean(r.cod_collected),
    status: (String(r.status) as Order['status']),
    failure_reason: String(r.failure_reason || ''),
    subtotal_pkr: Number(r.subtotal_pkr || 0),
    discount_pkr: Number(r.discount_pkr || 0),
    coupon_code: String(r.coupon_code || ''),
    delivery_fee_pkr: Number(r.delivery_fee_pkr || 0),
    cod_fee_pkr: Number(r.cod_fee_pkr || 0),
    tax_pkr: Number(r.tax_pkr || 0),
    total_pkr: Number(r.total_pkr || 0),
    items: parseJson<CartItem[]>(r.items_json, []),
    timeline: parseJson(r.timeline_json, []),
    internal_notes: String(r.internal_notes || ''),
    is_risky: Boolean(r.is_risky),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

export function rowToUser(r: Record<string, unknown>): UserProfile {
  return {
    id: String(r.id),
    name: String(r.name),
    email: String(r.email || ''),
    phone: String(r.phone || ''),
    role: String(r.role || 'customer') as UserRole,
    is_blocked: Boolean(r.is_blocked),
    is_cod_flagged: Boolean(r.is_cod_flagged),
    notes: String(r.notes || ''),
    created_at: String(r.created_at),
  };
}

export function rowToAddress(r: Record<string, unknown>): Address {
  return {
    id: String(r.id),
    label: (String(r.label || 'Home') as Address['label']),
    full_name: String(r.full_name),
    phone: String(r.phone),
    province: String(r.province),
    city: String(r.city),
    area: String(r.area),
    street: String(r.street),
    house_no: String(r.house_no),
    landmark: String(r.landmark || ''),
    postal_code: String(r.postal_code || ''),
    is_default: Boolean(r.is_default),
  };
}

export function rowToDeliveryZone(r: Record<string, unknown>): DeliveryZone {
  return {
    id: String(r.id),
    zone_name: String(r.zone_name),
    cities: parseJson<string[]>(r.cities_json, []),
    standard_fee_pkr: Number(r.standard_fee_pkr || 0),
    express_fee_pkr: Number(r.express_fee_pkr || 0),
    standard_days: String(r.standard_days || ''),
    express_days: String(r.express_days || ''),
    express_enabled: Boolean(r.express_enabled),
  };
}

export function rowToCoupon(r: Record<string, unknown>): Coupon {
  return {
    id: String(r.id),
    code: String(r.code),
    type: String(r.type) as 'percent' | 'fixed',
    value: Number(r.value || 0),
    min_cart_pkr: Number(r.min_cart_pkr || 0),
    max_uses: Number(r.max_uses || 100),
    used_count: Number(r.used_count || 0),
    first_order_only: Boolean(r.first_order_only),
    category_id: String(r.category_id || ''),
    expires_at: String(r.expires_at || ''),
    is_active: Boolean(r.is_active),
  };
}

export function rowToReview(r: Record<string, unknown>): Review {
  return {
    id: String(r.id),
    product_id: String(r.product_id),
    user_id: r.user_id ? String(r.user_id) : null,
    author_name: String(r.author_name),
    rating: Number(r.rating || 5),
    title: String(r.title || ''),
    comment: String(r.comment || ''),
    photo_url: String(r.photo_url || ''),
    is_verified_purchase: Boolean(r.is_verified_purchase),
    status: String(r.status || 'approved') as Review['status'],
    admin_reply: String(r.admin_reply || ''),
    created_at: String(r.created_at),
  };
}

export function rowToReturn(r: Record<string, unknown>): ReturnRequest {
  return {
    id: String(r.id),
    order_id: String(r.order_id),
    order_number: String(r.order_number),
    user_id: r.user_id ? String(r.user_id) : null,
    customer_phone: String(r.customer_phone),
    items: parseJson<CartItem[]>(r.items_json, []),
    reason: String(r.reason),
    outcome_requested: String(r.outcome_requested || 'replacement') as ReturnRequest['outcome_requested'],
    photo_data: String(r.photo_data || ''),
    status: String(r.status || 'requested') as ReturnRequest['status'],
    restocked: Boolean(r.restocked),
    admin_notes: String(r.admin_notes || ''),
    created_at: String(r.created_at),
  };
}

export function getStoreSettings(): StoreSettings {
  const row = db.prepare('SELECT value_json FROM store_settings WHERE key = ?').get('store_config');
  if (!row) return DEFAULT_STORE_SETTINGS;
  return { ...DEFAULT_STORE_SETTINGS, ...parseJson<Partial<StoreSettings>>(row.value_json, {}) };
}

export function logAudit(actor: { id: string; name: string; role: string }, action: string, targetType: string, targetId: string, details: string) {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_type, target_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(newId('aud'), actor.id, actor.name, actor.role, action, targetType, targetId, details, new Date().toISOString());
}

export function logNotification(orderNumber: string, channel: 'email' | 'sms' | 'whatsapp', recipient: string, event: string, message: string) {
  if (!recipient) return;
  db.prepare(`
    INSERT INTO notifications_log (id, order_number, channel, recipient, event, message, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'sent', ?)
  `).run(newId('ntf'), orderNumber, channel, recipient, event, message, new Date().toISOString());
}

export function adjustProductStock(productId: string, variantId: string | undefined, delta: number, reason: string, actorName: string) {
  const row = db.prepare('SELECT stock_qty, variants_json, sku FROM products WHERE id = ?').get(productId);
  if (!row) return;
  const variants = parseJson<{ id: string; sku: string; stock_qty: number; [k: string]: unknown }[]>(row.variants_json, []);
  let variantSku = String(row.sku);

  if (variantId && variants.length > 0) {
    const idx = variants.findIndex((v) => v.id === variantId);
    if (idx !== -1) {
      variants[idx].stock_qty = Math.max(0, Number(variants[idx].stock_qty || 0) + delta);
      variantSku = variants[idx].sku;
      const totalStock = variants.reduce((sum, v) => sum + Number(v.stock_qty || 0), 0);
      db.prepare('UPDATE products SET variants_json = ?, stock_qty = ? WHERE id = ?').run(
        JSON.stringify(variants),
        totalStock,
        productId
      );
    }
  } else {
    const nextStock = Math.max(0, Number(row.stock_qty || 0) + delta);
    db.prepare('UPDATE products SET stock_qty = ? WHERE id = ?').run(nextStock, productId);
  }

  db.prepare(`
    INSERT INTO stock_history (id, product_id, variant_sku, delta, reason, actor_name, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId('stk'), productId, variantSku, delta, reason, actorName, new Date().toISOString());
}

export function calculateDeliveryForCity(
  city: string,
  subtotalAfterDiscount: number,
  items: { free_shipping?: boolean; weight_grams?: number; quantity: number }[]
): {
  serviceable: boolean;
  zone?: DeliveryZone;
  standardFeePkr: number;
  expressFeePkr: number;
  freeShippingApplied: boolean;
  freeDeliveryThresholdPkr: number;
} {
  const settings = getStoreSettings();
  const zones = db.prepare('SELECT * FROM delivery_zones').all().map(rowToDeliveryZone);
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
  const totalWeightKg = items.reduce((sum, it) => sum + ((it.weight_grams || 200) * it.quantity), 0) / 1000;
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
