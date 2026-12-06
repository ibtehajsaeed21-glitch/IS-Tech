import type { Order } from '../types';

export function formatPkr(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString('en-PK')}`;
}

export function isValidPkPhone(phone: string): boolean {
  const digits = phone.replace(/[^\d]/g, '');
  return (digits.startsWith('03') && digits.length === 11) || (digits.startsWith('923') && digits.length === 12);
}

export function normalizePkPhoneClient(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.startsWith('92') && digits.length === 12) return '0' + digits.slice(2);
  if (digits.startsWith('03') && digits.length === 11) return digits;
  return phone.trim();
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function getStatusLabel(status: Order['status']): string {
  const map: Record<Order['status'], string> = {
    placed: 'Order Placed',
    confirmed: 'Confirmed',
    packed: 'Processing / Packed',
    shipped: 'Shipped',
    out_for_delivery: 'Out for Delivery',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    returned: 'Returned',
    failed_delivery: 'Failed Delivery',
  };
  return map[status] || status;
}

export function getStatusBadgeClasses(status: Order['status']): string {
  switch (status) {
    case 'delivered':
      return 'text-emerald-700 bg-emerald-50 border-emerald-200';
    case 'shipped':
    case 'out_for_delivery':
    case 'confirmed':
    case 'packed':
      return 'text-blue-700 bg-blue-50 border-blue-200';
    case 'placed':
      return 'text-amber-700 bg-amber-50 border-amber-200';
    case 'cancelled':
    case 'returned':
    case 'failed_delivery':
      return 'text-red-700 bg-red-50 border-red-200';
    default:
      return 'text-slate-700 bg-slate-50 border-slate-200';
  }
}

export const PAKISTAN_PROVINCES = [
  'Punjab',
  'Sindh',
  'Islamabad Capital Territory',
  'Khyber Pakhtunkhwa',
  'Balochistan',
  'Gilgit-Baltistan',
  'Azad Jammu & Kashmir',
];

export const COURIER_TRACKING_URLS: Record<string, string> = {
  TCS: 'https://www.tcsexpress.com/track/',
  Leopards: 'https://www.leopardscourier.com/leopards-tracking',
  PostEx: 'https://postex.pk/tracking',
  Trax: 'https://sonic.pk/tracking',
};
