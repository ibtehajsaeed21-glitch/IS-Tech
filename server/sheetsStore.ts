import { sheets, type sheets_v4 } from '@googleapis/sheets';
import { GoogleAuth, JWT } from 'google-auth-library';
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
  UserRole,
} from '../src/types.ts';
import {
  DEFAULT_STORE_SETTINGS,
  SEED_CATEGORIES,
  SEED_DELIVERY_ZONES,
  SEED_PRODUCTS,
} from './seedData.ts';
import type {
  DataStore,
  NotificationRecord,
  StockHistoryRecord,
  StoreHealthStatus,
  StoredUserRecord,
  WishlistRecord,
} from './store.ts';
import { newId, normalizePkPhone, slugify } from './utils.ts';

export interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  project_id?: string;
}

export const SHEET_TABS = {
  PRODUCTS: 'Products',
  ORDERS: 'Orders',
  CUSTOMERS: 'Customers',
  STAFF: 'Staff',
  CATEGORIES: 'Categories',
  DELIVERY_ZONES: 'DeliveryZones',
  COUPONS: 'Coupons',
  REVIEWS: 'Reviews',
  RETURNS: 'Returns',
  STORE_SETTINGS: 'StoreSettings',
  ADDRESSES: 'Addresses',
  CARTS: 'Carts',
  WISHLISTS: 'Wishlists',
  PAYMENT_TRANSACTIONS: 'PaymentTransactions',
  STOCK_HISTORY: 'StockHistory',
  NOTIFICATIONS_LOG: 'NotificationsLog',
  AUDIT_LOGS: 'AuditLogs',
  NEWSLETTER: 'Newsletter',
} as const;

const TAB_HEADERS: Record<string, string[]> = {
  [SHEET_TABS.PRODUCTS]: [
    'id', 'name', 'slug', 'brand', 'category_id', 'sub_category', 'sku', 'barcode',
    'short_desc', 'long_desc', 'highlights_json', 'price_pkr', 'compare_at_pkr', 'cost_pkr',
    'weight_grams', 'warranty_text', 'return_text', 'specs_json', 'attributes_json', 'variants_json',
    'artwork_key', 'images_json', 'video_url', 'tags_json', 'stock_qty', 'low_stock_threshold',
    'allow_backorder', 'free_shipping', 'visibility', 'is_featured', 'is_new_arrival',
    'is_best_seller', 'is_deal', 'rating_avg', 'review_count', 'sales_count', 'created_at',
  ],
  [SHEET_TABS.ORDERS]: [
    'id', 'order_number', 'user_id', 'customer_name', 'customer_phone', 'customer_email',
    'city', 'address_json', 'order_notes', 'delivery_method', 'delivery_zone',
    'courier_name', 'tracking_number', 'payment_method', 'payment_status', 'payment_gateway_ref',
    'idempotency_key', 'cod_verified', 'cod_collected', 'status', 'failure_reason',
    'subtotal_pkr', 'discount_pkr', 'coupon_code', 'delivery_fee_pkr', 'cod_fee_pkr',
    'tax_pkr', 'total_pkr', 'items_json', 'timeline_json', 'internal_notes', 'is_risky',
    'created_at', 'updated_at',
  ],
  [SHEET_TABS.CUSTOMERS]: [
    'id', 'name', 'email', 'phone', 'city', 'address_summary', 'password_hash', 'role',
    'is_blocked', 'is_cod_flagged', 'notes', 'order_count', 'total_spend_pkr',
    'created_at', 'updated_at',
  ],
  [SHEET_TABS.STAFF]: [
    'id', 'name', 'email', 'phone', 'password_hash', 'role', 'is_blocked', 'notes', 'created_at',
  ],
  [SHEET_TABS.CATEGORIES]: [
    'id', 'name', 'slug', 'sub_categories_json', 'description', 'icon_key',
    'sort_order', 'is_visible', 'return_policy_days', 'return_eligible', 'warranty_default',
  ],
  [SHEET_TABS.DELIVERY_ZONES]: [
    'id', 'zone_name', 'cities_json', 'standard_fee_pkr', 'express_fee_pkr',
    'standard_days', 'express_days', 'express_enabled',
  ],
  [SHEET_TABS.COUPONS]: [
    'id', 'code', 'type', 'value', 'min_cart_pkr', 'max_uses', 'used_count',
    'first_order_only', 'category_id', 'expires_at', 'is_active',
  ],
  [SHEET_TABS.REVIEWS]: [
    'id', 'product_id', 'user_id', 'author_name', 'rating', 'title', 'comment',
    'photo_url', 'is_verified_purchase', 'status', 'admin_reply', 'created_at',
  ],
  [SHEET_TABS.RETURNS]: [
    'id', 'order_id', 'order_number', 'user_id', 'customer_phone', 'items_json',
    'reason', 'outcome_requested', 'photo_data', 'status', 'restocked', 'admin_notes', 'created_at',
  ],
  [SHEET_TABS.STORE_SETTINGS]: ['key', 'value_json', 'updated_at'],
  [SHEET_TABS.ADDRESSES]: [
    'id', 'user_id', 'label', 'full_name', 'phone', 'province', 'city', 'area',
    'street', 'house_no', 'landmark', 'postal_code', 'is_default',
  ],
  [SHEET_TABS.CARTS]: ['user_id', 'items_json', 'updated_at'],
  [SHEET_TABS.WISHLISTS]: [
    'id', 'user_id', 'product_id', 'notify_restock', 'notify_price_drop', 'created_at',
  ],
  [SHEET_TABS.PAYMENT_TRANSACTIONS]: [
    'id', 'order_id', 'order_number', 'gateway', 'gateway_ref', 'amount_pkr',
    'currency', 'type', 'status', 'idempotency_key', 'payload_json', 'created_at',
  ],
  [SHEET_TABS.STOCK_HISTORY]: [
    'id', 'product_id', 'variant_sku', 'delta', 'reason', 'actor_name', 'created_at',
  ],
  [SHEET_TABS.NOTIFICATIONS_LOG]: [
    'id', 'order_number', 'channel', 'recipient', 'event', 'message', 'status', 'created_at',
  ],
  [SHEET_TABS.AUDIT_LOGS]: [
    'id', 'actor_id', 'actor_name', 'actor_role', 'action', 'target_type', 'target_id', 'details', 'created_at',
  ],
  [SHEET_TABS.NEWSLETTER]: ['id', 'contact', 'channel', 'created_at'],
};

export function extractSpreadsheetId(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : trimmed;
}

export function parseServiceAccountJson(raw: string | undefined): ServiceAccountCredentials {
  if (!raw || !raw.trim()) {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON environment variable is not configured.');
  }
  let text = raw.trim();
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    try {
      const unwrapped = JSON.parse(text);
      if (typeof unwrapped === 'string') text = unwrapped.trim();
    } catch {
      text = text.slice(1, -1).trim();
    }
  }

  if (!text.startsWith('{')) {
    try {
      const decoded = Buffer.from(text, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) text = decoded;
    } catch {
      // keep raw text
    }
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // Handle pasted JSON where PEM newlines inside private_key became literal line breaks
    try {
      const sanitized = text.replace(/\r?\n/g, '\\n');
      parsed = JSON.parse(sanitized) as Record<string, unknown>;
    } catch {
      throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    }
  }

  const candidate =
    parsed.service_account && typeof parsed.service_account === 'object'
      ? (parsed.service_account as Record<string, unknown>)
      : parsed.credentials && typeof parsed.credentials === 'object'
        ? (parsed.credentials as Record<string, unknown>)
        : parsed;

  const clientEmail = String(candidate.client_email || candidate.clientEmail || '').trim();
  let privateKey = String(candidate.private_key || candidate.privateKey || '').trim();
  if (privateKey.includes('\\n')) {
    privateKey = privateKey.replace(/\\n/g, '\n');
  }

  if (!clientEmail || !privateKey) {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON must contain client_email and private_key.');
  }

  return {
    client_email: clientEmail,
    private_key: privateKey,
    project_id: candidate.project_id ? String(candidate.project_id) : undefined,
  };
}

