import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Package,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import type { Order, ReturnRequest, UserProfile } from '../types';
import {
  COURIER_TRACKING_URLS,
  formatDateTime,
  formatPkr,
  getStatusBadgeClasses,
  getStatusLabel,
} from '../utils/format';
import { apiFetch } from '../utils/staticFallback';

export const InvoiceModal: React.FC<{ order: Order | null; onClose: () => void }> = ({
  order,
  onClose,
}) => {
  if (!order) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl max-w-2xl w-full border border-zinc-200 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between no-print">
          <span className="font-display font-bold text-sm text-slate-900">
            Tax Invoice — {order.order_number}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-zinc-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-8 space-y-6 text-sm text-slate-800">
          <div className="flex justify-between items-start border-b border-zinc-200 pb-5">
            <div>
              <div className="font-display text-2xl font-bold text-slate-950">IS Tech</div>
              <div className="text-xs text-slate-500 mt-1">
                Computer &amp; Mobile Accessories · Lahore, Pakistan
              </div>
              <div className="text-xs text-slate-500">support@istech.pk · +92 300 4189200</div>
            </div>
            <div className="text-right">
              <div className="text-xs uppercase tracking-wider text-slate-500 font-semibold">Invoice</div>
              <div className="font-mono font-bold text-base text-slate-950">{order.order_number}</div>
              <div className="text-xs text-slate-500 mt-0.5">{formatDateTime(order.created_at)}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 text-xs">
            <div>
              <div className="font-semibold text-slate-500 uppercase tracking-wider mb-1">Billed &amp; Shipped To</div>
              <div className="font-semibold text-slate-900">{order.customer_name}</div>
              <div>{order.customer_phone}</div>
              <div className="mt-1 text-slate-600">
                {order.address.house_no}, {order.address.street}, {order.address.area}
                <br />
                {order.address.city}, {order.address.province} {order.address.postal_code}
              </div>
            </div>
            <div className="text-right">
              <div className="font-semibold text-slate-500 uppercase tracking-wider mb-1">Payment &amp; Dispatch</div>
              <div>Method: <strong>{order.payment_method === 'cod' ? 'Cash on Delivery' : 'Debit / Credit Card'}</strong></div>
              <div>Payment Status: <strong className="uppercase">{order.payment_status}</strong></div>
              {order.courier_name && (
                <div>Courier: <strong>{order.courier_name}</strong> ({order.tracking_number})</div>
              )}
            </div>
          </div>

          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-y border-zinc-200 text-left text-slate-500">
                <th className="py-2 font-semibold">Item</th>
                <th className="py-2 font-semibold">SKU</th>
                <th className="py-2 font-semibold text-right">Qty</th>
                <th className="py-2 font-semibold text-right">Unit Price</th>
                <th className="py-2 font-semibold text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {order.items.map((it) => (
                <tr key={`${it.product_id}-${it.sku}`}>
                  <td className="py-2.5">
                    <div className="font-medium text-slate-900">{it.name}</div>
                    {it.variant_label && <div className="text-slate-500">{it.variant_label}</div>}
                  </td>
                  <td className="py-2.5 font-mono text-slate-500">{it.sku}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{it.quantity}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{formatPkr(it.unit_price_pkr)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums font-semibold">
                    {formatPkr(it.unit_price_pkr * it.quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t border-zinc-200 pt-4 flex justify-end">
            <div className="w-64 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal (tax inclusive)</span>
                <span className="font-mono tabular-nums">{formatPkr(order.subtotal_pkr)}</span>
              </div>
              {order.discount_pkr > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({order.coupon_code})</span>
                  <span className="font-mono tabular-nums">−{formatPkr(order.discount_pkr)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Delivery ({order.delivery_method})</span>
                <span className="font-mono tabular-nums">
                  {order.delivery_fee_pkr === 0 ? 'Free' : formatPkr(order.delivery_fee_pkr)}
                </span>
              </div>
              {order.cod_fee_pkr > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>COD Fee</span>
                  <span className="font-mono tabular-nums">{formatPkr(order.cod_fee_pkr)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-slate-950 pt-2 border-t border-zinc-200">
                <span>Total (PKR)</span>
                <span className="font-mono tabular-nums">{formatPkr(order.total_pkr)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface OrderConfirmationProps {
  order: Order;
  estimatedDays: string;
  user: UserProfile | null;
  onTrackOrder: (orderNumber: string, phone: string) => void;
  onCreateAccountForGuest: (name: string, phone: string, email: string) => void;
  onContinueShopping: () => void;
}

export const OrderConfirmationPage: React.FC<OrderConfirmationProps> = ({
  order,
  estimatedDays,
  user,
  onTrackOrder,
  onCreateAccountForGuest,
  onContinueShopping,
}) => {
  const [invoiceOpen, setInvoiceOpen] = useState(false);

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 pb-24 space-y-6">
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Order Confirmed
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
              Thank you, {order.customer_name}!
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Order <strong className="font-mono text-slate-900">{order.order_number}</strong> has been placed.
              Confirmation sent to {order.customer_phone}
              {order.customer_email ? ` and ${order.customer_email}` : ''}.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-zinc-50 rounded-xl border border-zinc-200 text-xs">
          <div>
            <div className="text-slate-500">Payment Method</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {order.payment_method === 'cod' ? 'Cash on Delivery' : 'Card'} ({order.payment_status})
            </div>
          </div>
          <div>
            <div className="text-slate-500">Estimated Delivery</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {estimatedDays || '2–4 business days'} to {order.address.city}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Total Amount</div>
            <div className="font-mono tabular-nums font-bold text-slate-950 text-sm mt-0.5">
              {formatPkr(order.total_pkr)}
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-600">
          <strong>Shipping Address:</strong> {order.address.house_no}, {order.address.street},{' '}
          {order.address.area}, {order.address.city}, {order.address.province}
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={() => onTrackOrder(order.order_number, order.customer_phone)}
            className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Truck className="w-4 h-4" />
            <span>Track Order</span>
          </button>

          <button
            type="button"
            onClick={() => setInvoiceOpen(true)}
            className="px-5 py-2.5 rounded-lg border border-zinc-200 hover:bg-zinc-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2"
          >
            <FileText className="w-4 h-4" />
            <span>Download / Print Invoice</span>
          </button>

          <button
            type="button"
            onClick={onContinueShopping}
            className="px-5 py-2.5 rounded-lg text-slate-600 hover:text-slate-900 text-sm font-medium"
          >
            Continue Shopping
          </button>
        </div>

        {!user && (
          <div className="pt-4 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              Want faster checkout &amp; order history next time? Create an account with {order.customer_phone}.
            </div>
            <button
              type="button"
              onClick={() =>
                onCreateAccountForGuest(order.customer_name, order.customer_phone, order.customer_email)
              }
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Create Account
            </button>
          </div>
        )}
      </div>

      {invoiceOpen && <InvoiceModal order={order} onClose={() => setInvoiceOpen(false)} />}
    </main>
  );
};

interface OrderTrackingPageProps {
  initialOrderNumber?: string;
  initialPhone?: string;
  authToken: string | null;
  onReorder: (order: Order) => void;
}

const TRACK_STEPS: { key: Order['status']; label: string }[] = [
  { key: 'placed', label: 'Order Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'packed', label: 'Processing / Packed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

export const OrderTrackingPage: React.FC<OrderTrackingPageProps> = ({
  initialOrderNumber = '',
  initialPhone = '',
  authToken,
  onReorder,
}) => {
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [phone, setPhone] = useState(initialPhone);
  const [order, setOrder] = useState<Order | null>(null);
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);

  // Return request form
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [retReason, setRetReason] = useState('');
  const [retOutcome, setRetOutcome] = useState<'replacement' | 'store_credit' | 'refund'>('replacement');
  const [retPhoto, setRetPhoto] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  const lookupOrder = async (num = orderNumber, ph = phone) => {
    setError('');
    setActionMsg('');
    setLoading(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await apiFetch('/api/orders/track', {
        method: 'POST',
        headers,
        body: JSON.stringify({ order_number: num.trim(), phone: ph.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not locate order.');
        setOrder(null);
      } else {
        setOrder(data.order);
        setReturns(data.returns || []);
      }
    } catch {
      setError('Network error while checking order status.');
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    if (initialOrderNumber && (initialPhone || authToken)) {
      lookupOrder(initialOrderNumber, initialPhone);
    }
  }, [initialOrderNumber]);

  const handleCancelOrder = async () => {
    if (!order) return;
    setActionMsg('');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await apiFetch(`/api/orders/${order.id}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ phone: phone || order.customer_phone }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Unable to cancel order.');
      return;
    }
    setOrder(data.order);
    setActionMsg('Order cancelled and stock restored.');
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await apiFetch(`/api/orders/${order.id}/returns`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        phone: phone || order.customer_phone,
        reason: retReason,
        outcome_requested: retOutcome,
        photo_data: retPhoto,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Unable to submit return request.');
      return;
    }
    setReturns((prev) => [data.return_request, ...prev]);
    setShowReturnForm(false);
    setRetReason('');
    setActionMsg('Return / replacement request submitted. Our support team will contact you shortly.');
  };

  const stepIndex = order ? TRACK_STEPS.findIndex((s) => s.key === order.status) : -1;
  const isEndAlt = order && ['cancelled', 'returned', 'failed_delivery'].includes(order.status);

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 pb-24 space-y-6">
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-slate-900">Track Your Order</h1>
        <p className="text-sm text-slate-500 mt-1">
          Enter your IS Tech order number and mobile number for live parcel &amp; courier tracking.
          <span className="ml-1 text-slate-400">
            (Try sample order <span className="font-mono text-slate-600">IST-2026-1042</span> with{' '}
            <span className="font-mono text-slate-600">03219841205</span>)
          </span>
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookupOrder();
          }}
          className="mt-5 grid grid-cols-1 sm:grid-cols-12 gap-3"
        >
          <input
            type="text"
            required
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
            placeholder="Order # (e.g. IST-2026-1042)"
            className="sm:col-span-5 px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg font-mono uppercase"
          />
          <input
            type="tel"
            required={!authToken}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Mobile # (e.g. 03219841205)"
            className="sm:col-span-4 px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg font-mono"
          />
          <button
            type="submit"
            disabled={loading}
            className="sm:col-span-3 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[42px]"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? 'Checking...' : 'Track'}</span>
          </button>
        </form>

        {error && <p className="mt-3 text-xs text-red-600 font-medium">{error}</p>}
        {actionMsg && <p className="mt-3 text-xs text-emerald-700 font-medium">{actionMsg}</p>}
      </div>

      {order && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-100">
            <div>
              <div className="font-mono text-lg font-bold text-slate-950">{order.order_number}</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Placed {formatDateTime(order.created_at)} · {order.payment_method.toUpperCase()} ({order.payment_status})
              </div>
            </div>

            <span
              className={`px-3 py-1 rounded-md border text-xs font-semibold ${getStatusBadgeClasses(order.status)}`}
            >
              {getStatusLabel(order.status)}
            </span>
          </div>

          {/* Visual Status Timeline */}
          {!isEndAlt ? (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              {TRACK_STEPS.map((st, idx) => {
                const done = idx <= stepIndex;
                return (
                  <div
                    key={st.key}
                    className={`p-3 rounded-xl border text-xs ${
                      done
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-semibold'
                        : 'border-zinc-200 bg-zinc-50 text-slate-400'
                    }`}
                  >
                    <div className="font-mono text-[10px] mb-1">0{idx + 1}</div>
                    <div>{st.label}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>
                Status: <strong>{getStatusLabel(order.status)}</strong>
                {order.failure_reason ? ` — ${order.failure_reason}` : ''}
              </span>
            </div>
          )}

          {/* Courier Details */}
          {order.courier_name && (
            <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                <Package className="w-4 h-4 text-blue-600" />
                <span>
                  Courier: <strong>{order.courier_name}</strong> · Tracking #:{' '}
                  <strong className="font-mono">{order.tracking_number || 'Pending'}</strong>
                </span>
              </div>
              {COURIER_TRACKING_URLS[order.courier_name] && (
                <a
                  href={COURIER_TRACKING_URLS[order.courier_name]}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:underline"
                >
                  <span>Courier Portal</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {/* Timeline Activity Log */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              Tracking History
            </h3>
            <div className="space-y-2.5 border-l border-zinc-200 pl-4 ml-1">
              {order.timeline.map((ev, idx) => (
                <div key={idx} className="text-xs">
                  <div className="font-semibold text-slate-900">{ev.label}</div>
                  <div className="text-slate-400 font-mono text-[11px]">{formatDateTime(ev.timestamp)}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Items */}
          <div className="border-t border-zinc-100 pt-4 space-y-2">
            {order.items.map((it) => (
              <div key={`${it.product_id}-${it.sku}`} className="flex justify-between text-xs">
                <span>
                  {it.name} {it.variant_label ? `(${it.variant_label})` : ''} × {it.quantity}
                </span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatPkr(it.unit_price_pkr * it.quantity)}
                </span>
              </div>
            ))}
            <div className="flex justify-between text-sm font-bold pt-2 border-t border-zinc-100">
              <span>Order Total</span>
              <span className="font-mono tabular-nums">{formatPkr(order.total_pkr)}</span>
            </div>
          </div>

          {/* Customer Self-Service Actions */}
          <div className="flex flex-wrap gap-3 pt-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={() => setInvoiceOpen(true)}
              className="px-4 py-2 rounded-lg border border-zinc-200 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 hover:bg-zinc-50"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Invoice PDF</span>
            </button>

            <button
              type="button"
              onClick={() => onReorder(order)}
              className="px-4 py-2 rounded-lg border border-zinc-200 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 hover:bg-zinc-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reorder Items</span>
            </button>

            {['placed', 'confirmed'].includes(order.status) && (
              <button
                type="button"
                onClick={handleCancelOrder}
                className="px-4 py-2 rounded-lg border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                Cancel Order
              </button>
            )}

            {order.status === 'delivered' && (
              <button
                type="button"
                onClick={() => setShowReturnForm((s) => !s)}
                className="px-4 py-2 rounded-lg border border-blue-200 text-xs font-semibold text-blue-700 hover:bg-blue-50 inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Request Return / Replacement</span>
              </button>
            )}
          </div>

          {showReturnForm && (
            <form onSubmit={handleReturnSubmit} className="p-4 bg-zinc-50 border border-zinc-200 rounded-xl space-y-3">
              <div className="text-xs font-bold text-slate-900">Submit Return / Replacement Request</div>
              <textarea
                required
                rows={2}
                value={retReason}
                onChange={(e) => setRetReason(e.target.value)}
                placeholder="Describe issue (e.g., defective right earbud, wrong model, damaged in transit)..."
                className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg bg-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={retOutcome}
                  onChange={(e) => setRetOutcome(e.target.value as typeof retOutcome)}
                  className="px-3 py-2 text-xs border border-zinc-200 rounded-lg bg-white"
                >
                  <option value="replacement">Preferred: Replacement Unit</option>
                  <option value="store_credit">Preferred: Store Credit</option>
                  <option value="refund">Preferred: Refund (Card / Bank Transfer)</option>
                </select>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f || f.size > 900_000) return;
                    const reader = new FileReader();
                    reader.onload = () => setRetPhoto(String(reader.result || ''));
                    reader.readAsDataURL(f);
                  }}
                  className="text-xs text-slate-600"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                Submit Return Request
              </button>
            </form>
          )}

          {returns.length > 0 && (
            <div className="pt-2 space-y-2">
              <div className="text-xs font-semibold text-slate-700">Return Requests</div>
              {returns.map((r) => (
                <div key={r.id} className="p-3 border border-zinc-200 rounded-lg text-xs flex justify-between">
                  <div>
                    <span className="font-mono font-semibold">{r.id}</span> · {r.reason} ({r.outcome_requested})
                  </div>
                  <span className="font-semibold uppercase text-blue-700">{r.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {invoiceOpen && order && <InvoiceModal order={order} onClose={() => setInvoiceOpen(false)} />}
    </main>
  );
};
