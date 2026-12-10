import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Download,
  LayoutDashboard,
  Lock,
  LogOut,
  Package,
  Plus,
  Settings,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AuditLog,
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
} from '../../types';
import { downloadCsv, formatDateTime, formatPkr } from '../../utils/format';
import { apiFetch, readApiError } from '../../utils/staticFallback';
import {
  InventoryManager,
  OrdersManager,
  ProductsManager,
  ReturnsAndCustomersManager,
} from './AdminCatalogAndOrders';

interface AdminPortalProps {
  onBackToStore: () => void;
  onStorefrontUpdated: () => void;
}

type AdminSection =
  | 'overview'
  | 'products'
  | 'inventory'
  | 'orders'
  | 'customers'
  | 'promotions'
  | 'finance'
  | 'settings';

interface OverviewData {
  snapshot: {
    today_orders: number;
    today_revenue_pkr: number;
    total_revenue_pkr: number;
    total_orders: number;
    pending_cod_confirmations: number;
    orders_to_ship: number;
    failed_payments: number;
    open_returns: number;
  };
  trend: { label: string; revenue: number; orders: number }[];
  top_selling: Product[];
  slow_moving: Product[];
  low_stock: Product[];
  inventory_valuation_pkr: number;
  funnel: {
    visits: number;
    product_views: number;
    add_to_cart: number;
    checkout_started: number;
    orders: number;
  };
  sales_by_city: { city: string; orders: number; revenue: number }[];
  sales_by_category: { category: string; units: number; revenue: number }[];
  payment_split: {
    cod_count: number;
    cod_revenue_pkr: number;
    card_count: number;
    card_revenue_pkr: number;
  };
  courier_performance: { courier: string; shipped: number; delivered: number; failed: number }[];
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  onBackToStore,
  onStorefrontUpdated,
}) => {
  // Keep admin token in JS/React memory only (no localStorage token storage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<UserProfile | null>(null);

  const [authStatus, setAuthStatus] = useState<{
    envPasscodeConfigured: boolean;
    ownerClaimed: boolean;
  } | null>(null);

  // Auth form fields
  const [claimName, setClaimName] = useState('IS Tech Owner');
  const [claimEmail, setClaimEmail] = useState('owner@istech.pk');
  const [claimPassword, setClaimPassword] = useState('');
  const [loginEmail, setLoginEmail] = useState('owner@istech.pk');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState('');

  const [section, setSection] = useState<AdminSection>('overview');
  const [trendPeriod, setTrendPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [stockHistory, setStockHistory] = useState<
    { id: string; product_id: string; variant_sku: string; delta: number; reason: string; actor_name: string; created_at: string }[]
  >([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [customers, setCustomers] = useState<(UserProfile & { order_count: number; total_spend_pkr: number })[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [codSettlements, setCodSettlements] = useState<
    { courier: string; expected_pkr: number; collected_pkr: number; pending_orders: number }[]
  >([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [staffList, setStaffList] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<
    { id: string; order_number: string; channel: string; recipient: string; event: string; message: string; created_at: string }[]
  >([]);

  // Promotions state
  const [cpnCode, setCpnCode] = useState('');
  const [cpnType, setCpnType] = useState<'percent' | 'fixed'>('percent');
  const [cpnVal, setCpnVal] = useState(10);
  const [cpnMin, setCpnMin] = useState(2000);
  const [cpnFirstOnly, setCpnFirstOnly] = useState(false);

  // Staff creator state
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPass, setStaffPass] = useState('');
  const [staffRole, setStaffRole] = useState<UserRole>('order_processor');
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  useEffect(() => {
    apiFetch('/api/admin/auth-status')
      .then((r) => r.json())
      .then((d) => setAuthStatus(d))
      .catch(() => {});
  }, []);

  const loadAllAdminData = async (tok = adminToken, period = trendPeriod) => {
    if (!tok) return;
    setLoadingData(true);
    setDataError('');
    const h = { Authorization: `Bearer ${tok}` };

    const safeFetch = async (url: string) => {
      const r = await apiFetch(url, { headers: h });
      if (!r.ok) {
        const msg = await readApiError(r, 'Could not load admin data.');
        setDataError((prev) => prev || msg);
        return null;
      }
      return r.json();
    };

    try {
      const [ov, pr, ct, rv, iv, or, rt, cu, cp, fn, st] = await Promise.all([
        safeFetch(`/api/admin/overview?period=${period}`),
        safeFetch('/api/admin/products'),
        safeFetch('/api/admin/categories'),
        safeFetch('/api/admin/reviews'),
        safeFetch('/api/admin/inventory/history'),
        safeFetch('/api/admin/orders'),
        safeFetch('/api/admin/returns'),
        safeFetch('/api/admin/customers'),
        safeFetch('/api/admin/coupons'),
        safeFetch('/api/admin/finance'),
        safeFetch('/api/admin/settings'),
      ]);

      if (ov) setOverview(ov);
      if (pr) setProducts(pr.products || []);
      if (ct) setCategories(ct.categories || []);
      if (rv) setReviews(rv.reviews || []);
      if (iv) setStockHistory(iv.history || []);
      if (or) setOrders(or.orders || []);
      if (rt) setReturns(rt.returns || []);
      if (cu) setCustomers(cu.customers || []);
      if (cp) setCoupons(cp.coupons || []);
      if (fn) {
        setTransactions(fn.transactions || []);
        setCodSettlements(fn.cod_settlements || []);
      }
      if (st) {
        setSettings(st.settings);
        setZones(st.zones || []);
        setStaffList(st.staff || []);
        setAuditLogs(st.audit_logs || []);
        setNotifications(st.notifications || []);
      }
    } catch {
      setDataError('Network error loading dashboard data.');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (adminToken) loadAllAdminData(adminToken, trendPeriod);
  }, [adminToken, trendPeriod]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSubmitting) return;
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const res = await apiFetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: claimName, email: claimEmail, password: claimPassword }),
      });
      if (!res.ok) {
        setAuthError(await readApiError(res, 'Could not claim owner account.'));
        return;
      }
      const data = await res.json();
      setAdminToken(data.token);
      setAdminUser(data.user);
      setAuthStatus({ envPasscodeConfigured: false, ownerClaimed: true });
    } catch {
      setAuthError('Network error initializing owner dashboard.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSubmitting) return;
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const res = await apiFetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      if (!res.ok) {
        setAuthError(await readApiError(res, 'Invalid credentials.'));
        return;
      }
      const data = await res.json();
      setAdminToken(data.token);
      setAdminUser(data.user);
    } catch {
      setAuthError('Network error signing in.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  if (!adminToken || !adminUser) {
    const showBootstrap =
      authStatus && !authStatus.envPasscodeConfigured && !authStatus.ownerClaimed;

    return (
      <div className="min-h-screen bg-[#0F172A] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl max-w-md w-full p-6 sm:p-8 border border-slate-200 shadow-2xl space-y-5">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
              <Lock className="w-4 h-4" />
              <span>IS Tech Operations Console</span>
            </div>
            <button
              type="button"
              onClick={onBackToStore}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Storefront</span>
            </button>
          </div>

          {showBootstrap ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900">
                  Claim Owner Admin Account
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  First-run setup: set the Owner password for IS Tech Admin. Once claimed, this setup locks permanently.
                </p>
              </div>
              <input
                type="text"
                required
                value={claimName}
                onChange={(e) => setClaimName(e.target.value)}
                placeholder="Owner Full Name"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg"
              />
              <input
                type="email"
                required
                value={claimEmail}
                onChange={(e) => setClaimEmail(e.target.value)}
                placeholder="Owner Email"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg"
              />
              <input
                type="password"
                required
                minLength={6}
                value={claimPassword}
                onChange={(e) => setClaimPassword(e.target.value)}
                placeholder="Choose Owner Password (6+ chars)"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg"
              />
              {authError && <p className="text-xs text-red-600">{authError}</p>}
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {authSubmitting ? 'Initializing...' : 'Initialize Owner Dashboard'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900">Staff Sign In</h1>
                <p className="text-xs text-slate-500 mt-1">
                  {authStatus?.envPasscodeConfigured
                    ? 'Enter your staff email & password, or the configured owner passcode.'
                    : 'Sign in with your Owner, Manager, Order Processor, Catalog Editor, or Support account.'}
                </p>
              </div>
              {!authStatus?.envPasscodeConfigured && (
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="Staff Email"
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg"
                />
              )}
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder={authStatus?.envPasscodeConfigured ? 'Admin Passcode / Password' : 'Password'}
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg"
              />
              {authError && <p className="text-xs text-red-600">{authError}</p>}
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-blue-600 text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {authSubmitting ? 'Signing in...' : 'Access Dashboard'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const role = adminUser.role;
  const can = (scope: string) => {
    if (role === 'owner') return true;
    const map: Record<UserRole, string[]> = {
      customer: [],
      owner: ['*'],
      manager: ['overview', 'products', 'inventory', 'orders', 'customers', 'promotions', 'finance'],
      order_processor: ['overview', 'orders', 'customers'],
      catalog_editor: ['overview', 'products', 'inventory'],
      support: ['overview', 'orders', 'customers'],
    };
    return map[role]?.includes(scope) || false;
  };

  const navItems: { id: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'products', label: 'Products & Catalog', icon: Package },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'orders', label: 'Orders & Dispatch', icon: ClipboardList },
    { id: 'customers', label: 'Returns & Customers', icon: Users },
    { id: 'promotions', label: 'Promotions & Banners', icon: Tag },
    { id: 'finance', label: 'Finance & Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Settings & Audit', icon: Settings },
  ].filter((n) => can(n.id)) as {
    id: AdminSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];

  const maxTrendRev = Math.max(1, ...(overview?.trend.map((t) => t.revenue) || [1]));

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-[#0F172A] text-slate-300 flex flex-col shrink-0 no-print">
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <div className="font-display font-bold text-white text-base">IS Tech Admin</div>
            <div className="text-[11px] text-blue-400 uppercase tracking-wider font-semibold mt-0.5">
              {adminUser.role.replace('_', ' ')}
            </div>
          </div>
          <button
            type="button"
            onClick={onBackToStore}
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-white font-medium"
          >
            Store
          </button>
        </div>

        <nav className="p-3 flex md:flex-col gap-1 overflow-x-auto flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`px-3 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2.5 whitespace-nowrap shrink-0 transition-colors ${
                  section === item.id
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 hidden md:flex items-center justify-between text-xs">
          <div className="truncate">
            <div className="font-semibold text-white truncate">{adminUser.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{adminUser.email}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setAdminToken(null);
              setAdminUser(null);
            }}
            title="Sign out"
            className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-zinc-200 px-6 flex items-center justify-between no-print">
          <div className="text-xs text-slate-500">
            IS Tech Admin <span className="mx-1">/</span>{' '}
            <strong className="text-slate-900">
              {navItems.find((n) => n.id === section)?.label}
            </strong>
          </div>
          <button
            type="button"
            disabled={loadingData}
            onClick={() => loadAllAdminData()}
            className="px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-semibold text-slate-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            {loadingData ? 'Syncing...' : 'Refresh Data'}
          </button>
        </header>

        <div className="p-5 sm:p-8 space-y-6 max-w-[1280px] w-full">
          {dataError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-center justify-between gap-3">
              <span>{dataError}</span>
              <button
                type="button"
                onClick={() => loadAllAdminData()}
                className="px-3 py-1 rounded bg-red-600 text-white font-semibold shrink-0"
              >
                Retry
              </button>
            </div>
          )}
          {section === 'overview' && overview && (
            <div className="space-y-6">
              {/* Today's Snapshot KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-white border border-zinc-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Total Revenue (PKR)</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-950 mt-1">
                    {formatPkr(overview.snapshot.total_revenue_pkr)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 font-mono">
                    Today: {formatPkr(overview.snapshot.today_revenue_pkr)}
                  </div>
                </div>

                <div className="bg-white border border-zinc-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Orders Today / Total</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-950 mt-1">
                    {overview.snapshot.today_orders} / {overview.snapshot.total_orders}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSection('orders')}
                  className="bg-white border border-zinc-200 hover:border-blue-500 rounded-xl p-4 text-left"
                >
                  <div className="text-xs text-slate-500">Pending COD Confirms</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                    {overview.snapshot.pending_cod_confirmations}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSection('orders')}
                  className="bg-white border border-zinc-200 hover:border-blue-500 rounded-xl p-4 text-left"
                >
                  <div className="text-xs text-slate-500">Orders to Ship</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-blue-700 mt-1">
                    {overview.snapshot.orders_to_ship}
                  </div>
                </button>

                <div className="bg-white border border-zinc-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Failed Payments</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-red-600 mt-1">
                    {overview.snapshot.failed_payments}
                  </div>
                </div>
              </div>

              {/* Sales Trend Chart + Low Stock Alerts */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display font-bold text-base text-slate-900">
                      Revenue Trend (PKR)
                    </h2>
                    <div className="inline-flex p-0.5 bg-zinc-100 rounded-lg text-[11px] font-semibold">
                      {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setTrendPeriod(p)}
                          className={`px-2.5 py-1 rounded-md capitalize ${
                            trendPeriod === p ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="h-52 flex items-end gap-3 pt-4 border-b border-zinc-200 pb-2">
                    {overview.trend.map((b) => {
                      const pct = Math.max(4, Math.round((b.revenue / maxTrendRev) * 100));
                      return (
                        <div key={b.label} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <span className="text-[10px] font-mono tabular-nums text-slate-500">
                            {b.revenue > 0 ? `${Math.round(b.revenue / 1000)}k` : '0'}
                          </span>
                          <div
                            className="w-full max-w-[44px] bg-blue-600 rounded-t-md transition-all"
                            style={{ height: `${pct}%` }}
                            title={`${b.label}: ${formatPkr(b.revenue)} (${b.orders} orders)`}
                          />
                          <span className="text-[11px] text-slate-600 font-medium">{b.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-4 bg-white border border-zinc-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display font-bold text-base text-slate-900">Low Stock Alerts</h2>
                    <span className="text-xs font-mono text-amber-700 font-semibold">
                      {overview.low_stock.length} items
                    </span>
                  </div>
                  <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
                    {overview.low_stock.length === 0 ? (
                      <p className="text-slate-500">All SKUs above low-stock threshold.</p>
                    ) : (
                      overview.low_stock.map((p) => (
                        <div key={p.id} className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 flex justify-between items-center gap-2">
                          <span className="truncate font-medium text-slate-900">{p.name}</span>
                          <span className="font-mono font-bold text-amber-800 shrink-0">{p.stock_qty} left</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Top Selling Products */}
              <div className="bg-white border border-zinc-200 rounded-xl p-5">
                <h2 className="font-display font-bold text-base text-slate-900 mb-3">Top-Selling Products</h2>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
                  {overview.top_selling.map((p) => (
                    <div key={p.id} className="p-3 border border-zinc-200 rounded-lg">
                      <div className="font-semibold text-slate-900 line-clamp-2">{p.name}</div>
                      <div className="mt-2 flex justify-between font-mono text-slate-600">
                        <span>{p.sales_count} sold</span>
                        <span className="font-bold text-slate-900">{formatPkr(p.price_pkr)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'products' && (
            <ProductsManager
              authToken={adminToken}
              products={products}
              categories={categories}
              reviews={reviews}
              onReload={() => {
                loadAllAdminData();
                onStorefrontUpdated();
              }}
            />
          )}

          {section === 'inventory' && (
            <InventoryManager
              authToken={adminToken}
              products={products}
              history={stockHistory}
              onReload={() => {
                loadAllAdminData();
                onStorefrontUpdated();
              }}
            />
          )}

          {section === 'orders' && settings && (
            <OrdersManager
              authToken={adminToken}
              orders={orders}
              settings={settings}
              onReload={() => loadAllAdminData()}
            />
          )}

          {section === 'customers' && (
            <ReturnsAndCustomersManager
              authToken={adminToken}
              returns={returns}
              customers={customers}
              onReload={() => loadAllAdminData()}
            />
          )}

          {section === 'promotions' && settings && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 space-y-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiFetch('/api/admin/coupons', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                      body: JSON.stringify({
                        code: cpnCode,
                        type: cpnType,
                        value: cpnVal,
                        min_cart_pkr: cpnMin,
                        first_order_only: cpnFirstOnly,
                      }),
                    });
                    setCpnCode('');
                    loadAllAdminData();
                  }}
                  className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3 text-xs"
                >
                  <h3 className="font-display font-bold text-base text-slate-900">Create Coupon Code</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <input required value={cpnCode} onChange={(e) => setCpnCode(e.target.value.toUpperCase())} placeholder="CODE (e.g. EID20)" className="px-3 py-2 border border-zinc-200 rounded-lg font-mono uppercase" />
                    <select value={cpnType} onChange={(e) => setCpnType(e.target.value as 'percent' | 'fixed')} className="px-3 py-2 border border-zinc-200 rounded-lg bg-white">
                      <option value="percent">Percentage (%)</option>
                      <option value="fixed">Fixed PKR</option>
                    </select>
                    <input type="number" required value={cpnVal} onChange={(e) => setCpnVal(Number(e.target.value))} placeholder="Discount Value" className="px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
                    <input type="number" value={cpnMin} onChange={(e) => setCpnMin(Number(e.target.value))} placeholder="Min Cart (PKR)" className="px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
                  </div>
                  <label className="flex items-center gap-2 text-slate-700">
                    <input type="checkbox" checked={cpnFirstOnly} onChange={(e) => setCpnFirstOnly(e.target.checked)} />
                    <span>First-time customer orders only</span>
                  </label>
                  <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold inline-flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save Coupon</span>
                  </button>
                </form>

                <div className="bg-white border border-zinc-200 rounded-xl divide-y divide-zinc-100 text-xs">
                  {coupons.map((c) => (
                    <div key={c.id} className="p-3.5 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-mono font-bold text-slate-900">{c.code}</span>
                        <span className="ml-2 text-slate-600">
                          {c.type === 'percent' ? `${c.value}% off` : `${formatPkr(c.value)} off`} · Min {formatPkr(c.min_cart_pkr)} · Used {c.used_count}/{c.max_uses}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/coupons/${c.id}`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                              body: JSON.stringify({ is_active: !c.is_active }),
                            });
                            loadAllAdminData();
                          }}
                          className={`px-2.5 py-1 rounded border font-semibold ${c.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-zinc-100 text-slate-500 border-zinc-200'}`}
                        >
                          {c.is_active ? 'Active' : 'Paused'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/coupons/${c.id}`, {
                              method: 'DELETE',
                              headers: { Authorization: `Bearer ${adminToken}` },
                            });
                            loadAllAdminData();
                          }}
                          className="p-1 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Homepage Banners & Promo Strip Editor (no-code) */}
              <div className="lg:col-span-6 bg-white border border-zinc-200 rounded-xl p-5 space-y-4 text-xs">
                <h3 className="font-display font-bold text-base text-slate-900">Homepage Banners &amp; Promo Strip</h3>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Top Announcement Strip</label>
                  <input
                    value={settings.promo_strip_text}
                    onChange={(e) => setSettings({ ...settings, promo_strip_text: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-lg"
                  />
                </div>
                {settings.banners.map((b, idx) => (
                  <div key={b.id} className="p-3 border border-zinc-200 rounded-lg space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-slate-900">Hero Slide {idx + 1}</span>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={b.active}
                          onChange={(e) => {
                            const next = [...settings.banners];
                            next[idx] = { ...b, active: e.target.checked };
                            setSettings({ ...settings, banners: next });
                          }}
                        />
                        <span>Active</span>
                      </label>
                    </div>
                    <input
                      value={b.title}
                      onChange={(e) => {
                        const next = [...settings.banners];
                        next[idx] = { ...b, title: e.target.value };
                        setSettings({ ...settings, banners: next });
                      }}
                      className="w-full px-2.5 py-1.5 border border-zinc-200 rounded"
                    />
                    <input
                      value={b.cta_label}
                      onChange={(e) => {
                        const next = [...settings.banners];
                        next[idx] = { ...b, cta_label: e.target.value };
                        setSettings({ ...settings, banners: next });
                      }}
                      className="w-full px-2.5 py-1.5 border border-zinc-200 rounded"
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/admin/settings', {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                      body: JSON.stringify(settings),
                    });
                    onStorefrontUpdated();
                    setSettingsSavedMsg('Banners updated on storefront!');
                    setTimeout(() => setSettingsSavedMsg(''), 2500);
                  }}
                  className="px-4 py-2.5 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Publish Homepage Changes
                </button>
                {settingsSavedMsg && <p className="text-emerald-700 font-medium">{settingsSavedMsg}</p>}
              </div>
            </div>
          )}

          {section === 'finance' && overview && (
            <div className="space-y-6">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <h2 className="font-display font-bold text-lg text-slate-900">
                  Finance, COD Reconciliation &amp; Conversion Reports
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'istech-accounting-transactions.csv',
                      ['Txn ID', 'Order #', 'Gateway', 'Ref', 'Type', 'Status', 'Amount PKR', 'Date'],
                      transactions.map((t) => [t.id, t.order_number, t.gateway, t.gateway_ref, t.type, t.status, t.amount_pkr, t.created_at])
                    )
                  }
                  className="px-3.5 py-2 rounded-lg border border-zinc-200 bg-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Accounting CSV</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="bg-white border border-zinc-200 rounded-xl p-4">
                  <div className="text-slate-500">Inventory Asset Valuation (Cost)</div>
                  <div className="text-xl font-bold font-mono tabular-nums mt-1">
                    {formatPkr(overview.inventory_valuation_pkr)}
                  </div>
                </div>
                <div className="bg-white border border-zinc-200 rounded-xl p-4">
                  <div className="text-slate-500">COD vs. Card Split</div>
                  <div className="text-sm font-bold font-mono tabular-nums mt-1">
                    COD: {overview.payment_split.cod_count} ({formatPkr(overview.payment_split.cod_revenue_pkr)})
                  </div>
                  <div className="text-sm font-bold font-mono tabular-nums text-blue-700">
                    Card: {overview.payment_split.card_count} ({formatPkr(overview.payment_split.card_revenue_pkr)})
                  </div>
                </div>
                <div className="bg-white border border-zinc-200 rounded-xl p-4">
                  <div className="text-slate-500">Conversion Funnel</div>
                  <div className="mt-1 font-mono text-[11px] space-y-0.5">
                    <div>Visits: {overview.funnel.visits} → Views: {overview.funnel.product_views}</div>
                    <div>Cart: {overview.funnel.add_to_cart} → Orders: {overview.funnel.orders}</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
                <div className="bg-white border border-zinc-200 rounded-xl p-5">
                  <h3 className="font-display font-bold text-sm mb-3">COD Settlement by Courier (Expected vs Received)</h3>
                  <table className="w-full text-left">
                    <thead className="text-slate-500 border-b border-zinc-200">
                      <tr>
                        <th className="py-2">Courier</th>
                        <th className="py-2 text-right">Expected</th>
                        <th className="py-2 text-right">Collected</th>
                        <th className="py-2 text-right">Pending #</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {codSettlements.map((s) => (
                        <tr key={s.courier}>
                          <td className="py-2 font-semibold">{s.courier}</td>
                          <td className="py-2 text-right font-mono tabular-nums">{formatPkr(s.expected_pkr)}</td>
                          <td className="py-2 text-right font-mono tabular-nums text-emerald-700 font-semibold">{formatPkr(s.collected_pkr)}</td>
                          <td className="py-2 text-right font-mono">{s.pending_orders}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="bg-white border border-zinc-200 rounded-xl p-5">
                  <h3 className="font-display font-bold text-sm mb-3">Sales by City</h3>
                  <table className="w-full text-left">
                    <thead className="text-slate-500 border-b border-zinc-200">
                      <tr>
                        <th className="py-2">City</th>
                        <th className="py-2 text-right">Orders</th>
                        <th className="py-2 text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {overview.sales_by_city.map((c) => (
                        <tr key={c.city}>
                          <td className="py-2 font-semibold">{c.city}</td>
                          <td className="py-2 text-right font-mono">{c.orders}</td>
                          <td className="py-2 text-right font-mono tabular-nums">{formatPkr(c.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-zinc-200 rounded-xl p-5 text-xs overflow-x-auto">
                <h3 className="font-display font-bold text-sm mb-3 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-blue-600" />
                  <span>Gateway Payment &amp; Refund Transactions</span>
                </h3>
                <table className="w-full text-left">
                  <thead className="text-slate-500 border-b border-zinc-200">
                    <tr>
                      <th className="py-2">Gateway Ref</th>
                      <th className="py-2">Order #</th>
                      <th className="py-2">Gateway</th>
                      <th className="py-2">Type</th>
                      <th className="py-2">Status</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {transactions.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2 font-mono">{t.gateway_ref}</td>
                        <td className="py-2 font-mono font-semibold">{t.order_number}</td>
                        <td className="py-2">{t.gateway}</td>
                        <td className="py-2 uppercase">{t.type}</td>
                        <td className="py-2 font-semibold">{t.status}</td>
                        <td className="py-2 text-right font-mono tabular-nums">{formatPkr(t.amount_pkr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'settings' && settings && (
            <div className="space-y-6 text-xs">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Store & Payment Rules */}
                <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3">
                  <h3 className="font-display font-bold text-base text-slate-900">Store, COD &amp; Delivery Rules</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium mb-1">Free Delivery Threshold (PKR)</label>
                      <input type="number" value={settings.free_delivery_threshold_pkr} onChange={(e) => setSettings({ ...settings, free_delivery_threshold_pkr: Number(e.target.value) })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">COD Handling Fee (PKR)</label>
                      <input type="number" value={settings.cod_fee_pkr} onChange={(e) => setSettings({ ...settings, cod_fee_pkr: Number(e.target.value) })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">COD Max Order Limit (PKR)</label>
                      <input type="number" value={settings.cod_max_order_pkr} onChange={(e) => setSettings({ ...settings, cod_max_order_pkr: Number(e.target.value) })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Support WhatsApp</label>
                      <input value={settings.support_whatsapp} onChange={(e) => setSettings({ ...settings, support_whatsapp: e.target.value })} className="w-full px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 pt-1">
                    <input type="checkbox" checked={settings.cod_require_otp_first_time} onChange={(e) => setSettings({ ...settings, cod_require_otp_first_time: e.target.checked })} />
                    <span>Require SMS/WhatsApp OTP for first-time COD customers</span>
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/admin/settings', {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                        body: JSON.stringify(settings),
                      });
                      onStorefrontUpdated();
                      setSettingsSavedMsg('Store settings saved!');
                      setTimeout(() => setSettingsSavedMsg(''), 2500);
                    }}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold"
                  >
                    Save Store Settings
                  </button>
                  {settingsSavedMsg && <span className="ml-3 text-emerald-700 font-semibold">{settingsSavedMsg}</span>}
                </div>

                {/* Staff Accounts (Owner Only) */}
                <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3">
                  <h3 className="font-display font-bold text-base text-slate-900">Staff Accounts &amp; Roles</h3>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const r = await apiFetch('/api/admin/staff', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                        body: JSON.stringify({ name: staffName, email: staffEmail, password: staffPass, role: staffRole }),
                      });
                      if (r.ok) {
                        setStaffName('');
                        setStaffEmail('');
                        setStaffPass('');
                        loadAllAdminData();
                      }
                    }}
                    className="grid grid-cols-2 gap-2"
                  >
                    <input required value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="Staff Name" className="px-2.5 py-1.5 border border-zinc-200 rounded" />
                    <input required type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} placeholder="Staff Email" className="px-2.5 py-1.5 border border-zinc-200 rounded" />
                    <input required type="password" minLength={6} value={staffPass} onChange={(e) => setStaffPass(e.target.value)} placeholder="Password" className="px-2.5 py-1.5 border border-zinc-200 rounded" />
                    <select value={staffRole} onChange={(e) => setStaffRole(e.target.value as UserRole)} className="px-2.5 py-1.5 border border-zinc-200 rounded bg-white">
                      <option value="manager">Manager</option>
                      <option value="order_processor">Order Processor</option>
                      <option value="catalog_editor">Catalog Editor</option>
                      <option value="support">Support</option>
                    </select>
                    <button type="submit" className="col-span-2 py-2 rounded bg-slate-900 text-white font-semibold">Add Staff Member</button>
                  </form>
                  <div className="divide-y divide-zinc-100 max-h-40 overflow-y-auto">
                    {staffList.map((s) => (
                      <div key={s.id} className="py-2 flex justify-between">
                        <span><strong>{s.name}</strong> ({s.email})</span>
                        <span className="font-mono uppercase text-blue-700">{s.role}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Delivery Zones */}
              <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3">
                <h3 className="font-display font-bold text-base text-slate-900">Delivery Zones &amp; Charges</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {zones.map((z) => (
                    <div key={z.id} className="p-3.5 border border-zinc-200 rounded-xl space-y-2">
                      <div className="font-bold text-slate-900">{z.zone_name}</div>
                      <div className="text-[11px] text-slate-500">{z.cities.join(', ')}</div>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          defaultValue={z.standard_fee_pkr}
                          onBlur={async (e) => {
                            await apiFetch(`/api/admin/delivery-zones/${z.id}`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                              body: JSON.stringify({ standard_fee_pkr: Number(e.target.value) }),
                            });
                            loadAllAdminData();
                          }}
                          className="w-24 px-2 py-1 border border-zinc-200 rounded font-mono"
                        />
                        <span className="self-center text-slate-500">PKR Standard ({z.standard_days})</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Audit Logs & Notification Log */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-zinc-200 rounded-xl p-5">
                  <h3 className="font-display font-bold text-sm mb-3 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-blue-600" />
                    <span>Admin Audit Log (Who · What · When)</span>
                  </h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto text-[11px]">
                    {auditLogs.map((a) => (
                      <div key={a.id} className="pb-1.5 border-b border-zinc-100">
                        <div className="font-semibold text-slate-900">
                          {a.actor_name} ({a.actor_role}) — {a.action}
                        </div>
                        <div className="text-slate-500">{a.details} · {formatDateTime(a.created_at)}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-zinc-200 rounded-xl p-5">
                  <h3 className="font-display font-bold text-sm mb-3 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Customer Notification Log (Email / SMS)</span>
                  </h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto text-[11px]">
                    {notifications.map((n) => (
                      <div key={n.id} className="pb-1.5 border-b border-zinc-100">
                        <div className="font-mono font-semibold text-slate-900">
                          [{n.channel.toUpperCase()}] {n.recipient} {n.order_number ? `· ${n.order_number}` : ''}
                        </div>
                        <div className="text-slate-600">{n.message}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