export function isSheetsEnvConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() &&
    extractSpreadsheetId(process.env.GOOGLE_SHEET_ID)
  );
}

export function hasValidSheetsCredentials(): boolean {
  if (!isSheetsEnvConfigured()) return false;
  try {
    parseServiceAccountJson(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    return true;
  } catch {
    return false;
  }
}

function colIndexToLetter(index: number): string {
  let n = index;
  let letter = '';
  while (n >= 0) {
    letter = String.fromCharCode((n % 26) + 65) + letter;
    n = Math.floor(n / 26) - 1;
  }
  return letter;
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toBool(v: unknown, defaultVal = false): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return defaultVal;
  return s === '1' || s === 'true' || s === 'yes' || s === 'y';
}

function toNum(v: unknown, defaultVal = 0): number {
  if (typeof v === 'number' && !Number.isNaN(v)) return v;
  const cleaned = String(v ?? '').replace(/[^\d.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && cleaned !== '' ? n : defaultVal;
}

function recoverPhone(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^3\d{9}$/.test(s)) return `0${s}`;
  return normalizePkPhone(s) || s;
}

function parseStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  const s = String(raw ?? '').trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    return parseJsonSafe<string[]>(s, []);
  }
  if (s.includes(',')) {
    return s.split(',').map((x) => x.trim()).filter(Boolean);
  }
  return [s];
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

interface SheetRow {
  rowNumber: number;
  data: Record<string, string>;
}

interface CacheEntry {
  headers: string[];
  rows: SheetRow[];
  fetchedAt: number;
}

export interface SheetsStoreOptions {
  spreadsheetId?: string;
  credentials?: ServiceAccountCredentials;
  sheetsApi?: sheets_v4.Sheets;
  cacheTtlMs?: number;
}

export class SheetsStore implements DataStore {
  readonly backendName = 'google-sheets' as const;
  private spreadsheetId: string;
  private api: sheets_v4.Sheets | null;
  private options: SheetsStoreOptions;
  private sheetIdMap = new Map<string, number>();
  private cache = new Map<string, CacheEntry>();
  private cacheTtlMs: number;
  private initPromise: Promise<void> | null = null;
  private initialized = false;
  private analyticsCounts: Record<string, number> = {};

  constructor(options: SheetsStoreOptions = {}) {
    this.options = options;
    this.spreadsheetId = options.spreadsheetId || extractSpreadsheetId(process.env.GOOGLE_SHEET_ID);
    this.api = options.sheetsApi || null;
    this.cacheTtlMs = options.cacheTtlMs ?? 6000;
  }

  private getApi(): sheets_v4.Sheets {
    if (this.api) return this.api;
    const sheetId = this.spreadsheetId || extractSpreadsheetId(process.env.GOOGLE_SHEET_ID);
    if (!sheetId) {
      throw new Error('GOOGLE_SHEET_ID environment variable is missing.');
    }
    this.spreadsheetId = sheetId;

    const creds = this.options.credentials || parseServiceAccountJson(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    const auth = new JWT({
      email: creds.client_email,
      key: creds.private_key,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    const rootUrl = process.env.GOOGLE_SHEETS_ROOT_URL?.trim() || undefined;
    this.api = sheets({ version: 'v4', auth: auth as unknown as GoogleAuth, ...(rootUrl ? { rootUrl } : {}) });
    return this.api;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this._initInternal().catch((err) => {
      this.initPromise = null;
      throw err;
    });
    return this.initPromise;
  }

  private async _initInternal(): Promise<void> {
    const api = this.getApi();
    const meta = await api.spreadsheets.get({
      spreadsheetId: this.spreadsheetId,
      fields: 'properties.title,sheets.properties(sheetId,title)',
    });

    const existingTabs = new Map<string, number>();
    for (const sh of meta.data.sheets || []) {
      const title = sh.properties?.title;
      const sid = sh.properties?.sheetId;
      if (title && typeof sid === 'number') {
        existingTabs.set(title, sid);
      }
    }
    this.sheetIdMap = existingTabs;

    const missingTabs = Object.values(SHEET_TABS).filter((name) => !existingTabs.has(name));
    if (missingTabs.length > 0) {
      const addRes = await api.spreadsheets.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: {
          requests: missingTabs.map((title) => ({
            addSheet: { properties: { title } },
          })),
        },
      });
      for (const reply of addRes.data.replies || []) {
        const props = reply.addSheet?.properties;
        if (props?.title && typeof props.sheetId === 'number') {
          this.sheetIdMap.set(props.title, props.sheetId);
        }
      }
    }

    // Batch read row 1 of all tabs to verify headers exist
    const allTabs = Object.values(SHEET_TABS);
    const headerBatch = await api.spreadsheets.values.batchGet({
      spreadsheetId: this.spreadsheetId,
      ranges: allTabs.map((t) => `${t}!1:1`),
    });

    const headerUpdates: { range: string; values: string[][] }[] = [];
    const valueRanges = headerBatch.data.valueRanges || [];
    for (let i = 0; i < allTabs.length; i++) {
      const tab = allTabs[i];
      const row1 = valueRanges[i]?.values?.[0] || [];
      if (row1.length === 0) {
        const canonical = TAB_HEADERS[tab];
        headerUpdates.push({
          range: `${tab}!A1:${colIndexToLetter(canonical.length - 1)}1`,
          values: [canonical],
        });
      }
    }

    if (headerUpdates.length > 0) {
      await api.spreadsheets.values.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: {
          valueInputOption: 'RAW',
          data: headerUpdates,
        },
      });
    }

    // Check if initial store catalog needs seeding (first run on a fresh spreadsheet)
    const [catRows, zoneRows, couponRows, settingsRows, prodRows] = await Promise.all([
      this.readTab(SHEET_TABS.CATEGORIES, true),
      this.readTab(SHEET_TABS.DELIVERY_ZONES, true),
      this.readTab(SHEET_TABS.COUPONS, true),
      this.readTab(SHEET_TABS.STORE_SETTINGS, true),
      this.readTab(SHEET_TABS.PRODUCTS, true),
    ]);

    const settingsMarker = settingsRows.rows.find((r) => r.data.key === 'seeded_v1');

    if (catRows.rows.length === 0) {
      await this.appendRows(
        SHEET_TABS.CATEGORIES,
        SEED_CATEGORIES.map((c) => this.serializeCategory(c))
      );
    }

    if (zoneRows.rows.length === 0) {
      await this.appendRows(
        SHEET_TABS.DELIVERY_ZONES,
        SEED_DELIVERY_ZONES.map((z) => this.serializeDeliveryZone(z))
      );
    }

    if (couponRows.rows.length === 0) {
      const defaultCoupons: Coupon[] = [
        { id: 'cpn-1', code: 'ISTECH10', type: 'percent', value: 10, min_cart_pkr: 3000, max_uses: 500, used_count: 0, first_order_only: false, category_id: '', expires_at: '2027-12-31', is_active: true },
        { id: 'cpn-2', code: 'WELCOME500', type: 'fixed', value: 500, min_cart_pkr: 2500, max_uses: 500, used_count: 0, first_order_only: true, category_id: '', expires_at: '2027-12-31', is_active: true },
        { id: 'cpn-3', code: 'CREATOR1500', type: 'fixed', value: 1500, min_cart_pkr: 15000, max_uses: 100, used_count: 0, first_order_only: false, category_id: 'cat-gopro', expires_at: '2027-12-31', is_active: true },
      ];
      await this.appendRows(
        SHEET_TABS.COUPONS,
        defaultCoupons.map((c) => this.serializeCoupon(c))
      );
    }

    const storeConfigRow = settingsRows.rows.find((r) => r.data.key === 'store_config');
    if (!storeConfigRow) {
      await this.appendRows(SHEET_TABS.STORE_SETTINGS, [
        { key: 'store_config', value_json: JSON.stringify(DEFAULT_STORE_SETTINGS), updated_at: new Date().toISOString() },
      ]);
    }

    if (prodRows.rows.length === 0 && !settingsMarker) {
      const now = new Date().toISOString();
      await this.appendRows(
        SHEET_TABS.PRODUCTS,
        SEED_PRODUCTS.map((p) =>
          this.serializeProduct({
            ...p,
            images: p.images || [`/assets/images/products/${p.slug}.svg`],
            video_url: '',
            visibility: 'published',
            created_at: now,
          })
        )
      );
      await this.appendRows(SHEET_TABS.STORE_SETTINGS, [
        { key: 'seeded_v1', value_json: JSON.stringify({ seeded_at: now }), updated_at: now },
      ]);
    } else if (!settingsMarker) {
      await this.appendRows(SHEET_TABS.STORE_SETTINGS, [
        { key: 'seeded_v1', value_json: JSON.stringify({ seeded_at: new Date().toISOString() }), updated_at: new Date().toISOString() },
      ]);
    }

    this.initialized = true;
  }

  async healthCheck(): Promise<StoreHealthStatus> {
    const sheetsConfigured = isSheetsEnvConfigured() || Boolean(this.api);
    if (!sheetsConfigured) {
      return {
        ok: false,
        backend: 'google-sheets',
        sheetsConfigured: false,
        sheetsConnected: false,
        error: 'GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_SHEET_ID is missing.',
      };
    }
    try {
      const api = this.getApi();
      await this.init();
      const meta = await api.spreadsheets.get({
        spreadsheetId: this.spreadsheetId,
        fields: 'properties.title,sheets.properties.title',
      });
      return {
        ok: true,
        backend: 'google-sheets',
        sheetsConfigured: true,
        sheetsConnected: true,
        sheetTitle: meta.data.properties?.title || 'IS Tech Spreadsheet',
        tabs: (meta.data.sheets || []).map((s) => s.properties?.title || '').filter(Boolean),
      };
    } catch (err) {
      return {
        ok: false,
        backend: 'google-sheets',
        sheetsConfigured: true,
        sheetsConnected: false,
        error: err instanceof Error ? err.message : 'Failed to connect to Google Sheets API.',
      };
    }
  }

  private async readTab(tab: string, forceRefresh = false): Promise<CacheEntry> {
    const cached = this.cache.get(tab);
    if (!forceRefresh && cached && Date.now() - cached.fetchedAt < this.cacheTtlMs) {
      return cached;
    }
    const api = this.getApi();
    const res = await api.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `${tab}!A:AZ`,
    });
    const values = res.data.values || [];
    const rawHeaders = values[0] || TAB_HEADERS[tab] || [];
    const headers = rawHeaders.map((h) => String(h));
    const normHeaders = headers.map(normalizeHeader);

    const rows: SheetRow[] = [];
    for (let i = 1; i < values.length; i++) {
      const rowArr = values[i] || [];
      if (rowArr.every((cell) => String(cell ?? '').trim() === '')) continue;
      const data: Record<string, string> = {};
      for (let c = 0; c < normHeaders.length; c++) {
        const key = normHeaders[c];
        if (key) {
          data[key] = rowArr[c] !== undefined && rowArr[c] !== null ? String(rowArr[c]) : '';
        }
      }
      rows.push({ rowNumber: i + 1, data });
    }

    const entry: CacheEntry = { headers, rows, fetchedAt: Date.now() };
    this.cache.set(tab, entry);
    return entry;
  }

  private invalidateTab(tab: string) {
    this.cache.delete(tab);
  }

  private mapRecordToHeaderRow(headers: string[], record: Record<string, string>): string[] {
    return headers.map((h) => {
      const key = normalizeHeader(h);
      return record[key] ?? '';
    });
  }

  private async appendRows(tab: string, records: Record<string, string>[]): Promise<void> {
    if (records.length === 0) return;
    const api = this.getApi();
    const current = await this.readTab(tab, false);
    const headers = current.headers.length > 0 ? current.headers : TAB_HEADERS[tab];
    const values = records.map((r) => this.mapRecordToHeaderRow(headers, r));
    await api.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: `${tab}!A:A`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values },
    });
    this.invalidateTab(tab);
  }

  private async updateRowByPredicate(
    tab: string,
    predicate: (r: Record<string, string>) => boolean,
    record: Record<string, string>
  ): Promise<boolean> {
    const api = this.getApi();
    const current = await this.readTab(tab, true);
    const match = current.rows.find((row) => predicate(row.data));
    if (!match) return false;
    const headers = current.headers.length > 0 ? current.headers : TAB_HEADERS[tab];
    const rowArr = this.mapRecordToHeaderRow(headers, { ...match.data, ...record });
    const endCol = colIndexToLetter(Math.max(headers.length - 1, 0));
    await api.spreadsheets.values.update({
      spreadsheetId: this.spreadsheetId,
      range: `${tab}!A${match.rowNumber}:${endCol}${match.rowNumber}`,
      valueInputOption: 'RAW',
      requestBody: { values: [rowArr] },
    });
    this.invalidateTab(tab);
    return true;
  }

  private async deleteRowsByPredicate(
    tab: string,
    predicate: (r: Record<string, string>) => boolean
  ): Promise<number> {
    const api = this.getApi();
    const current = await this.readTab(tab, true);
    const matches = current.rows
      .filter((row) => predicate(row.data))
      .sort((a, b) => b.rowNumber - a.rowNumber);
    if (matches.length === 0) return 0;

    let sheetId = this.sheetIdMap.get(tab);
    if (typeof sheetId !== 'number') {
      const meta = await api.spreadsheets.get({
        spreadsheetId: this.spreadsheetId,
        fields: 'sheets.properties(sheetId,title)',
      });
      for (const sh of meta.data.sheets || []) {
        if (sh.properties?.title && typeof sh.properties.sheetId === 'number') {
          this.sheetIdMap.set(sh.properties.title, sh.properties.sheetId);
        }
      }
      sheetId = this.sheetIdMap.get(tab);
    }
    if (typeof sheetId !== 'number') return 0;

    await api.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        requests: matches.map((m) => ({
          deleteDimension: {
            range: {
              sheetId,
              dimension: 'ROWS',
              startIndex: m.rowNumber - 1,
              endIndex: m.rowNumber,
            },
          },
        })),
      },
    });
    this.invalidateTab(tab);
    return matches.length;
  }

  // =========================================================================
  // Serializers & Deserializers
  // =========================================================================
  private deserializeCategory(r: Record<string, string>): Category {
    return {
      id: r.id || newId('cat'),
      name: r.name || 'Category',
      slug: r.slug || slugify(r.name || 'category'),
      sub_categories: parseStringList(r.sub_categories_json || r.sub_categories),
      description: r.description || '',
      icon_key: r.icon_key || 'other',
      sort_order: toNum(r.sort_order, 0),
      is_visible: r.is_visible === '' ? true : toBool(r.is_visible, true),
      return_policy_days: toNum(r.return_policy_days, 7),
      return_eligible: r.return_eligible === '' ? true : toBool(r.return_eligible, true),
      warranty_default: r.warranty_default || '6-month warranty',
    };
  }

  private serializeCategory(c: Category): Record<string, string> {
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      sub_categories_json: JSON.stringify(c.sub_categories || []),
      description: c.description || '',
      icon_key: c.icon_key || 'other',
      sort_order: String(c.sort_order ?? 0),
      is_visible: c.is_visible ? '1' : '0',
      return_policy_days: String(c.return_policy_days ?? 7),
      return_eligible: c.return_eligible ? '1' : '0',
      warranty_default: c.warranty_default || '',
    };
  }

  private deserializeProduct(r: Record<string, string>, catByIdOrName: Map<string, Category>): Product {
    const id = r.id || r.product_id || newId('prod');
    const name = r.name || r.product_name || r.title || 'IS Tech Accessory';
    const rawCat = r.category_id || r.category || 'cat-other';
    const matchedCat = catByIdOrName.get(rawCat.toLowerCase());
    const categoryId = matchedCat ? matchedCat.id : rawCat;
    const categoryName = matchedCat?.name;
    const slug = r.slug || `${slugify(name)}-${id.slice(-4)}`;
    const rawImages = r.images_json || r.images || r.image_url || r.image || '';
    const images = parseStringList(rawImages);
    const highlights = parseStringList(r.highlights_json || r.highlights);
    const tags = parseStringList(r.tags_json || r.tags);

    return {
      id,
      name,
      slug,
      brand: r.brand || 'IS Tech',
      category_id: categoryId,
      category_name: categoryName,
      sub_category: r.sub_category || r.subcategory || '',
      sku: r.sku || `IST-${id.slice(-5).toUpperCase()}`,
      barcode: r.barcode || '',
      short_desc: r.short_desc || r.description || '',
      long_desc: r.long_desc || r.short_desc || r.description || '',
      highlights,
      price_pkr: toNum(r.price_pkr ?? r.price, 0),
      compare_at_pkr: toNum(r.compare_at_pkr ?? r.compare_at ?? r.original_price, 0),
      cost_pkr: toNum(r.cost_pkr ?? r.cost, 0),
      weight_grams: toNum(r.weight_grams ?? r.weight, 200),
      warranty_text: r.warranty_text || r.warranty || '6-month warranty',
      return_text: r.return_text || '7-day replacement guarantee',
      specs: parseJsonSafe(r.specs_json || r.specs, []),
      attributes: parseJsonSafe(r.attributes_json || r.attributes, {}),
      variants: parseJsonSafe(r.variants_json || r.variants, []),
      artwork_key: r.artwork_key || matchedCat?.icon_key || 'other',
      images,
      video_url: r.video_url || '',
      tags,
      stock_qty: toNum(r.stock_qty ?? r.stock ?? r.quantity ?? r.inventory, 0),
      low_stock_threshold: toNum(r.low_stock_threshold, 5),
      allow_backorder: toBool(r.allow_backorder, false),
      free_shipping: toBool(r.free_shipping, false),
      visibility: (r.visibility || 'published') as Product['visibility'],
      is_featured: toBool(r.is_featured, false),
      is_new_arrival: toBool(r.is_new_arrival, false),
      is_best_seller: toBool(r.is_best_seller, false),
      is_deal: toBool(r.is_deal, false),
      rating_avg: toNum(r.rating_avg, 4.8),
      review_count: toNum(r.review_count, 0),
      sales_count: toNum(r.sales_count, 0),
      created_at: r.created_at || new Date().toISOString(),
    };
  }

  private serializeProduct(p: Product): Record<string, string> {
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      brand: p.brand,
      category_id: p.category_id,
      sub_category: p.sub_category || '',
      sku: p.sku,
      barcode: p.barcode || '',
      short_desc: p.short_desc || '',
      long_desc: p.long_desc || '',
      highlights_json: JSON.stringify(p.highlights || []),
      price_pkr: String(Math.round(p.price_pkr || 0)),
      compare_at_pkr: String(Math.round(p.compare_at_pkr || 0)),
      cost_pkr: String(Math.round(p.cost_pkr || 0)),
      weight_grams: String(Math.round(p.weight_grams || 200)),
      warranty_text: p.warranty_text || '',
      return_text: p.return_text || '',
      specs_json: JSON.stringify(p.specs || []),
      attributes_json: JSON.stringify(p.attributes || {}),
      variants_json: JSON.stringify(p.variants || []),
      artwork_key: p.artwork_key || 'other',
      images_json: JSON.stringify(p.images || []),
      video_url: p.video_url || '',
      tags_json: JSON.stringify(p.tags || []),
      stock_qty: String(Math.max(0, Math.round(p.stock_qty || 0))),
      low_stock_threshold: String(Math.max(1, Math.round(p.low_stock_threshold || 5))),
      allow_backorder: p.allow_backorder ? '1' : '0',
      free_shipping: p.free_shipping ? '1' : '0',
      visibility: p.visibility || 'published',
      is_featured: p.is_featured ? '1' : '0',
      is_new_arrival: p.is_new_arrival ? '1' : '0',
      is_best_seller: p.is_best_seller ? '1' : '0',
      is_deal: p.is_deal ? '1' : '0',
      rating_avg: String(p.rating_avg ?? 4.8),
      review_count: String(p.review_count ?? 0),
      sales_count: String(p.sales_count ?? 0),
      created_at: p.created_at || new Date().toISOString(),
    };
  }

  private deserializeOrder(r: Record<string, string>): Order & { idempotency_key?: string } {
    return {
      id: r.id,
      order_number: r.order_number,
      user_id: r.user_id || null,
      customer_name: r.customer_name || '',
      customer_phone: recoverPhone(r.customer_phone),
      customer_email: r.customer_email || '',
      address: parseJsonSafe(r.address_json, {
        province: '',
        city: r.city || '',
        area: '',
        street: '',
        house_no: '',
        landmark: '',
        postal_code: '',
      }),
      order_notes: r.order_notes || '',
      delivery_method: (r.delivery_method === 'express' ? 'express' : 'standard'),
      delivery_zone: r.delivery_zone || '',
      courier_name: r.courier_name || '',
      tracking_number: r.tracking_number || '',
      payment_method: (r.payment_method === 'card' ? 'card' : 'cod'),
      payment_status: (r.payment_status || 'pending') as Order['payment_status'],
      payment_gateway_ref: r.payment_gateway_ref || '',
      idempotency_key: r.idempotency_key || '',
      cod_verified: toBool(r.cod_verified, false),
      cod_collected: toBool(r.cod_collected, false),
      status: (r.status || 'placed') as Order['status'],
      failure_reason: r.failure_reason || '',
      subtotal_pkr: toNum(r.subtotal_pkr, 0),
      discount_pkr: toNum(r.discount_pkr, 0),
      coupon_code: r.coupon_code || '',
      delivery_fee_pkr: toNum(r.delivery_fee_pkr, 0),
      cod_fee_pkr: toNum(r.cod_fee_pkr, 0),
      tax_pkr: toNum(r.tax_pkr, 0),
      total_pkr: toNum(r.total_pkr, 0),
      items: parseJsonSafe<CartItem[]>(r.items_json, []),
      timeline: parseJsonSafe(r.timeline_json, []),
      internal_notes: r.internal_notes || '',
      is_risky: toBool(r.is_risky, false),
      created_at: r.created_at || new Date().toISOString(),
      updated_at: r.updated_at || r.created_at || new Date().toISOString(),
    };
  }

  private serializeOrder(o: Order & { idempotency_key?: string }): Record<string, string> {
    return {
      id: o.id,
      order_number: o.order_number,
      user_id: o.user_id || '',
      customer_name: o.customer_name,
      customer_phone: o.customer_phone,
      customer_email: o.customer_email || '',
      city: o.address?.city || '',
      address_json: JSON.stringify(o.address),
      order_notes: o.order_notes || '',
      delivery_method: o.delivery_method,
      delivery_zone: o.delivery_zone || '',
      courier_name: o.courier_name || '',
      tracking_number: o.tracking_number || '',
      payment_method: o.payment_method,
      payment_status: o.payment_status,
      payment_gateway_ref: o.payment_gateway_ref || '',
      idempotency_key: o.idempotency_key || '',
      cod_verified: o.cod_verified ? '1' : '0',
      cod_collected: o.cod_collected ? '1' : '0',
      status: o.status,
      failure_reason: o.failure_reason || '',
      subtotal_pkr: String(o.subtotal_pkr),
      discount_pkr: String(o.discount_pkr),
      coupon_code: o.coupon_code || '',
      delivery_fee_pkr: String(o.delivery_fee_pkr),
      cod_fee_pkr: String(o.cod_fee_pkr),
      tax_pkr: String(o.tax_pkr),
      total_pkr: String(o.total_pkr),
      items_json: JSON.stringify(o.items || []),
      timeline_json: JSON.stringify(o.timeline || []),
      internal_notes: o.internal_notes || '',
      is_risky: o.is_risky ? '1' : '0',
      created_at: o.created_at,
      updated_at: o.updated_at,
    };
  }

  private deserializeUser(r: Record<string, string>): StoredUserRecord {
    return {
      id: r.id,
      name: r.name || '',
      email: (r.email || '').toLowerCase(),
      phone: recoverPhone(r.phone),
      password_hash: r.password_hash || '',
      role: (r.role || 'customer') as UserRole,
      is_blocked: toBool(r.is_blocked, false),
      is_cod_flagged: toBool(r.is_cod_flagged, false),
      notes: r.notes || '',
      city: r.city || '',
      address_summary: r.address_summary || '',
      order_count: toNum(r.order_count, 0),
      total_spend_pkr: toNum(r.total_spend_pkr, 0),
      created_at: r.created_at || new Date().toISOString(),
      updated_at: r.updated_at || r.created_at || '',
    };
  }

  private serializeCustomer(u: StoredUserRecord): Record<string, string> {
    return {
      id: u.id,
      name: u.name,
      email: u.email || '',
      phone: u.phone || '',
      city: u.city || '',
      address_summary: u.address_summary || '',
      password_hash: u.password_hash || '',
      role: 'customer',
      is_blocked: u.is_blocked ? '1' : '0',
      is_cod_flagged: u.is_cod_flagged ? '1' : '0',
      notes: u.notes || '',
      order_count: String(u.order_count ?? 0),
      total_spend_pkr: String(u.total_spend_pkr ?? 0),
      created_at: u.created_at || new Date().toISOString(),
      updated_at: u.updated_at || new Date().toISOString(),
    };
  }

  private serializeStaff(u: StoredUserRecord): Record<string, string> {
    return {
      id: u.id,
      name: u.name,
      email: u.email || '',
      phone: u.phone || '',
      password_hash: u.password_hash || '',
      role: u.role,
      is_blocked: u.is_blocked ? '1' : '0',
      notes: u.notes || '',
      created_at: u.created_at || new Date().toISOString(),
    };
  }

  private deserializeDeliveryZone(r: Record<string, string>): DeliveryZone {
    return {
      id: r.id,
      zone_name: r.zone_name,
      cities: parseStringList(r.cities_json || r.cities),
      standard_fee_pkr: toNum(r.standard_fee_pkr, 0),
      express_fee_pkr: toNum(r.express_fee_pkr, 0),
      standard_days: r.standard_days || '',
      express_days: r.express_days || '',
      express_enabled: toBool(r.express_enabled, false),
    };
  }

  private serializeDeliveryZone(z: DeliveryZone): Record<string, string> {
    return {
      id: z.id,
      zone_name: z.zone_name,
      cities_json: JSON.stringify(z.cities || []),
      standard_fee_pkr: String(z.standard_fee_pkr),
      express_fee_pkr: String(z.express_fee_pkr),
      standard_days: z.standard_days,
      express_days: z.express_days,
      express_enabled: z.express_enabled ? '1' : '0',
    };
  }

  private deserializeCoupon(r: Record<string, string>): Coupon {
    return {
      id: r.id,
      code: (r.code || '').toUpperCase(),
      type: r.type === 'fixed' ? 'fixed' : 'percent',
      value: toNum(r.value, 0),
      min_cart_pkr: toNum(r.min_cart_pkr, 0),
      max_uses: toNum(r.max_uses, 100),
      used_count: toNum(r.used_count, 0),
      first_order_only: toBool(r.first_order_only, false),
      category_id: r.category_id || '',
      expires_at: r.expires_at || '',
      is_active: r.is_active === '' ? true : toBool(r.is_active, true),
    };
  }

  private serializeCoupon(c: Coupon): Record<string, string> {
    return {
      id: c.id,
      code: c.code,
      type: c.type,
      value: String(c.value),
      min_cart_pkr: String(c.min_cart_pkr),
      max_uses: String(c.max_uses),
      used_count: String(c.used_count),
      first_order_only: c.first_order_only ? '1' : '0',
      category_id: c.category_id || '',
      expires_at: c.expires_at || '',
      is_active: c.is_active ? '1' : '0',
    };
  }

  private deserializeReview(r: Record<string, string>): Review {
    return {
      id: r.id,
      product_id: r.product_id,
      user_id: r.user_id || null,
      author_name: r.author_name || 'Customer',
      rating: toNum(r.rating, 5),
      title: r.title || '',
      comment: r.comment || '',
      photo_url: r.photo_url || '',
      is_verified_purchase: toBool(r.is_verified_purchase, false),
      status: (r.status || 'approved') as Review['status'],
      admin_reply: r.admin_reply || '',
      created_at: r.created_at || new Date().toISOString(),
    };
  }

  private serializeReview(rev: Review): Record<string, string> {
    return {
      id: rev.id,
      product_id: rev.product_id,
      user_id: rev.user_id || '',
      author_name: rev.author_name,
      rating: String(rev.rating),
      title: rev.title,
      comment: rev.comment,
      photo_url: rev.photo_url || '',
      is_verified_purchase: rev.is_verified_purchase ? '1' : '0',
      status: rev.status,
      admin_reply: rev.admin_reply || '',
      created_at: rev.created_at,
    };
  }

  private deserializeReturn(r: Record<string, string>): ReturnRequest {
    return {
      id: r.id,
      order_id: r.order_id,
      order_number: r.order_number,
      user_id: r.user_id || null,
      customer_phone: recoverPhone(r.customer_phone),
      items: parseJsonSafe<CartItem[]>(r.items_json, []),
      reason: r.reason || '',
      outcome_requested: (r.outcome_requested || 'replacement') as ReturnRequest['outcome_requested'],
      photo_data: r.photo_data || '',
      status: (r.status || 'requested') as ReturnRequest['status'],
      restocked: toBool(r.restocked, false),
      admin_notes: r.admin_notes || '',
      created_at: r.created_at || new Date().toISOString(),
    };
  }

  private serializeReturn(ret: ReturnRequest): Record<string, string> {
    return {
      id: ret.id,
      order_id: ret.order_id,
      order_number: ret.order_number,
      user_id: ret.user_id || '',
      customer_phone: ret.customer_phone,
      items_json: JSON.stringify(ret.items || []),
      reason: ret.reason,
      outcome_requested: ret.outcome_requested,
      photo_data: ret.photo_data || '',
      status: ret.status,
      restocked: ret.restocked ? '1' : '0',
      admin_notes: ret.admin_notes || '',
      created_at: ret.created_at,
    };
  }

  // =========================================================================
  // DataStore Implementation
  // =========================================================================
  async getCategories(visibleOnly = false): Promise<Category[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.CATEGORIES);
    let cats = entry.rows.map((r) => this.deserializeCategory(r.data));
    if (visibleOnly) cats = cats.filter((c) => c.is_visible);
    return cats.sort((a, b) => a.sort_order - b.sort_order);
  }

  async createCategory(cat: Category): Promise<Category> {
    await this.init();
    await this.appendRows(SHEET_TABS.CATEGORIES, [this.serializeCategory(cat)]);
    return cat;
  }

  async updateCategory(id: string, patch: Partial<Category>): Promise<Category | null> {
    await this.init();
    const cats = await this.getCategories(false);
    const existing = cats.find((c) => c.id === id);
    if (!existing) return null;
    const next: Category = { ...existing, ...patch, id };
    await this.updateRowByPredicate(SHEET_TABS.CATEGORIES, (r) => r.id === id, this.serializeCategory(next));
    return next;
  }

  async getProducts(options: { publishedOnly?: boolean; forceRefresh?: boolean } = {}): Promise<Product[]> {
    await this.init();
    const [cats, entry] = await Promise.all([
      this.getCategories(false),
      this.readTab(SHEET_TABS.PRODUCTS, Boolean(options.forceRefresh)),
    ]);
    const catByIdOrName = new Map<string, Category>();
    for (const c of cats) {
      catByIdOrName.set(c.id.toLowerCase(), c);
      catByIdOrName.set(c.name.toLowerCase(), c);
      catByIdOrName.set(c.slug.toLowerCase(), c);
    }
    let products = entry.rows.map((r) => this.deserializeProduct(r.data, catByIdOrName));
    if (options.publishedOnly) {
      products = products.filter((p) => p.visibility === 'published');
    }
    return products;
  }

  async getProductByIdOrSlug(idOrSlug: string): Promise<Product | null> {
    const products = await this.getProducts({ publishedOnly: false });
    return products.find((p) => p.id === idOrSlug || p.slug === idOrSlug) || null;
  }

  async createProduct(product: Product): Promise<Product> {
    await this.init();
    await this.appendRows(SHEET_TABS.PRODUCTS, [this.serializeProduct(product)]);
    const cats = await this.getCategories(false);
    const cat = cats.find((c) => c.id === product.category_id);
    return { ...product, category_name: cat?.name || product.category_name };
  }

  async updateProduct(id: string, patch: Partial<Product>): Promise<Product | null> {
    await this.init();
    const products = await this.getProducts({ publishedOnly: false, forceRefresh: true });
    const existing = products.find((p) => p.id === id);
    if (!existing) return null;
    const next: Product = { ...existing, ...patch, id };
    await this.updateRowByPredicate(SHEET_TABS.PRODUCTS, (r) => r.id === id, this.serializeProduct(next));
    return next;
  }

  async deleteProduct(id: string): Promise<boolean> {
    await this.init();
    const deleted = await this.deleteRowsByPredicate(SHEET_TABS.PRODUCTS, (r) => r.id === id);
    return deleted > 0;
  }

  async adjustProductStock(
    productId: string,
    variantId: string | undefined,
    delta: number,
    reason: string,
    actorName: string
  ): Promise<Product | null> {
    await this.init();
    const products = await this.getProducts({ publishedOnly: false, forceRefresh: true });
    const prod = products.find((p) => p.id === productId);
    if (!prod) return null;

    let variantSku = prod.sku;
    const variants = prod.variants.map((v) => ({ ...v }));
    let nextStock = prod.stock_qty;

    if (variantId && variants.length > 0) {
      const idx = variants.findIndex((v) => v.id === variantId);
      if (idx !== -1) {
        variants[idx].stock_qty = Math.max(0, Number(variants[idx].stock_qty || 0) + delta);
        variantSku = variants[idx].sku;
        nextStock = variants.reduce((sum, v) => sum + Number(v.stock_qty || 0), 0);
      } else {
        nextStock = Math.max(0, prod.stock_qty + delta);
      }
    } else {
      nextStock = Math.max(0, prod.stock_qty + delta);
    }

    const updated = await this.updateProduct(productId, {
      variants,
      stock_qty: nextStock,
    });

    await this.appendRows(SHEET_TABS.STOCK_HISTORY, [
      {
        id: newId('stk'),
        product_id: productId,
        variant_sku: variantSku,
        delta: String(delta),
        reason,
        actor_name: actorName,
        created_at: new Date().toISOString(),
      },
    ]);

    return updated;
  }

  async incrementProductSales(productId: string, qty: number): Promise<void> {
    const products = await this.getProducts({ publishedOnly: false, forceRefresh: true });
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    await this.updateProduct(productId, { sales_count: prod.sales_count + qty });
  }

  async getStockHistory(limit = 100): Promise<StockHistoryRecord[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.STOCK_HISTORY);
    return entry.rows
      .map((r) => ({
        id: r.data.id,
        product_id: r.data.product_id,
        variant_sku: r.data.variant_sku,
        delta: toNum(r.data.delta, 0),
        reason: r.data.reason,
        actor_name: r.data.actor_name,
        created_at: r.data.created_at,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  // Customers & Staff
  async getCustomers(): Promise<StoredUserRecord[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.CUSTOMERS);
    return entry.rows
      .map((r) => this.deserializeUser(r.data))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getStaff(): Promise<StoredUserRecord[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.STAFF);
    return entry.rows
      .map((r) => this.deserializeUser(r.data))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  async getUserById(id: string): Promise<StoredUserRecord | null> {
    const [staff, customers] = await Promise.all([this.getStaff(), this.getCustomers()]);
    return staff.find((u) => u.id === id) || customers.find((u) => u.id === id) || null;
  }

  async getUserByEmail(email: string): Promise<StoredUserRecord | null> {
    const target = email.trim().toLowerCase();
    if (!target) return null;
    const [staff, customers] = await Promise.all([this.getStaff(), this.getCustomers()]);
    return staff.find((u) => u.email.toLowerCase() === target) || customers.find((u) => u.email.toLowerCase() === target) || null;
  }

  async getUserByPhone(phone: string): Promise<StoredUserRecord | null> {
    const target = normalizePkPhone(phone);
    if (!target) return null;
    const customers = await this.getCustomers();
    return customers.find((u) => u.phone === target) || null;
  }

  async hasClaimedOwner(): Promise<boolean> {
    const staff = await this.getStaff();
    return staff.some((u) => u.role === 'owner' && Boolean(u.password_hash));
  }

  async getFirstOwner(): Promise<StoredUserRecord | null> {
    const staff = await this.getStaff();
    return staff.find((u) => u.role === 'owner') || null;
  }

  async createUser(user: StoredUserRecord): Promise<StoredUserRecord> {
    await this.init();
    if (user.role === 'customer') {
      await this.appendRows(SHEET_TABS.CUSTOMERS, [this.serializeCustomer(user)]);
    } else {
      await this.appendRows(SHEET_TABS.STAFF, [this.serializeStaff(user)]);
    }
    return user;
  }

  async updateUser(id: string, patch: Partial<StoredUserRecord>): Promise<StoredUserRecord | null> {
    await this.init();
    const staff = await this.getStaff();
    const st = staff.find((u) => u.id === id);
    if (st) {
      const next: StoredUserRecord = { ...st, ...patch, id };
      await this.updateRowByPredicate(SHEET_TABS.STAFF, (r) => r.id === id, this.serializeStaff(next));
      return next;
    }
    const customers = await this.getCustomers();
    const cu = customers.find((u) => u.id === id);
    if (cu) {
      const next: StoredUserRecord = { ...cu, ...patch, id, updated_at: new Date().toISOString() };
      await this.updateRowByPredicate(SHEET_TABS.CUSTOMERS, (r) => r.id === id, this.serializeCustomer(next));
      return next;
    }
    return null;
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
    const customers = await this.getCustomers();
    const existing =
      (input.userId ? customers.find((c) => c.id === input.userId) : undefined) ||
      customers.find((c) => c.phone === input.phone) ||
      (input.email ? customers.find((c) => c.email && c.email === input.email?.toLowerCase()) : undefined);

    const now = new Date().toISOString();
    if (existing) {
      const next: StoredUserRecord = {
        ...existing,
        name: existing.name || input.name,
        email: existing.email || input.email?.toLowerCase() || '',
        phone: existing.phone || input.phone,
        city: input.city || existing.city,
        address_summary: input.addressSummary || existing.address_summary,
        order_count: (existing.order_count || 0) + 1,
        total_spend_pkr: (existing.total_spend_pkr || 0) + input.orderTotalPkr,
        updated_at: now,
      };
      await this.updateRowByPredicate(SHEET_TABS.CUSTOMERS, (r) => r.id === existing.id, this.serializeCustomer(next));
    } else {
      const created: StoredUserRecord = {
        id: input.userId || newId('cust'),
        name: input.name,
        email: input.email?.toLowerCase() || '',
        phone: input.phone,
        city: input.city,
        address_summary: input.addressSummary,
        password_hash: '',
        role: 'customer',
        is_blocked: false,
        is_cod_flagged: false,
        notes: 'Created from checkout',
        order_count: 1,
        total_spend_pkr: input.orderTotalPkr,
        created_at: now,
        updated_at: now,
      };
      await this.appendRows(SHEET_TABS.CUSTOMERS, [this.serializeCustomer(created)]);
    }
  }

  async deleteUserAndData(userId: string): Promise<void> {
    await this.init();
    await Promise.all([
      this.deleteRowsByPredicate(SHEET_TABS.ADDRESSES, (r) => r.user_id === userId),
      this.deleteRowsByPredicate(SHEET_TABS.WISHLISTS, (r) => r.user_id === userId),
      this.deleteRowsByPredicate(SHEET_TABS.CARTS, (r) => r.user_id === userId),
      this.deleteRowsByPredicate(SHEET_TABS.CUSTOMERS, (r) => r.id === userId),
    ]);
    const orders = await this.getOrders({ forceRefresh: true });
    for (const o of orders) {
      if (o.user_id === userId) {
        await this.updateOrder(o.id, { user_id: null, customer_email: '' });
      }
    }
  }

  // Addresses, Carts, Wishlists
  async getAddresses(userId: string): Promise<Address[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.ADDRESSES);
    return entry.rows
      .filter((r) => r.data.user_id === userId)
      .map((r) => ({
        id: r.data.id,
        label: (r.data.label || 'Home') as Address['label'],
        full_name: r.data.full_name,
        phone: recoverPhone(r.data.phone),
        province: r.data.province,
        city: r.data.city,
        area: r.data.area,
        street: r.data.street,
        house_no: r.data.house_no,
        landmark: r.data.landmark || '',
        postal_code: r.data.postal_code || '',
        is_default: toBool(r.data.is_default, false),
      }))
      .sort((a, b) => (a.is_default === b.is_default ? 0 : a.is_default ? -1 : 1));
  }

  async addAddress(userId: string, address: Address): Promise<Address[]> {
    await this.init();
    if (address.is_default) {
      const existing = await this.getAddresses(userId);
      for (const a of existing) {
        if (a.is_default) {
          await this.updateRowByPredicate(SHEET_TABS.ADDRESSES, (r) => r.id === a.id, { is_default: '0' });
        }
      }
    }
    await this.appendRows(SHEET_TABS.ADDRESSES, [
      {
        id: address.id,
        user_id: userId,
        label: address.label,
        full_name: address.full_name,
        phone: address.phone,
        province: address.province,
        city: address.city,
        area: address.area,
        street: address.street,
        house_no: address.house_no,
        landmark: address.landmark || '',
        postal_code: address.postal_code || '',
        is_default: address.is_default ? '1' : '0',
      },
    ]);
    return this.getAddresses(userId);
  }

  async deleteAddress(userId: string, addressId: string): Promise<void> {
    await this.init();
    await this.deleteRowsByPredicate(SHEET_TABS.ADDRESSES, (r) => r.id === addressId && r.user_id === userId);
  }

  async getCart(userId: string): Promise<CartItem[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.CARTS);
    const row = entry.rows.find((r) => r.data.user_id === userId);
    return row ? parseJsonSafe<CartItem[]>(row.data.items_json, []) : [];
  }

  async saveCart(userId: string, items: CartItem[]): Promise<void> {
    await this.init();
    const payload = { user_id: userId, items_json: JSON.stringify(items), updated_at: new Date().toISOString() };
    const updated = await this.updateRowByPredicate(SHEET_TABS.CARTS, (r) => r.user_id === userId, payload);
    if (!updated) {
      await this.appendRows(SHEET_TABS.CARTS, [payload]);
    }
  }

  async clearCart(userId: string): Promise<void> {
    await this.init();
    await this.deleteRowsByPredicate(SHEET_TABS.CARTS, (r) => r.user_id === userId);
  }

  async getWishlist(userId: string): Promise<WishlistRecord[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.WISHLISTS);
    return entry.rows
      .filter((r) => r.data.user_id === userId)
      .map((r) => ({
        id: r.data.id,
        user_id: r.data.user_id,
        product_id: r.data.product_id,
        notify_restock: toBool(r.data.notify_restock, true),
        notify_price_drop: toBool(r.data.notify_price_drop, true),
        created_at: r.data.created_at,
      }));
  }

  async toggleWishlist(userId: string, productId: string): Promise<boolean> {
    await this.init();
    const existing = await this.getWishlist(userId);
    const found = existing.find((w) => w.product_id === productId);
    if (found) {
      await this.deleteRowsByPredicate(SHEET_TABS.WISHLISTS, (r) => r.id === found.id);
      return false;
    }
    await this.appendRows(SHEET_TABS.WISHLISTS, [
      {
        id: newId('wsh'),
        user_id: userId,
        product_id: productId,
        notify_restock: '1',
        notify_price_drop: '1',
        created_at: new Date().toISOString(),
      },
    ]);
    return true;
  }

  async updateWishlistPrefs(userId: string, productId: string, notifyRestock: boolean, notifyPriceDrop: boolean): Promise<void> {
    await this.init();
    await this.updateRowByPredicate(
      SHEET_TABS.WISHLISTS,
      (r) => r.user_id === userId && r.product_id === productId,
      { notify_restock: notifyRestock ? '1' : '0', notify_price_drop: notifyPriceDrop ? '1' : '0' }
    );
  }

  // Orders & Transactions & Returns
  async getOrders(options: { forceRefresh?: boolean } = {}): Promise<Order[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.ORDERS, Boolean(options.forceRefresh));
    return entry.rows
      .map((r) => this.deserializeOrder(r.data))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getOrderById(id: string): Promise<Order | null> {
    const orders = await this.getOrders({ forceRefresh: true });
    return orders.find((o) => o.id === id) || null;
  }

  async getOrderByNumber(orderNumber: string): Promise<Order | null> {
    const target = orderNumber.trim().toUpperCase();
    const orders = await this.getOrders({ forceRefresh: true });
    return orders.find((o) => o.order_number.toUpperCase() === target) || null;
  }

  async getOrderByIdempotencyKey(key: string): Promise<Order | null> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.ORDERS, true);
    const match = entry.rows.find((r) => r.data.idempotency_key === key);
    return match ? this.deserializeOrder(match.data) : null;
  }

  async createOrder(order: Order & { idempotency_key?: string }): Promise<Order> {
    await this.init();
    await this.appendRows(SHEET_TABS.ORDERS, [this.serializeOrder(order)]);
    return order;
  }

  async updateOrder(id: string, patch: Partial<Order>): Promise<Order | null> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.ORDERS, true);
    const row = entry.rows.find((r) => r.data.id === id);
    if (!row) return null;
    const existing = this.deserializeOrder(row.data);
    const next = { ...existing, ...patch, id };
    await this.updateRowByPredicate(SHEET_TABS.ORDERS, (r) => r.id === id, this.serializeOrder(next));
    return next;
  }

  async getTransactions(limit = 100): Promise<PaymentTransaction[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.PAYMENT_TRANSACTIONS);
    return entry.rows
      .map((r) => ({
        id: r.data.id,
        order_id: r.data.order_id,
        order_number: r.data.order_number,
        gateway: r.data.gateway,
        gateway_ref: r.data.gateway_ref,
        amount_pkr: toNum(r.data.amount_pkr, 0),
        currency: r.data.currency || 'PKR',
        type: (r.data.type === 'refund' ? 'refund' : 'charge') as 'charge' | 'refund',
        status: r.data.status,
        created_at: r.data.created_at,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async hasTransactionIdempotency(key: string): Promise<boolean> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.PAYMENT_TRANSACTIONS, true);
    return entry.rows.some((r) => r.data.idempotency_key === key);
  }

  async createTransaction(txn: PaymentTransaction & { idempotency_key?: string; payload_json?: string }): Promise<void> {
    await this.init();
    await this.appendRows(SHEET_TABS.PAYMENT_TRANSACTIONS, [
      {
        id: txn.id,
        order_id: txn.order_id,
        order_number: txn.order_number,
        gateway: txn.gateway,
        gateway_ref: txn.gateway_ref,
        amount_pkr: String(txn.amount_pkr),
        currency: txn.currency || 'PKR',
        type: txn.type,
        status: txn.status,
        idempotency_key: txn.idempotency_key || '',
        payload_json: txn.payload_json || '{}',
        created_at: txn.created_at,
      },
    ]);
  }

  async getReturns(): Promise<ReturnRequest[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.RETURNS);
    return entry.rows
      .map((r) => this.deserializeReturn(r.data))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getReturnsByOrderId(orderId: string): Promise<ReturnRequest[]> {
    const all = await this.getReturns();
    return all.filter((r) => r.order_id === orderId);
  }

  async getReturnById(id: string): Promise<ReturnRequest | null> {
    const all = await this.getReturns();
    return all.find((r) => r.id === id) || null;
  }

  async createReturn(ret: ReturnRequest): Promise<ReturnRequest> {
    await this.init();
    await this.appendRows(SHEET_TABS.RETURNS, [this.serializeReturn(ret)]);
    return ret;
  }

  async updateReturn(id: string, patch: Partial<ReturnRequest>): Promise<ReturnRequest | null> {
    await this.init();
    const existing = await this.getReturnById(id);
    if (!existing) return null;
    const next: ReturnRequest = { ...existing, ...patch, id };
    await this.updateRowByPredicate(SHEET_TABS.RETURNS, (r) => r.id === id, this.serializeReturn(next));
    return next;
  }

  // Reviews, Coupons, Delivery Zones, Store Settings
  async getReviews(options: { productId?: string; approvedOnly?: boolean } = {}): Promise<Review[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.REVIEWS);
    let list = entry.rows.map((r) => this.deserializeReview(r.data));
    if (options.productId) list = list.filter((r) => r.product_id === options.productId);
    if (options.approvedOnly) list = list.filter((r) => r.status === 'approved');
    return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getReviewById(id: string): Promise<Review | null> {
    const all = await this.getReviews();
    return all.find((r) => r.id === id) || null;
  }

  async createReview(rev: Review): Promise<Review> {
    await this.init();
    await this.appendRows(SHEET_TABS.REVIEWS, [this.serializeReview(rev)]);
    await this.recalculateProductRating(rev.product_id);
    return rev;
  }

  async updateReview(id: string, patch: Partial<Review>): Promise<Review | null> {
    await this.init();
    const existing = await this.getReviewById(id);
    if (!existing) return null;
    const next: Review = { ...existing, ...patch, id };
    await this.updateRowByPredicate(SHEET_TABS.REVIEWS, (r) => r.id === id, this.serializeReview(next));
    await this.recalculateProductRating(existing.product_id);
    return next;
  }

  private async recalculateProductRating(productId: string): Promise<void> {
    const approved = await this.getReviews({ productId, approvedOnly: true });
    if (approved.length === 0) return;
    const avg = approved.reduce((s, r) => s + r.rating, 0) / approved.length;
    await this.updateProduct(productId, {
      rating_avg: Math.round(avg * 10) / 10,
      review_count: approved.length,
    });
  }

  async getCoupons(): Promise<Coupon[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.COUPONS);
    return entry.rows.map((r) => this.deserializeCoupon(r.data));
  }

  async getCouponByCode(code: string): Promise<Coupon | null> {
    const target = code.trim().toUpperCase();
    const all = await this.getCoupons();
    return all.find((c) => c.code.toUpperCase() === target) || null;
  }

  async createCoupon(coupon: Coupon): Promise<Coupon> {
    await this.init();
    await this.appendRows(SHEET_TABS.COUPONS, [this.serializeCoupon(coupon)]);
    return coupon;
  }

  async updateCoupon(id: string, patch: Partial<Coupon>): Promise<Coupon | null> {
    await this.init();
    const all = await this.getCoupons();
    const existing = all.find((c) => c.id === id);
    if (!existing) return null;
    const next: Coupon = { ...existing, ...patch, id };
    await this.updateRowByPredicate(SHEET_TABS.COUPONS, (r) => r.id === id, this.serializeCoupon(next));
    return next;
  }

  async deleteCoupon(id: string): Promise<void> {
    await this.init();
    await this.deleteRowsByPredicate(SHEET_TABS.COUPONS, (r) => r.id === id);
  }

  async getDeliveryZones(): Promise<DeliveryZone[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.DELIVERY_ZONES);
    return entry.rows.map((r) => this.deserializeDeliveryZone(r.data));
  }

  async updateDeliveryZone(id: string, patch: Partial<DeliveryZone>): Promise<DeliveryZone | null> {
    await this.init();
    const all = await this.getDeliveryZones();
    const existing = all.find((z) => z.id === id);
    if (!existing) return null;
    const next: DeliveryZone = { ...existing, ...patch, id };
    await this.updateRowByPredicate(SHEET_TABS.DELIVERY_ZONES, (r) => r.id === id, this.serializeDeliveryZone(next));
    return next;
  }

  async getStoreSettings(): Promise<StoreSettings> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.STORE_SETTINGS);
    const row = entry.rows.find((r) => r.data.key === 'store_config');
    if (!row) return DEFAULT_STORE_SETTINGS;
    return { ...DEFAULT_STORE_SETTINGS, ...parseJsonSafe<Partial<StoreSettings>>(row.data.value_json, {}) };
  }

  async saveStoreSettings(settings: StoreSettings): Promise<StoreSettings> {
    await this.init();
    const payload = {
      key: 'store_config',
      value_json: JSON.stringify(settings),
      updated_at: new Date().toISOString(),
    };
    const updated = await this.updateRowByPredicate(SHEET_TABS.STORE_SETTINGS, (r) => r.key === 'store_config', payload);
    if (!updated) {
      await this.appendRows(SHEET_TABS.STORE_SETTINGS, [payload]);
    }
    return settings;
  }

  // Logs, Analytics, Newsletter
  async logAudit(
    actor: { id: string; name: string; role: string },
    action: string,
    targetType: string,
    targetId: string,
    details: string
  ): Promise<void> {
    await this.init();
    await this.appendRows(SHEET_TABS.AUDIT_LOGS, [
      {
        id: newId('aud'),
        actor_id: actor.id,
        actor_name: actor.name,
        actor_role: actor.role,
        action,
        target_type: targetType,
        target_id: targetId,
        details,
        created_at: new Date().toISOString(),
      },
    ]);
  }

  async getAuditLogs(limit = 100): Promise<AuditLog[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.AUDIT_LOGS);
    return entry.rows
      .map((r) => ({
        id: r.data.id,
        actor_id: r.data.actor_id,
        actor_name: r.data.actor_name,
        actor_role: r.data.actor_role,
        action: r.data.action,
        target_type: r.data.target_type,
        target_id: r.data.target_id,
        details: r.data.details,
        created_at: r.data.created_at,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async logNotification(
    orderNumber: string,
    channel: 'email' | 'sms' | 'whatsapp',
    recipient: string,
    event: string,
    message: string
  ): Promise<void> {
    if (!recipient) return;
    await this.init();
    await this.appendRows(SHEET_TABS.NOTIFICATIONS_LOG, [
      {
        id: newId('ntf'),
        order_number: orderNumber,
        channel,
        recipient,
        event,
        message,
        status: 'sent',
        created_at: new Date().toISOString(),
      },
    ]);
  }

  async getNotifications(limit = 60): Promise<NotificationRecord[]> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.NOTIFICATIONS_LOG);
    return entry.rows
      .map((r) => ({
        id: r.data.id,
        order_number: r.data.order_number,
        channel: (r.data.channel || 'sms') as 'email' | 'sms' | 'whatsapp',
        recipient: r.data.recipient,
        event: r.data.event,
        message: r.data.message,
        status: r.data.status || 'sent',
        created_at: r.data.created_at,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async trackAnalyticsEvent(eventType: string, _productId = ''): Promise<void> {
    this.analyticsCounts[eventType] = (this.analyticsCounts[eventType] || 0) + 1;
  }

  async getAnalyticsCounts(): Promise<Record<string, number>> {
    return { ...this.analyticsCounts };
  }

  async subscribeNewsletter(contact: string, channel: string): Promise<void> {
    await this.init();
    const entry = await this.readTab(SHEET_TABS.NEWSLETTER);
    if (entry.rows.some((r) => r.data.contact.toLowerCase() === contact.toLowerCase())) {
      return;
    }
    await this.appendRows(SHEET_TABS.NEWSLETTER, [
      {
        id: newId('sub'),
        contact,
        channel,
        created_at: new Date().toISOString(),
      },
    ]);
  }
}
