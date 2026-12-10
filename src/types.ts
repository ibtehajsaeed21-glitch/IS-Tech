export type UserRole =
  | 'customer'
  | 'owner'
  | 'manager'
  | 'order_processor'
  | 'catalog_editor'
  | 'support';

export type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'returned'
  | 'failed_delivery';

export type PaymentMethod = 'cod' | 'card';

export type PaymentStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'refunded'
  | 'partially_refunded';

export interface Category {
  id: string;
  name: string;
  slug: string;
  sub_categories: string[];
  description: string;
  icon_key: string;
  sort_order: number;
  is_visible: boolean;
  return_policy_days: number;
  return_eligible: boolean;
  warranty_default: string;
}

export interface ProductVariant {
  id: string;
  label: string;
  sku: string;
  price_pkr: number;
  compare_at_pkr?: number;
  stock_qty: number;
  color_hex?: string;
  image_index?: number;
}

export interface ProductSpec {
  key: string;
  value: string;
}

export interface ProductAttributes {
  connectivity?: string;
  gaming?: boolean;
  rgb?: boolean;
  switch_type?: string;
  audio_type?: string;
  noise_cancellation?: boolean;
  battery_life?: string;
  capacity_mah?: number;
  wattage?: number;
  ports?: number;
  connector_type?: string;
  cable_length?: string;
  phone_brand?: string;
  phone_model?: string;
  material?: string;
  color?: string;
  laptop_size?: string;
  resolution?: string;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  brand: string;
  category_id: string;
  category_name?: string;
  sub_category: string;
  sku: string;
  barcode: string;
  short_desc: string;
  long_desc: string;
  highlights: string[];
  price_pkr: number;
  compare_at_pkr: number;
  cost_pkr: number;
  weight_grams: number;
  warranty_text: string;
  return_text: string;
  specs: ProductSpec[];
  attributes: ProductAttributes;
  variants: ProductVariant[];
  artwork_key: string;
  images: string[];
  video_url: string;
  tags: string[];
  stock_qty: number;
  low_stock_threshold: number;
  allow_backorder: boolean;
  free_shipping: boolean;
  visibility: 'published' | 'draft' | 'hidden';
  is_featured: boolean;
  is_new_arrival: boolean;
  is_best_seller: boolean;
  is_deal: boolean;
  rating_avg: number;
  review_count: number;
  sales_count: number;
  created_at: string;
}

export interface CartItem {
  product_id: string;
  variant_id?: string;
  variant_label?: string;
  sku: string;
  name: string;
  brand: string;
  artwork_key: string;
  image?: string;
  unit_price_pkr: number;
  quantity: number;
  free_shipping?: boolean;
  weight_grams?: number;
}

export interface DeliveryZone {
  id: string;
  zone_name: string;
  cities: string[];
  standard_fee_pkr: number;
  express_fee_pkr: number;
  standard_days: string;
  express_days: string;
  express_enabled: boolean;
}

export interface HeroBanner {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  cta_label: string;
  cta_category: string;
  accent_label: string;
  artwork_key: string;
  image?: string;
  active: boolean;
}

export interface StoreSettings {
  store_name: string;
  support_phone: string;
  support_whatsapp: string;
  support_email: string;
  city_hq: string;
  free_delivery_threshold_pkr: number;
  cod_fee_pkr: number;
  cod_max_order_pkr: number;
  cod_require_otp_first_time: boolean;
  tax_rate_percent: number;
  tax_inclusive: boolean;
  couriers: string[];
  promo_strip_text: string;
  banners: HeroBanner[];
  policies: Record<string, string>;
  notification_templates: Record<string, string>;
}

export interface Address {
  id: string;
  label: 'Home' | 'Office' | 'Other';
  full_name: string;
  phone: string;
  province: string;
  city: string;
  area: string;
  street: string;
  house_no: string;
  landmark: string;
  postal_code: string;
  is_default: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  is_blocked: boolean;
  is_cod_flagged: boolean;
  notes?: string;
  created_at: string;
}

export interface OrderTimelineEvent {
  status: string;
  label: string;
  note?: string;
  actor?: string;
  timestamp: string;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string | null;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  address: Omit<Address, 'id' | 'label' | 'is_default' | 'full_name' | 'phone'>;
  order_notes: string;
  delivery_method: 'standard' | 'express';
  delivery_zone: string;
  courier_name: string;
  tracking_number: string;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_gateway_ref: string;
  cod_verified: boolean;
  cod_collected: boolean;
  status: OrderStatus;
  failure_reason: string;
  subtotal_pkr: number;
  discount_pkr: number;
  coupon_code: string;
  delivery_fee_pkr: number;
  cod_fee_pkr: number;
  tax_pkr: number;
  total_pkr: number;
  items: CartItem[];
  timeline: OrderTimelineEvent[];
  internal_notes: string;
  is_risky: boolean;
  created_at: string;
  updated_at: string;
}

export interface Review {
  id: string;
  product_id: string;
  user_id: string | null;
  author_name: string;
  rating: number;
  title: string;
  comment: string;
  photo_url: string;
  is_verified_purchase: boolean;
  status: 'pending' | 'approved' | 'hidden';
  admin_reply: string;
  created_at: string;
}

export interface Coupon {
  id: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  min_cart_pkr: number;
  max_uses: number;
  used_count: number;
  first_order_only: boolean;
  category_id: string;
  expires_at: string;
  is_active: boolean;
}

export interface ReturnRequest {
  id: string;
  order_id: string;
  order_number: string;
  user_id: string | null;
  customer_phone: string;
  items: CartItem[];
  reason: string;
  outcome_requested: 'replacement' | 'store_credit' | 'refund';
  photo_data: string;
  status: 'requested' | 'approved' | 'rejected' | 'completed';
  restocked: boolean;
  admin_notes: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
  created_at: string;
}

export interface PaymentTransaction {
  id: string;
  order_id: string;
  order_number: string;
  gateway: string;
  gateway_ref: string;
  amount_pkr: number;
  currency: string;
  type: 'charge' | 'refund';
  status: string;
  created_at: string;
}
