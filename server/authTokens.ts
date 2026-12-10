import crypto from 'node:crypto';
import type { UserRole } from '../src/types.ts';

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getSigningKey(): Buffer {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit) {
    return crypto.createHash('sha256').update(explicit).digest();
  }
  const sa = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() || '';
  const sheetId = process.env.GOOGLE_SHEET_ID?.trim() || '';
  const adminPass = process.env.ADMIN_PASSCODE?.trim() || '';
  if (sa || sheetId || adminPass) {
    return crypto
      .createHash('sha256')
      .update(`istech-v1:${sheetId}:${sa}:${adminPass}`)
      .digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

function base64UrlEncode(buf: Buffer | string): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

function signData(payloadB64: string): string {
  return base64UrlEncode(crypto.createHmac('sha256', getSigningKey()).update(payloadB64).digest());
}

function verifySignature(payloadB64: string, sig: string): boolean {
  const expected = signData(payloadB64);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface SessionClaims {
  sub: string;
  role: UserRole;
  exp: number;
}

export function createSignedSessionToken(userId: string, role: UserRole, ttlDays = 7): string {
  const claims: SessionClaims = {
    sub: userId,
    role,
    exp: Date.now() + ttlDays * 24 * 60 * 60 * 1000,
  };
  const payload = base64UrlEncode(JSON.stringify(claims));
  return `${payload}.${signData(payload)}`;
}

export function verifySignedSessionToken(token: string): SessionClaims | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!verifySignature(payload, sig)) return null;
  try {
    const claims = JSON.parse(base64UrlDecode(payload).toString('utf8')) as SessionClaims;
    if (!claims.sub || !claims.exp || claims.exp < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

interface OtpChallengeClaims {
  id: string;
  target: string;
  codeHash: string;
  purpose: string;
  exp: number;
}

const usedChallengeIds = new Set<string>();
const challengeFailures = new Map<string, number>();

export function hashOtpCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

export function createSignedOtpChallenge(target: string, code: string, purpose: string): string {
  const claims: OtpChallengeClaims = {
    id: crypto.randomUUID(),
    target,
    codeHash: hashOtpCode(code),
    purpose,
    exp: Date.now() + 5 * 60 * 1000,
  };
  const payload = base64UrlEncode(JSON.stringify(claims));
  return `${payload}.${signData(payload)}`;
}

export function verifySignedOtpChallenge(
  challengeToken: string,
  code: string
): { ok: true; target: string; purpose: string; verificationToken: string } | { ok: false; status: number; error: string } {
  if (!challengeToken || !challengeToken.includes('.')) {
    return { ok: false, status: 400, error: 'OTP session not found. Please request a new code.' };
  }
  const parts = challengeToken.split('.');
  if (parts.length !== 2) {
    return { ok: false, status: 400, error: 'Invalid OTP session token.' };
  }
  const [payload, sig] = parts;
  if (!verifySignature(payload, sig)) {
    return { ok: false, status: 400, error: 'Invalid OTP session signature.' };
  }
  let claims: OtpChallengeClaims;
  try {
    claims = JSON.parse(base64UrlDecode(payload).toString('utf8')) as OtpChallengeClaims;
  } catch {
    return { ok: false, status: 400, error: 'Malformed OTP session.' };
  }
  if (usedChallengeIds.has(claims.id)) {
    return { ok: false, status: 400, error: 'OTP already used. Please request a new code.' };
  }
  if (claims.exp < Date.now()) {
    return { ok: false, status: 400, error: 'OTP expired. Please request a new code.' };
  }
  const failures = challengeFailures.get(claims.id) || 0;
  if (failures >= 5) {
    return { ok: false, status: 429, error: 'Too many incorrect attempts. Request a new OTP.' };
  }
  if (hashOtpCode(code.trim()) !== claims.codeHash) {
    challengeFailures.set(claims.id, failures + 1);
    return { ok: false, status: 400, error: 'Incorrect OTP code.' };
  }

  usedChallengeIds.add(claims.id);

  const verifiedPayload = base64UrlEncode(
    JSON.stringify({
      id: claims.id,
      target: claims.target,
      purpose: claims.purpose,
      verified: true,
      exp: Date.now() + 30 * 60 * 1000,
    })
  );
  const verificationToken = `${verifiedPayload}.${signData(verifiedPayload)}`;
  return { ok: true, target: claims.target, purpose: claims.purpose, verificationToken };
}

export function verifyCodVerificationToken(token: string, expectedPhone: string): boolean {
  if (!token || !token.includes('.')) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!verifySignature(payload, sig)) return false;
  try {
    const claims = JSON.parse(base64UrlDecode(payload).toString('utf8')) as {
      id: string;
      target: string;
      purpose: string;
      verified: boolean;
      exp: number;
    };
    return (
      claims.verified === true &&
      claims.purpose === 'cod_confirm' &&
      claims.target === expectedPhone &&
      claims.exp >= Date.now()
    );
  } catch {
    return false;
  }
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPasswordScrypt(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}
