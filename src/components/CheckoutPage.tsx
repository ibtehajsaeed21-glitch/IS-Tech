import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  CreditCard,
  Lock,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import type {
  Address,
  CartItem,
  DeliveryZone,
  Order,
  StoreSettings,
  UserProfile,
} from '../types';
import {
  formatPkr,
  isValidPkPhone,
  normalizePkPhoneClient,
  PAKISTAN_PROVINCES,
} from '../utils/format';
import { apiFetch } from '../utils/staticFallback';

interface CheckoutPageProps {
  items: CartItem[];
  settings: StoreSettings;
  deliveryZones: DeliveryZone[];
  user: UserProfile | null;
  savedAddresses: Address[];
  authToken: string | null;
  couponCode: string;
  discountPkr: number;
  onOrderCreated: (order: Order, estimatedDays: string) => void;
  onBackToCart: () => void;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  items,
  settings,
  deliveryZones,
  user,
  savedAddresses,
  authToken,
  couponCode,
  discountPkr,
  onOrderCreated,
  onBackToCart,
}) => {
  const allCities = useMemo(() => deliveryZones.flatMap((z) => z.cities), [deliveryZones]);
  const defaultAddr = savedAddresses.find((a) => a.is_default) || savedAddresses[0];

  const [fullName, setFullName] = useState(defaultAddr?.full_name || user?.name || '');
  const [phone, setPhone] = useState(defaultAddr?.phone || user?.phone || '');
  const [email, setEmail] = useState(user?.email || '');
  const [province, setProvince] = useState(defaultAddr?.province || 'Punjab');
  const [city, setCity] = useState(defaultAddr?.city || allCities[0] || 'Lahore');
  const [area, setArea] = useState(defaultAddr?.area || '');
  const [street, setStreet] = useState(defaultAddr?.street || '');
  const [houseNo, setHouseNo] = useState(defaultAddr?.house_no || '');
  const [landmark, setLandmark] = useState(defaultAddr?.landmark || '');
  const [postalCode, setPostalCode] = useState(defaultAddr?.postal_code || '');
  const [orderNotes, setOrderNotes] = useState('');

  const [deliveryMethod, setDeliveryMethod] = useState<'standard' | 'express'>('standard');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'card'>('cod');
  const [acceptTerms, setAcceptTerms] = useState(false);

  // Delivery estimate
  const [deliveryEstimate, setDeliveryEstimate] = useState<{
    serviceable: boolean;
    zone?: DeliveryZone;
    standardFeePkr: number;
    expressFeePkr: number;
  } | null>(null);

  // First-time COD OTP verification
  const [codChallengeId, setCodChallengeId] = useState('');
  const [codOtpInput, setCodOtpInput] = useState('');
  const [codDevPreview, setCodDevPreview] = useState('');
  const [codVerificationToken, setCodVerificationToken] = useState('');

  // Hosted Card Gateway modal state
  const [pendingCardOrder, setPendingCardOrder] = useState<Order | null>(null);
  const [pendingEstDays, setPendingEstDays] = useState('');
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvv, setCardCvv] = useState('842');
  const [otp3ds, setOtp3ds] = useState('123456');
  const [gatewayStatusMsg, setGatewayStatusMsg] = useState('');
  const [gatewayProcessing, setGatewayProcessing] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [idempotencyKey] = useState(() => `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const subtotal = items.reduce((s, it) => s + it.unit_price_pkr * it.quantity, 0);
  const afterDiscount = Math.max(0, subtotal - discountPkr);

  useEffect(() => {
    if (!city) return;
    apiFetch('/api/delivery/estimate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ city, subtotal_after_discount: afterDiscount, items }),
    })
      .then((r) => r.json())
      .then((d) => {
        setDeliveryEstimate(d);
        if (!d.zone?.express_enabled) setDeliveryMethod('standard');
      })
      .catch(() => {});
  }, [city, afterDiscount, items]);

  const deliveryFee =
    deliveryMethod === 'express'
      ? deliveryEstimate?.expressFeePkr || 0
      : deliveryEstimate?.standardFeePkr || 0;
  const codFee = paymentMethod === 'cod' ? settings.cod_fee_pkr : 0;
  const grandTotal = afterDiscount + deliveryFee + codFee;
  const codOverLimit = afterDiscount + deliveryFee > settings.cod_max_order_pkr;

  useEffect(() => {
    if (codOverLimit && paymentMethod === 'cod') {
      setPaymentMethod('card');
    }
  }, [codOverLimit, paymentMethod]);

  const handleSelectSavedAddress = (addr: Address) => {
    setFullName(addr.full_name);
    setPhone(addr.phone);
    setProvince(addr.province);
    setCity(addr.city);
    setArea(addr.area);
    setStreet(addr.street);
    setHouseNo(addr.house_no);
    setLandmark(addr.landmark);
    setPostalCode(addr.postal_code);
  };

  const requestCodOtp = async () => {
    setErrorMsg('');
    if (!isValidPkPhone(phone)) {
      setErrorMsg('Enter a valid Pakistani mobile number (03XX-XXXXXXX or +923XX) first.');
      return;
    }
    const res = await apiFetch('/api/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, purpose: 'cod_confirm' }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || 'Could not send OTP.');
      return;
    }
    setCodChallengeId(data.challengeId);
    setCodDevPreview(data.devPreviewCode);
  };

  const verifyCodOtp = async () => {
    setErrorMsg('');
    const res = await apiFetch('/api/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeId: codChallengeId, code: codOtpInput }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || 'Incorrect OTP.');
      return;
    }
    setCodVerificationToken(data.verificationToken);
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!fullName.trim() || !isValidPkPhone(phone)) {
      setErrorMsg('Enter your full name and a valid Pakistani mobile number (03XX-XXXXXXX).');
      return;
    }
    if (!area.trim() || !street.trim() || !houseNo.trim()) {
      setErrorMsg('Complete your delivery address (Area, Street, and House/Flat No.).');
      return;
    }
    if (!acceptTerms) {
      setErrorMsg('Please accept the Terms of Service and Return Policy.');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await apiFetch('/api/orders', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          customer_name: fullName.trim(),
          customer_phone: normalizePkPhoneClient(phone),
          customer_email: email.trim(),
          address: { province, city, area, street, house_no: houseNo, landmark, postal_code: postalCode },
          order_notes: orderNotes,
          delivery_method: deliveryMethod,
          payment_method: paymentMethod,
          coupon_code: couponCode,
          cod_verification_token: codVerificationToken,
          items,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (String(data.error || '').includes('OTP verification') && !codChallengeId) {
          await requestCodOtp();
        }
        setErrorMsg(data.error || 'Could not place order.');
        setSubmitting(false);
        return;
      }

      if (paymentMethod === 'card') {
        setPendingCardOrder(data.order);
        setPendingEstDays(data.estimated_days || '2–3 business days');
        setSubmitting(false);
      } else {
        onOrderCreated(data.order, data.estimated_days || '2–4 business days');
      }
    } catch {
      setErrorMsg('Network error placing order. Please retry.');
      setSubmitting(false);
    }
  };

  const handleGatewayOutcome = async (outcome: 'success' | 'failed' | 'pending' | 'cancelled') => {
    if (!pendingCardOrder) return;
    setGatewayProcessing(true);
    setGatewayStatusMsg('');
    try {
      const res = await apiFetch('/api/payments/gateway-process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: pendingCardOrder.id,
          outcome,
          card_last4: cardNumber.replace(/\s+/g, '').slice(-4),
          otp_3ds: otp3ds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setGatewayStatusMsg(data.error || 'Payment verification error.');
        setGatewayProcessing(false);
        return;
      }

      if (outcome === 'success') {
        onOrderCreated(data.order, pendingEstDays);
      } else if (outcome === 'failed') {
        setGatewayStatusMsg('Card transaction declined by issuing bank. You can retry with another card or switch to COD.');
        setGatewayProcessing(false);
      } else if (outcome === 'pending') {
        setGatewayStatusMsg('Payment is pending 3DS bank confirmation. We will notify you once cleared.');
        setGatewayProcessing(false);
      } else {
        setGatewayStatusMsg('Card checkout cancelled. Click Pay Now to retry without recreating your order.');
        setGatewayProcessing(false);
      }
    } catch {
      setGatewayStatusMsg('Gateway connection timeout. Retry safely.');
      setGatewayProcessing(false);
    }
  };

  if (items.length === 0 && !pendingCardOrder) {
    return (
      <main className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-slate-900">Your cart is empty</h1>
        <button
          type="button"
          onClick={onBackToCart}
          className="mt-4 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold"
        >
          Return to Store
        </button>
      </main>
    );
  }

  return (
    <main className="max-w-[1160px] mx-auto px-4 sm:px-6 py-8 pb-24">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Secure Checkout</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Guest checkout supported · Nationwide courier delivery across Pakistan
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToCart}
          className="text-xs font-semibold text-blue-600 hover:text-blue-700"
        >
          Edit Cart
        </button>
      </div>

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: 4 Streamlined Steps */}
        <div className="lg:col-span-7 space-y-6">
          {/* Step 1: Contact & Address */}
          <section className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              1. Contact & Shipping Address
            </h2>

            {savedAddresses.length > 0 && (
              <div className="flex flex-wrap gap-2 pb-2">
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => handleSelectSavedAddress(addr)}
                    className="px-3 py-1.5 rounded-lg border border-zinc-200 hover:border-blue-600 text-xs font-medium bg-zinc-50 text-slate-800"
                  >
                    Use {addr.label}: {addr.area}, {addr.city}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ayesha Khan"
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mobile Number (PK) *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="03001234567 or +923001234567"
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email (Recommended for PDF invoice)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.pk"
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Province *</label>
                <select
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg bg-white"
                >
                  {PAKISTAN_PROVINCES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City *</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg bg-white"
                >
                  {allCities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Area / Neighborhood *
                </label>
                <input
                  type="text"
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="DHA Phase 5 / Gulshan-e-Iqbal"
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  House / Flat No. *
                </label>
                <input
                  type="text"
                  required
                  value={houseNo}
                  onChange={(e) => setHouseNo(e.target.value)}
                  placeholder="House 42-B"
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Street Address *
                </label>
                <input
                  type="text"
                  required
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder="Street 14, Sector K"
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Landmark (Optional)
                </label>
                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="Near Main Park"
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Postal Code (Optional)
                </label>
                <input
                  type="text"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  placeholder="54792"
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Order Notes (Optional)
                </label>
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Call before delivery / Deliver after 5 PM"
                  className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg"
                />
              </div>
            </div>
          </section>

          {/* Step 2: Delivery Method */}
          <section className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900">2. Delivery Method</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label
                className={`p-4 rounded-xl border cursor-pointer flex items-start justify-between gap-2 ${
                  deliveryMethod === 'standard'
                    ? 'border-blue-600 bg-blue-50/60'
                    : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="deliveryMethod"
                    checked={deliveryMethod === 'standard'}
                    onChange={() => setDeliveryMethod('standard')}
                    className="mt-1 accent-blue-600"
                  />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Standard Home Delivery</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {deliveryEstimate?.zone?.standard_days || '2–4 business days'} · TCS / Leopards
                    </div>
                  </div>
                </div>
                <span className="text-xs font-bold font-mono tabular-nums text-slate-900">
                  {deliveryEstimate?.standardFeePkr === 0
                    ? 'Free'
                    : formatPkr(deliveryEstimate?.standardFeePkr || 200)}
                </span>
              </label>

              {deliveryEstimate?.zone?.express_enabled && (
                <label
                  className={`p-4 rounded-xl border cursor-pointer flex items-start justify-between gap-2 ${
                    deliveryMethod === 'express'
                      ? 'border-blue-600 bg-blue-50/60'
                      : 'border-zinc-200 hover:border-zinc-300'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="deliveryMethod"
                      checked={deliveryMethod === 'express'}
                      onChange={() => setDeliveryMethod('express')}
                      className="mt-1 accent-blue-600"
                    />
                    <div>
                      <div className="text-sm font-semibold text-slate-900">Express Delivery</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {deliveryEstimate.zone.express_days}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-bold font-mono tabular-nums text-slate-900">
                    {formatPkr(deliveryEstimate.expressFeePkr)}
                  </span>
                </label>
              )}
            </div>
          </section>

          {/* Step 3: Payment Method */}
          <section className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">3. Payment Method</h2>
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                <Lock className="w-3.5 h-3.5" />
                Encrypted Checkout
              </span>
            </div>

            <div className="space-y-3">
              <label
                className={`p-4 rounded-xl border block cursor-pointer ${
                  codOverLimit ? 'opacity-50 cursor-not-allowed bg-zinc-50 border-zinc-200' :
                  paymentMethod === 'cod'
                    ? 'border-blue-600 bg-blue-50/60'
                    : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="paymentMethod"
                      disabled={codOverLimit}
                      checked={paymentMethod === 'cod'}
                      onChange={() => setPaymentMethod('cod')}
                      className="mt-1 accent-blue-600"
                    />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                        <Banknote className="w-4 h-4 text-slate-700" />
                        <span>Cash on Delivery (COD)</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Pay exact cash to the courier rider when your parcel arrives.
                        {settings.cod_fee_pkr > 0 && ` Includes Rs. ${settings.cod_fee_pkr} COD handling fee.`}
                        {codOverLimit && ` Unavailable above ${formatPkr(settings.cod_max_order_pkr)}.`}
                      </p>
                    </div>
                  </div>
                </div>

                {paymentMethod === 'cod' && settings.cod_require_otp_first_time && !codOverLimit && (
                  <div className="mt-3 pt-3 border-t border-blue-200/70 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700">
                        First-time COD Verification (SMS/WhatsApp OTP)
                      </span>
                      {codVerificationToken ? (
                        <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={requestCodOtp}
                          className="px-3 py-1 rounded bg-slate-900 text-white text-xs font-semibold"
                        >
                          {codChallengeId ? 'Resend OTP' : 'Send OTP'}
                        </button>
                      )}
                    </div>

                    {codChallengeId && !codVerificationToken && (
                      <div className="space-y-1.5">
                        {codDevPreview && (
                          <div className="text-[11px] font-mono bg-white border border-blue-200 rounded px-2.5 py-1 text-blue-800">
                            SMS/WhatsApp Preview OTP: <strong>{codDevPreview}</strong>
                          </div>
                        )}
                        <div className="flex gap-2">
                          <input
                            type="text"
                            maxLength={6}
                            value={codOtpInput}
                            onChange={(e) => setCodOtpInput(e.target.value)}
                            placeholder="Enter 6-digit OTP"
                            className="flex-1 px-3 py-1.5 text-xs border border-zinc-200 rounded bg-white font-mono"
                          />
                          <button
                            type="button"
                            onClick={verifyCodOtp}
                            className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold"
                          >
                            Verify
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </label>

              <label
                className={`p-4 rounded-xl border block cursor-pointer ${
                  paymentMethod === 'card'
                    ? 'border-blue-600 bg-blue-50/60'
                    : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === 'card'}
                      onChange={() => setPaymentMethod('card')}
                      className="mt-1 accent-blue-600"
                    />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-slate-700" />
                        <span>Debit / Credit Card (PayFast Hosted Gateway)</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Visa, Mastercard, PayPak & UnionPay via PCI-DSS tokenized checkout with 3-D Secure OTP. No raw card numbers touch IS Tech servers.
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-mono font-semibold text-slate-600">
                        <span className="px-2 py-0.5 border border-zinc-200 rounded bg-white">VISA</span>
                        <span className="px-2 py-0.5 border border-zinc-200 rounded bg-white">Mastercard</span>
                        <span className="px-2 py-0.5 border border-zinc-200 rounded bg-white">PayPak</span>
                        <span className="px-2 py-0.5 border border-zinc-200 rounded bg-white">3D Secure</span>
                      </div>
                    </div>
                  </div>
                </div>
              </label>
            </div>
          </section>

          {/* Step 4: Review & Place Order */}
          <section className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 rounded border-zinc-300 text-blue-600"
              />
              <span>
                I agree to IS Tech&apos;s Terms of Service and 7-day Return &amp; Warranty Policy. All prices are in PKR inclusive of taxes.
              </span>
            </label>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold transition-colors min-h-[48px]"
            >
              {submitting
                ? 'Processing Order...'
                : paymentMethod === 'card'
                  ? `Continue to Secure Card Payment (${formatPkr(grandTotal)})`
                  : `Place COD Order (${formatPkr(grandTotal)})`}
            </button>
          </section>
        </div>

        {/* Right: Persistent Order Summary */}
        <aside className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-6 sticky top-28 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            Order Summary ({items.reduce((s, i) => s + i.quantity, 0)} items)
          </h2>

          <div className="divide-y divide-zinc-100 max-h-72 overflow-y-auto pr-1">
            {items.map((it) => (
              <div key={`${it.product_id}-${it.variant_id || ''}`} className="py-2.5 flex justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">{it.name}</div>
                  <div className="text-slate-500">
                    {it.variant_label ? `${it.variant_label} · ` : ''}Qty {it.quantity}
                  </div>
                </div>
                <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                  {formatPkr(it.unit_price_pkr * it.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-zinc-200 space-y-2 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatPkr(subtotal)}</span>
            </div>
            {discountPkr > 0 && (
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Coupon ({couponCode})</span>
                <span className="font-mono tabular-nums">−{formatPkr(discountPkr)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-600">
              <span>Delivery ({city})</span>
              <span className="font-mono tabular-nums">
                {deliveryFee === 0 ? 'Free' : formatPkr(deliveryFee)}
              </span>
            </div>
            {codFee > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>COD Handling Fee</span>
                <span className="font-mono tabular-nums">{formatPkr(codFee)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-slate-950 pt-3 border-t border-zinc-200">
              <span>Total Payable (PKR)</span>
              <span className="font-mono tabular-nums">{formatPkr(grandTotal)}</span>
            </div>
          </div>

          <div className="p-3 bg-zinc-50 rounded-lg text-[11px] text-slate-600 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Genuine sealed stock · Invoice included inside parcel & downloadable online.</span>
          </div>
        </aside>
      </form>

      {/* Hosted PCI-DSS Card Gateway Modal (PRD §6.2) */}
      {pendingCardOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl max-w-md w-full border border-zinc-200 shadow-2xl overflow-hidden">
            <div className="bg-[#0F172A] text-white px-6 py-4 flex items-center justify-between">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-blue-400 font-semibold">
                  PayFast Pakistan Hosted Checkout
                </div>
                <div className="font-display font-bold text-base">
                  Order {pendingCardOrder.order_number}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-slate-400">Amount</div>
                <div className="font-mono tabular-nums font-bold text-base">
                  {formatPkr(pendingCardOrder.total_pkr)}
                </div>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                Tokenized card fields with 3-D Secure OTP. Payment status updates strictly via server-signed webhook confirmation.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Card Number</label>
                  <input
                    type="text"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Expiry</label>
                    <input
                      type="text"
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">CVV</label>
                    <input
                      type="password"
                      maxLength={4}
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    3-D Secure Bank OTP (Sandbox code: 123456)
                  </label>
                  <input
                    type="text"
                    value={otp3ds}
                    onChange={(e) => setOtp3ds(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              {gatewayStatusMsg && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  {gatewayStatusMsg}
                </div>
              )}

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  disabled={gatewayProcessing}
                  onClick={() => handleGatewayOutcome('success')}
                  className="w-full py-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {gatewayProcessing ? 'Verifying with Bank...' : `Authorize & Pay ${formatPkr(pendingCardOrder.total_pkr)}`}
                </button>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={gatewayProcessing}
                    onClick={() => handleGatewayOutcome('failed')}
                    className="py-2 rounded-lg border border-zinc-200 text-[11px] font-medium text-slate-600 hover:bg-zinc-50"
                  >
                    Simulate Fail
                  </button>
                  <button
                    type="button"
                    disabled={gatewayProcessing}
                    onClick={() => handleGatewayOutcome('pending')}
                    className="py-2 rounded-lg border border-zinc-200 text-[11px] font-medium text-slate-600 hover:bg-zinc-50"
                  >
                    Simulate Pending
                  </button>
                  <button
                    type="button"
                    disabled={gatewayProcessing}
                    onClick={() => handleGatewayOutcome('cancelled')}
                    className="py-2 rounded-lg border border-zinc-200 text-[11px] font-medium text-slate-600 hover:bg-zinc-50"
                  >
                    Cancel Payment
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <Truck className="w-3.5 h-3.5" />
                <span>Order reserved while completing card authentication</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
