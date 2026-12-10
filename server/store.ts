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
  UserProfile,
  UserRole,
} from '../src/types.ts';

export interface StoredUserRecord extends UserProfile {
  password_hash: string;
  city?: string;
  address_summary?: string;
  order_count?: number;
  total_spend_pkr?: number;
  updated_at?: string;
}

export interface WishlistRecord {
  id: string;
  user_id: string;
  product_id: string;
  notify_restock: boolean;
  notify_price_drop: boolean;
  created_at: string;
}

export interface StockHistoryRecord {
  id: string;
  product_id: string;
  variant_sku: string;
  delta: number;
  reason: string;
  actor_name: string;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  order_number: string;
  channel: 'email' | 'sms' | 'whatsapp';
  recipient: string;
  event: string;
  message: string;
  status: string;
  created_at: string;
}

export interface AnalyticsEventRecord {
  id: string;
  event_type: string;
  product_id: string;
  created_at: string;
}

export interface StoreHealthStatus {
  ok: boolean;
  backend: 'google-sheets' | 'sqlite-local';
  sheetsConfigured: boolean;
  sheetsConnected: boolean;
  sheetTitle?: string;
  tabs?: string[];
  error?: string;
}

export interface DataStore {
  readonly backendName: 'google-sheets' | 'sqlite-local';
  init(): Promise<void>;
  healthCheck(): Promise<StoreHealthStatus>;

  // Categories
  getCategories(visibleOnly?: boolean): Promise<Category[]>;
  createCategory(cat: Category): Promise<Category>;
  updateCategory(id: string, patch: Partial<Category>): Promise<Category | null>;

  // Products
  getProducts(options?: { publishedOnly?: boolean; forceRefresh?: boolean }): Promise<Product[]>;
  getProductByIdOrSlug(idOrSlug: string): Promise<Product | null>;
  createProduct(product: Product): Promise<Product>;
  updateProduct(id: string, patch: Partial<Product>): Promise<Product | null>;
  deleteProduct(id: string): Promise<boolean>;
  adjustProductStock(
    productId: string,
    variantId: string | undefined,
    delta: number,
    reason: string,
    actorName: string
  ): Promise<Product | null>;
  incrementProductSales(productId: string, qty: number): Promise<void>;
  getStockHistory(limit?: number): Promise<StockHistoryRecord[]>;

  // Customers & Staff Users
  getUserById(id: string): Promise<StoredUserRecord | null>;
  getUserByEmail(email: string): Promise<StoredUserRecord | null>;
  getUserByPhone(phone: string): Promise<StoredUserRecord | null>;
  getCustomers(): Promise<StoredUserRecord[]>;
  getStaff(): Promise<StoredUserRecord[]>;
  hasClaimedOwner(): Promise<boolean>;
  getFirstOwner(): Promise<StoredUserRecord | null>;
  createUser(user: StoredUserRecord): Promise<StoredUserRecord>;
  updateUser(id: string, patch: Partial<StoredUserRecord>): Promise<StoredUserRecord | null>;
  upsertCustomerFromOrder(input: {
    userId?: string | null;
    name: string;
    phone: string;
    email?: string;
    city: string;
    addressSummary: string;
    orderTotalPkr: number;
  }): Promise<void>;
  deleteUserAndData(userId: string): Promise<void>;

  // Addresses, Carts, Wishlists
  getAddresses(userId: string): Promise<Address[]>;
  addAddress(userId: string, address: Address): Promise<Address[]>;
  deleteAddress(userId: string, addressId: string): Promise<void>;
  getCart(userId: string): Promise<CartItem[]>;
  saveCart(userId: string, items: CartItem[]): Promise<void>;
  clearCart(userId: string): Promise<void>;
  getWishlist(userId: string): Promise<WishlistRecord[]>;
  toggleWishlist(userId: string, productId: string): Promise<boolean>;
  updateWishlistPrefs(userId: string, productId: string, notifyRestock: boolean, notifyPriceDrop: boolean): Promise<void>;

  // Orders & Transactions & Returns
  getOrders(options?: { forceRefresh?: boolean }): Promise<Order[]>;
  getOrderById(id: string): Promise<Order | null>;
  getOrderByNumber(orderNumber: string): Promise<Order | null>;
  getOrderByIdempotencyKey(key: string): Promise<Order | null>;
  createOrder(order: Order & { idempotency_key?: string }): Promise<Order>;
  updateOrder(id: string, patch: Partial<Order>): Promise<Order | null>;
  getTransactions(limit?: number): Promise<PaymentTransaction[]>;
  hasTransactionIdempotency(key: string): Promise<boolean>;
  createTransaction(txn: PaymentTransaction & { idempotency_key?: string; payload_json?: string }): Promise<void>;
  getReturns(): Promise<ReturnRequest[]>;
  getReturnsByOrderId(orderId: string): Promise<ReturnRequest[]>;
  getReturnById(id: string): Promise<ReturnRequest | null>;
  createReturn(ret: ReturnRequest): Promise<ReturnRequest>;
  updateReturn(id: string, patch: Partial<ReturnRequest>): Promise<ReturnRequest | null>;

  // Reviews, Coupons, Delivery Zones, Settings
  getReviews(options?: { productId?: string; approvedOnly?: boolean }): Promise<Review[]>;
  getReviewById(id: string): Promise<Review | null>;
  createReview(rev: Review): Promise<Review>;
  updateReview(id: string, patch: Partial<Review>): Promise<Review | null>;
  getCoupons(): Promise<Coupon[]>;
  getCouponByCode(code: string): Promise<Coupon | null>;
  createCoupon(coupon: Coupon): Promise<Coupon>;
  updateCoupon(id: string, patch: Partial<Coupon>): Promise<Coupon | null>;
  deleteCoupon(id: string): Promise<void>;
  getDeliveryZones(): Promise<DeliveryZone[]>;
  updateDeliveryZone(id: string, patch: Partial<DeliveryZone>): Promise<DeliveryZone | null>;
  getStoreSettings(): Promise<StoreSettings>;
  saveStoreSettings(settings: StoreSettings): Promise<StoreSettings>;

  // Logs, Analytics, Newsletter
  logAudit(actor: { id: string; name: string; role: string }, action: string, targetType: string, targetId: string, details: string): Promise<void>;
  getAuditLogs(limit?: number): Promise<AuditLog[]>;
  logNotification(orderNumber: string, channel: 'email' | 'sms' | 'whatsapp', recipient: string, event: string, message: string): Promise<void>;
  getNotifications(limit?: number): Promise<NotificationRecord[]>;
  trackAnalyticsEvent(eventType: string, productId?: string): Promise<void>;
  getAnalyticsCounts(): Promise<Record<string, number>>;
  subscribeNewsletter(contact: string, channel: string): Promise<void>;
}
