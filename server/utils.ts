import crypto from 'node:crypto';
import type { UserRole } from '../src/types.ts';

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function normalizePkPhone(input: string): string {
  const digits = input.replace(/[^\d]/g, '');
  if (digits.startsWith('92') && digits.length === 12) {
    return '0' + digits.slice(2);
  }
  if (digits.startsWith('03') && digits.length === 11) {
    return digits;
  }
  return '';
}

export function formatPkr(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString('en-PK')}`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const SYNONYMS: Record<string, string[]> = {
  earpods: ['earbuds', 'airpods', 'tws'],
  airpod: ['airpods', 'earbuds'],
  powerbank: ['power bank', 'power banks', 'mah'],
  powerbanks: ['power bank', 'power banks'],
  handfree: ['earbuds', 'headphones', 'wired'],
  handsfree: ['earbuds', 'headphones', 'wired'],
  datacable: ['cable', 'usb-c', 'lightning'],
  cover: ['case', 'cases', 'covers'],
  protector: ['tempered glass', 'screen protector'],
  gimble: ['gimbal', 'stabilizer'],
  cam: ['camera', 'gopro', 'webcam'],
  wireles: ['wireless', 'bluetooth'],
  keybord: ['keyboard', 'mechanical'],
  mous: ['mouse', 'mice'],
  mice: ['mouse'],
};

export function expandSearchTerms(query: string): string[] {
  const cleaned = query.toLowerCase().trim();
  if (!cleaned) return [];
  const rawTokens = cleaned.split(/\s+/).filter(Boolean);
  const expanded = new Set<string>([cleaned, ...rawTokens]);
  for (const token of rawTokens) {
    if (SYNONYMS[token]) {
      for (const s of SYNONYMS[token]) expanded.add(s);
    }
    // Check substring synonym keys for partial typo resilience
    for (const [k, vals] of Object.entries(SYNONYMS)) {
      if (k.includes(token) || token.includes(k)) {
        for (const s of vals) expanded.add(s);
      }
    }
  }
  return Array.from(expanded);
}

export function levenshtein(a: string, b: string): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      const cost = b.charAt(i - 1) === a.charAt(j - 1) ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[b.length][a.length];
}

export function matchesFuzzySearch(haystack: string, query: string): number {
  const lower = haystack.toLowerCase();
  const terms = expandSearchTerms(query);
  let score = 0;
  for (const term of terms) {
    if (lower.includes(term)) {
      score += term === query.toLowerCase().trim() ? 10 : 4;
    }
  }
  if (score > 0) return score;

  const words = lower.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const qTokens = query.toLowerCase().trim().split(/\s+/).filter((t) => t.length >= 3);
  for (const qt of qTokens) {
    for (const w of words) {
      if (Math.abs(w.length - qt.length) <= 2 && levenshtein(qt, w) <= 2) {
        score += 2;
        break;
      }
    }
  }
  return score;
}

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  customer: [],
  owner: ['*'],
  manager: ['dashboard', 'products', 'categories', 'inventory', 'orders', 'returns', 'customers', 'promotions', 'reports', 'reviews'],
  order_processor: ['dashboard', 'orders', 'returns'],
  catalog_editor: ['dashboard', 'products', 'categories', 'inventory', 'reviews'],
  support: ['dashboard', 'orders', 'returns', 'customers', 'reviews'],
};

export function hasAdminPermission(role: UserRole, scope: string): boolean {
  const perms = ROLE_PERMISSIONS[role] || [];
  return perms.includes('*') || perms.includes(scope);
}

export function isStaffRole(role: string): role is UserRole {
  return ['owner', 'manager', 'order_processor', 'catalog_editor', 'support'].includes(role);
}
