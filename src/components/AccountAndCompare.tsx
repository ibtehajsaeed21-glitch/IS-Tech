import React, { useEffect, useState } from 'react';
import {
  Download,
  Heart,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  Plus,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  Address,
  DeliveryZone,
  Order,
  Product,
  StoreSettings,
  UserProfile,
} from '../types';
import {
  downloadJson,
  formatPkr,
  formatShortDate,
  getStatusLabel,
  PAKISTAN_PROVINCES,
} from '../utils/format';
import { apiFetch } from '../utils/staticFallback';
import { ProductArtwork } from './ProductArtwork';
import type { AppRoute } from './Header';

interface AccountPageProps {
  user: UserProfile | null;
  authToken: string | null;
  addresses: Address[];
  wishlistIds: string[];
  products: Product[];
  deliveryZones: DeliveryZone[];
  onAuthSuccess: (token: string, user: UserProfile) => void;
  onLogout: () => void;
  onRefreshAccount: () => void;
  onTrackOrder: (orderNumber: string, phone: string) => void;
  onOpenProduct: (slug: string) => void;
  onToggleWishlist: (productId: string) => void;
}

export const AccountPage: React.FC<AccountPageProps> = ({
  user,
  authToken,
  addresses,
  wishlistIds,
  products,
  deliveryZones,
  onAuthSuccess,
  onLogout,
  onRefreshAccount,
  onTrackOrder,
  onOpenProduct,
  onToggleWishlist,
}) => {
  const [authTab, setAuthTab] = useState<'password' | 'otp' | 'register'>('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [otpPhone, setOtpPhone] = useState('');
  const [otpChallengeId, setOtpChallengeId] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpPreview, setOtpPreview] = useState('');
  const [authErr, setAuthErr] = useState('');

  const [section, setSection] = useState<'orders' | 'addresses' | 'wishlist' | 'profile'>('orders');
  const [myOrders, setMyOrders] = useState<Order[]>([]);

  // New Address state
  const allCities = deliveryZones.flatMap((z) => z.cities);
  const [showAddAddr, setShowAddAddr] = useState(false);
  const [addrLabel, setAddrLabel] = useState<'Home' | 'Office'>('Home');
  const [addrName, setAddrName] = useState(user?.name || '');
  const [addrPhone, setAddrPhone] = useState(user?.phone || '');
  const [addrProvince, setAddrProvince] = useState('Punjab');
  const [addrCity, setAddrCity] = useState(allCities[0] || 'Lahore');
  const [addrArea, setAddrArea] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrHouse, setAddrHouse] = useState('');

  const [profName, setProfName] = useState(user?.name || '');
  const [profEmail, setProfEmail] = useState(user?.email || '');
  const [profPass, setProfPass] = useState('');
  const [profMsg, setProfMsg] = useState('');

  useEffect(() => {
    if (!authToken || !user) return;
    setProfName(user.name);
    setProfEmail(user.email);
    apiFetch('/api/orders/my', { headers: { Authorization: `Bearer ${authToken}` } })
      .then((r) => r.json())
      .then((d) => setMyOrders(d.orders || []))
      .catch(() => {});
  }, [authToken, user]);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr('');
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthErr(data.error || 'Login failed');
      return;
    }
    onAuthSuccess(data.token, data.user);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr('');
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: regName, email: regEmail, phone: regPhone, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthErr(data.error || 'Registration failed');
      return;
    }
    onAuthSuccess(data.token, data.user);
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr('');
    const res = await apiFetch('/api/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: otpPhone, purpose: 'login' }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthErr(data.error || 'OTP failed');
      return;
    }
    setOtpChallengeId(data.challengeId);
    setOtpPreview(data.devPreviewCode);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr('');
    const res = await apiFetch('/api/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeId: otpChallengeId, code: otpCode }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthErr(data.error || 'Verification failed');
      return;
    }
    onAuthSuccess(data.token, data.user);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    const res = await apiFetch('/api/addresses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        label: addrLabel,
        full_name: addrName,
        phone: addrPhone,
        province: addrProvince,
        city: addrCity,
        area: addrArea,
        street: addrStreet,
        house_no: addrHouse,
        is_default: addresses.length === 0,
      }),
    });
    if (res.ok) {
      setShowAddAddr(false);
      onRefreshAccount();
    }
  };

  const handleExportData = async () => {
    if (!authToken) return;
    const res = await apiFetch('/api/account/export', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      const data = await res.json();
      downloadJson(`istech-account-${user?.id}.json`, data);
    }
  };

  const handleDeleteAccount = async () => {
    if (!authToken) return;
    const res = await apiFetch('/api/account', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) onLogout();
  };

  if (!user) {
    return (
      <main className="max-w-md mx-auto px-4 py-10 pb-24">
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">IS Tech Account</h1>
            <p className="text-xs text-slate-500 mt-1">
              Sign in with mobile OTP or password to view orders, saved addresses, and wishlist alerts.
            </p>
          </div>

          <div className="grid grid-cols-3 p-1 bg-zinc-100 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => { setAuthTab('password'); setAuthErr(''); }}
              className={`py-2 rounded-md ${authTab === 'password' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setAuthTab('otp'); setAuthErr(''); }}
              className={`py-2 rounded-md ${authTab === 'otp' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              Mobile OTP
            </button>
            <button
              type="button"
              onClick={() => { setAuthTab('register'); setAuthErr(''); }}
              className={`py-2 rounded-md ${authTab === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              Register
            </button>
          </div>

          {authTab === 'password' && (
            <form onSubmit={handlePasswordLogin} className="space-y-3">
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Email or Mobile (03XX)"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg"
              />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg"
              />
              <button type="submit" className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold">
                Sign In
              </button>
            </form>
          )}

          {authTab === 'otp' && (
            <div className="space-y-3">
              <form onSubmit={handleRequestOtp} className="space-y-3">
                <input
                  type="tel"
                  required
                  value={otpPhone}
                  onChange={(e) => setOtpPhone(e.target.value)}
                  placeholder="Pakistani Mobile (03001234567)"
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg font-mono"
                />
                <button type="submit" className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold">
                  {otpChallengeId ? 'Resend OTP' : 'Send SMS / WhatsApp OTP'}
                </button>
              </form>

              {otpChallengeId && (
                <form onSubmit={handleVerifyOtp} className="space-y-2.5 pt-2 border-t border-zinc-100">
                  {otpPreview && (
                    <div className="text-xs font-mono bg-blue-50 text-blue-800 border border-blue-200 px-3 py-1.5 rounded">
                      Sandbox OTP Preview: <strong>{otpPreview}</strong>
                    </div>
                  )}
                  <input
                    type="text"
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="Enter 6-digit OTP"
                    className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg font-mono"
                  />
                  <button type="submit" className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold">
                    Verify &amp; Sign In
                  </button>
                </form>
              )}
            </div>
          )}

          {authTab === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3">
              <input
                type="text"
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Full Name"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg"
              />
              <input
                type="tel"
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value)}
                placeholder="Mobile Number (03XX-XXXXXXX)"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg font-mono"
              />
              <input
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="Email Address"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg"
              />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (6+ chars)"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg"
              />
              <button type="submit" className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold">
                Create Account
              </button>
            </form>
          )}

          {authErr && <p className="text-xs text-red-600 font-medium">{authErr}</p>}
        </div>
      </main>
    );
  }

  const wishlistProducts = products.filter((p) => wishlistIds.includes(p.id));

  return (
    <main className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-zinc-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">{user.name}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {user.phone || user.email} · Customer Account
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="px-4 py-2 rounded-lg border border-zinc-200 text-xs font-semibold text-slate-700 hover:bg-zinc-50 inline-flex items-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-6">
        <aside className="md:col-span-3 space-y-1">
          {(
            [
              { id: 'orders', label: 'My Orders', icon: Package },
              { id: 'addresses', label: 'Saved Addresses', icon: MapPin },
              { id: 'wishlist', label: `Wishlist (${wishlistProducts.length})`, icon: Heart },
              { id: 'profile', label: 'Profile & Privacy', icon: User },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2.5 text-left ${
                  section === item.id ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-zinc-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        <div className="md:col-span-9">
          {section === 'orders' && (
            <div className="space-y-3">
              {myOrders.length === 0 ? (
                <div className="bg-white border border-zinc-200 rounded-xl p-8 text-center text-sm text-slate-500">
                  No orders linked to your account yet.
                </div>
              ) : (
                myOrders.map((o) => (
                  <div
                    key={o.id}
                    className="bg-white border border-zinc-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <div className="font-mono font-bold text-sm text-slate-900">{o.order_number}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {formatShortDate(o.created_at)} · {o.items.length} item(s) · {getStatusLabel(o.status)}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono tabular-nums font-bold text-sm">{formatPkr(o.total_pkr)}</span>
                      <button
                        type="button"
                        onClick={() => onTrackOrder(o.order_number, o.customer_phone)}
                        className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                      >
                        View / Track
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {section === 'addresses' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="font-display font-bold text-base text-slate-900">Saved Addresses</h2>
                <button
                  type="button"
                  onClick={() => setShowAddAddr((s) => !s)}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Address</span>
                </button>
              </div>

              {showAddAddr && (
                <form onSubmit={handleSaveAddress} className="bg-white border border-zinc-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <select value={addrLabel} onChange={(e) => setAddrLabel(e.target.value as 'Home' | 'Office')} className="px-3 py-2 border border-zinc-200 rounded-lg bg-white">
                    <option value="Home">Home</option>
                    <option value="Office">Office</option>
                  </select>
                  <input required value={addrName} onChange={(e) => setAddrName(e.target.value)} placeholder="Recipient Name" className="px-3 py-2 border border-zinc-200 rounded-lg" />
                  <input required value={addrPhone} onChange={(e) => setAddrPhone(e.target.value)} placeholder="Mobile (03XX)" className="px-3 py-2 border border-zinc-200 rounded-lg font-mono" />
                  <select value={addrProvince} onChange={(e) => setAddrProvince(e.target.value)} className="px-3 py-2 border border-zinc-200 rounded-lg bg-white">
                    {PAKISTAN_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                  <select value={addrCity} onChange={(e) => setAddrCity(e.target.value)} className="px-3 py-2 border border-zinc-200 rounded-lg bg-white">
                    {allCities.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <input required value={addrArea} onChange={(e) => setAddrArea(e.target.value)} placeholder="Area / Sector" className="px-3 py-2 border border-zinc-200 rounded-lg" />
                  <input required value={addrStreet} onChange={(e) => setAddrStreet(e.target.value)} placeholder="Street" className="px-3 py-2 border border-zinc-200 rounded-lg" />
                  <input required value={addrHouse} onChange={(e) => setAddrHouse(e.target.value)} placeholder="House / Flat #" className="px-3 py-2 border border-zinc-200 rounded-lg" />
                  <button type="submit" className="sm:col-span-2 py-2.5 rounded-lg bg-slate-900 text-white font-semibold">Save Address</button>
                </form>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {addresses.map((a) => (
                  <div key={a.id} className="bg-white border border-zinc-200 rounded-xl p-4 text-xs flex justify-between items-start">
                    <div>
                      <div className="font-bold text-slate-900">{a.label} {a.is_default ? '· Default' : ''}</div>
                      <div className="mt-1 text-slate-700">{a.full_name} · {a.phone}</div>
                      <div className="text-slate-500 mt-0.5">{a.house_no}, {a.street}, {a.area}, {a.city}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/addresses/${a.id}`, {
                          method: 'DELETE',
                          headers: { Authorization: `Bearer ${authToken}` },
                        });
                        onRefreshAccount();
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'wishlist' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {wishlistProducts.length === 0 ? (
                <div className="sm:col-span-2 bg-white border border-zinc-200 rounded-xl p-8 text-center text-sm text-slate-500">
                  No saved items in your wishlist yet.
                </div>
              ) : (
                wishlistProducts.map((p) => (
                  <div key={p.id} className="bg-white border border-zinc-200 rounded-xl p-4 flex gap-3 items-center">
                    <div className="w-16 h-16 rounded-lg overflow-hidden shrink-0">
                      <ProductArtwork artworkKey={p.artwork_key} imageUrl={p.images[0]} alt={p.name} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <button type="button" onClick={() => onOpenProduct(p.slug)} className="text-xs font-semibold text-slate-900 hover:text-blue-700 truncate block text-left">
                        {p.name}
                      </button>
                      <div className="text-xs font-mono font-bold mt-0.5">{formatPkr(p.price_pkr)}</div>
                      <div className="text-[11px] text-emerald-700 mt-0.5">Back-in-stock &amp; price-drop alerts active</div>
                    </div>
                    <button type="button" onClick={() => onToggleWishlist(p.id)} className="p-2 text-red-500">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {section === 'profile' && (
            <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
              <h2 className="font-display font-bold text-base text-slate-900">Profile &amp; Privacy</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch('/api/auth/profile', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                    body: JSON.stringify({ name: profName, email: profEmail, new_password: profPass || undefined }),
                  });
                  if (res.ok) {
                    setProfMsg('Profile updated.');
                    setProfPass('');
                    onRefreshAccount();
                  }
                }}
                className="space-y-3 max-w-md text-sm"
              >
                <input value={profName} onChange={(e) => setProfName(e.target.value)} placeholder="Full Name" className="w-full px-3 py-2 border border-zinc-200 rounded-lg" />
                <input type="email" value={profEmail} onChange={(e) => setProfEmail(e.target.value)} placeholder="Email" className="w-full px-3 py-2 border border-zinc-200 rounded-lg" />
                <input type="password" value={profPass} onChange={(e) => setProfPass(e.target.value)} placeholder="New password (leave blank to keep)" className="w-full px-3 py-2 border border-zinc-200 rounded-lg" />
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">Save Changes</button>
                {profMsg && <p className="text-xs text-emerald-700">{profMsg}</p>}
              </form>

              <div className="pt-4 border-t border-zinc-200 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleExportData}
                  className="px-4 py-2 rounded-lg border border-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export My Data (JSON)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  className="px-4 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold"
                >
                  Delete Account
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
};

export const CompareModal: React.FC<{
  products: Product[];
  onClose: () => void;
  onRemove: (id: string) => void;
  onAddToCart: (product: Product) => void;
}> = ({ products, onClose, onRemove, onAddToCart }) => {
  if (products.length === 0) return null;
  const allSpecKeys = Array.from(new Set(products.flatMap((p) => p.specs.map((s) => s.key))));

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl max-w-4xl w-full border border-zinc-200 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
          <h2 className="font-display font-bold text-base text-slate-900">
            Side-by-Side Comparison ({products.length}/3)
          </h2>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-500 hover:text-slate-900">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-auto p-6">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr>
                <th className="text-left p-2 w-36 text-slate-500 font-semibold">Feature</th>
                {products.map((p) => (
                  <th key={p.id} className="p-2 text-left align-top min-w-[190px]">
                    <div className="flex justify-between items-start gap-2">
                      <span className="font-display font-bold text-sm text-slate-900">{p.name}</span>
                      <button type="button" onClick={() => onRemove(p.id)} className="text-slate-400 hover:text-red-600">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="font-mono font-bold text-blue-700 mt-1">{formatPkr(p.price_pkr)}</div>
                    <button
                      type="button"
                      onClick={() => onAddToCart(p)}
                      className="mt-2 px-3 py-1.5 rounded bg-slate-900 text-white text-[11px] font-semibold"
                    >
                      Add to Cart
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              <tr>
                <td className="p-2 font-medium text-slate-500">Brand</td>
                {products.map((p) => <td key={p.id} className="p-2 font-semibold">{p.brand}</td>)}
              </tr>
              <tr>
                <td className="p-2 font-medium text-slate-500">Warranty</td>
                {products.map((p) => <td key={p.id} className="p-2">{p.warranty_text}</td>)}
              </tr>
              <tr>
                <td className="p-2 font-medium text-slate-500">Weight</td>
                {products.map((p) => <td key={p.id} className="p-2 font-mono">{p.weight_grams} g</td>)}
              </tr>
              {allSpecKeys.map((key) => (
                <tr key={key}>
                  <td className="p-2 font-medium text-slate-500">{key}</td>
                  {products.map((p) => (
                    <td key={p.id} className="p-2 font-mono">
                      {p.specs.find((s) => s.key === key)?.value || '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const PolicyPage: React.FC<{
  slug: string;
  settings: StoreSettings;
  onBack: () => void;
}> = ({ slug, settings, onBack }) => {
  const [contactSent, setContactSent] = useState(false);

  const titles: Record<string, string> = {
    about: 'About IS Tech',
    shipping: 'Shipping & Delivery Policy',
    returns: 'Return & Refund Policy',
    warranty: 'Warranty Policy',
    privacy: 'Privacy Policy',
    terms: 'Terms of Service',
    faq: 'Frequently Asked Questions',
    contact: 'Contact & Pre-Sales Support',
  };

  const faqs = [
    { q: 'Are all products at IS Tech genuine?', a: 'Yes. Every item is sourced through authorized distributors with verifiable brand serial numbers and local warranty coverage.' },
    { q: 'Which cities do you deliver to?', a: 'We ship nationwide via TCS, Leopards, PostEx, and Trax, including Karachi, Lahore, Islamabad, Rawalpindi, Faisalabad, Multan, Peshawar, Quetta, and Northern Areas.' },
    { q: 'How does Cash on Delivery verification work?', a: 'First-time COD customers verify their mobile number once via SMS/WhatsApp OTP at checkout to ensure fast dispatch without confirmation delays.' },
    { q: 'Can I pay with a Pakistani debit card?', a: 'Yes! Our PayFast Pakistan gateway accepts Visa, Mastercard, PayPak, and UnionPay debit and credit cards with 3-D Secure OTP.' },
  ];

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 pb-24">
      <button type="button" onClick={onBack} className="text-xs font-semibold text-blue-600 mb-4">
        ← Back to Store
      </button>
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-5">
        <h1 className="font-display text-2xl font-bold text-slate-900">{titles[slug] || 'Store Information'}</h1>
        {slug === 'faq' ? (
          <div className="divide-y divide-zinc-100">
            {faqs.map((f) => (
              <div key={f.q} className="py-4">
                <h2 className="font-semibold text-sm text-slate-900">{f.q}</h2>
                <p className="mt-1 text-sm text-slate-600 leading-relaxed">{f.a}</p>
              </div>
            ))}
          </div>
        ) : slug === 'contact' ? (
          <div className="space-y-5 text-sm text-slate-600">
            <p>
              Reach our Lahore support team Monday to Saturday (10:00 AM – 8:00 PM PKT) on{' '}
              <strong className="text-slate-900">{settings.support_phone}</strong> or{' '}
              <strong className="text-slate-900">{settings.support_email}</strong>.
            </p>
            {contactSent ? (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                Message received! A product specialist will reply to you shortly.
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setContactSent(true);
                }}
                className="space-y-3"
              >
                <input required placeholder="Your Name" className="w-full px-3.5 py-2 border border-zinc-200 rounded-lg" />
                <input required placeholder="Mobile (03XX) or Email" className="w-full px-3.5 py-2 border border-zinc-200 rounded-lg" />
                <textarea required rows={3} placeholder="Ask about phone compatibility, bulk pricing, or order status..." className="w-full px-3.5 py-2 border border-zinc-200 rounded-lg" />
                <button type="submit" className="px-5 py-2.5 rounded-lg bg-blue-600 text-white text-xs font-semibold">
                  Send Inquiry
                </button>
              </form>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
            {settings.policies[slug] || settings.policies.about}
          </p>
        )}
      </div>
    </main>
  );
};

export const Footer: React.FC<{
  settings: StoreSettings;
  onNavigate: (route: AppRoute, params?: Record<string, string>) => void;
}> = ({ settings, onNavigate }) => {
  return (
    <footer className="bg-[#0F172A] text-slate-300 border-t border-slate-800 no-print">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
        <div className="space-y-3">
          <div className="font-display text-lg font-bold text-white">{settings.store_name}</div>
          <p className="text-slate-400 leading-relaxed">
            Genuine computer peripherals, fast-charging power, and creator accessories delivered across Pakistan in PKR.
          </p>
          <div className="text-slate-400 font-mono">
            {settings.support_phone} · {settings.support_email}
          </div>
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-white">Shop</div>
          <div className="flex flex-col gap-1.5 items-start">
            <button type="button" onClick={() => onNavigate('catalog', { category: 'all' })} className="hover:text-white">All Products</button>
            <button type="button" onClick={() => onNavigate('catalog', { on_sale: 'true' })} className="hover:text-white">Deals of the Week</button>
            <button type="button" onClick={() => onNavigate('track')} className="hover:text-white">Track Order</button>
            <button type="button" onClick={() => onNavigate('account')} className="hover:text-white">My Account</button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-white">Policies &amp; Support</div>
          <div className="flex flex-col gap-1.5 items-start">
            <button type="button" onClick={() => onNavigate('policy', { slug: 'about' })} className="hover:text-white">About IS Tech</button>
            <button type="button" onClick={() => onNavigate('policy', { slug: 'shipping' })} className="hover:text-white">Shipping &amp; Delivery</button>
            <button type="button" onClick={() => onNavigate('policy', { slug: 'returns' })} className="hover:text-white">Return &amp; Refund Policy</button>
            <button type="button" onClick={() => onNavigate('policy', { slug: 'warranty' })} className="hover:text-white">Warranty Policy</button>
            <button type="button" onClick={() => onNavigate('policy', { slug: 'faq' })} className="hover:text-white">FAQ</button>
            <button type="button" onClick={() => onNavigate('policy', { slug: 'contact' })} className="hover:text-white">Contact Support</button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-white">Legal &amp; Team</div>
          <div className="flex flex-col gap-1.5 items-start">
            <button type="button" onClick={() => onNavigate('policy', { slug: 'privacy' })} className="hover:text-white">Privacy Policy</button>
            <button type="button" onClick={() => onNavigate('policy', { slug: 'terms' })} className="hover:text-white">Terms of Service</button>
            <button
              type="button"
              onClick={() => onNavigate('policy', { slug: 'contact' })}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600/30"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Pre-Sales WhatsApp Help</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="mt-1 text-slate-400 hover:text-white underline underline-offset-4"
            >
              Admin Dashboard
            </button>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-800 py-4 px-4 sm:px-6 text-[11px] text-slate-500 max-w-[1280px] mx-auto flex flex-wrap justify-between gap-2">
        <span>© {new Date().getFullYear()} IS Tech Pakistan. All prices in PKR.</span>
        <span>Accepted: Cash on Delivery · Visa · Mastercard · PayPak</span>
      </div>
    </footer>
  );
};
