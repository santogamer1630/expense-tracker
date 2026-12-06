import crypto from 'node:crypto';
import {
  buildSafeApiErrorResponse,
  isIpTemporarilyBanned,
  logSecurityEvent,
  recordSuspiciousActivity,
  trackTrafficAndDetectAnomalies,
} from './securityLogger.js';
import { isCloudStorageConfigured, kvDel, kvGet, kvIncrWithWindow, kvSet } from './storage.js';

export class AuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthConfigurationError';
  }
}

export interface ServerUserRecord {
  id: string;
  email: string;
  name: string;
  referredBy?: string;
  passwordHash: string; // scrypt$N$r$p$salt$hash
  emailVerified: boolean;
  sessionVersion: number;
  verificationNonce?: string;
  resetNonce?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUserProfile {
  id: string;
  email: string;
  name: string;
  referredBy?: string;
  emailVerified: boolean;
  sessionExpiresAt: number;
}

interface SessionRecord {
  sid: string;
  userId: string;
  sessionVersion: number;
  createdAt: number;
  expiresAt: number;
  maxExpiresAt: number;
}

interface TokenRecord {
  userId: string;
  email: string;
  nonce: string;
  sessionVersion?: number;
  expiresAt: number;
}

const SESSION_COOKIE_NAME = 'pet_sid';
const SESSION_TTL_SECONDS = 2 * 60 * 60; // 2 hours
const SESSION_MAX_LIFETIME_MS = 24 * 60 * 60 * 1000; // 24 hours absolute max
const VERIFY_TOKEN_TTL_SECONDS = 30 * 60; // 30 minutes
const RESET_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes
const RATE_LIMIT_WINDOW_SECONDS = 15 * 60; // 15 minutes
const MAX_LOGIN_FAILURES = 5;
const MAX_ACCOUNT_FAILURES = 10;
const MAX_IP_REQUESTS = 25;
const MAX_EMAIL_ACTION_REQUESTS = 3;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

// Dummy hash for constant-time missing-user login checks
const DUMMY_PASSWORD_HASH =
  'scrypt$16384$8$1$00112233445566778899aabbccddeeff$' + '0'.repeat(128);

export function isValidUserId(userId: unknown): userId is string {
  return typeof userId === 'string' && /^usr_[a-f0-9]{24}$/.test(userId);
}

const DIRECT_OBJECT_REF_PARAMS = [
  'userId',
  'ownerId',
  'ownerUserId',
  'targetUserId',
  'accountOwnerId',
  'ledgerId',
  'syncId',
  'uid',
  'id',
] as const;

const DIRECT_OBJECT_REF_BODY_KEYS = [
  'userId',
  'ownerId',
  'ownerUserId',
  'targetUserId',
  'accountOwnerId',
  'ledgerId',
  'syncId',
  'uid',
] as const;

/**
 * Blocks IDOR parameter tampering when a caller supplies a direct object/user identifier
 * in query parameters or request body that does not match the verified session user.
 */
export function detectForeignObjectReference(
  request: Request,
  body: Record<string, unknown> | null,
  authenticatedUserId?: string
): string | null {
  try {
    const url = new URL(request.url, 'https://localhost');
    for (const param of DIRECT_OBJECT_REF_PARAMS) {
      const val = url.searchParams.get(param);
      if (val !== null && val.trim() !== '') {
        if (!authenticatedUserId || val.trim() !== authenticatedUserId) {
          return `Forbidden: unauthorized object reference in query parameter '${param}'.`;
        }
      }
    }
  } catch {
    return 'Invalid request URL.';
  }

  if (body && typeof body === 'object' && !Array.isArray(body)) {
    for (const key of DIRECT_OBJECT_REF_BODY_KEYS) {
      const val = body[key];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        if (!authenticatedUserId || String(val).trim() !== authenticatedUserId) {
          return `Forbidden: unauthorized object reference in field '${key}'.`;
        }
      }
    }
  }

  return null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string') return 'Password is required.';
  if (password.length < 10) return 'Password must be at least 10 characters long.';
  if (password.length > 128) return 'Password must be at most 128 characters.';
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  if (!hasLower || !hasUpper || !hasDigit) {
    return 'Password must include uppercase, lowercase, and at least one number.';
  }
  return null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (typeof password !== 'string' || !password || password.length > 128) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (
    !salt ||
    !expectedHex ||
    expectedHex.length !== SCRYPT_KEYLEN * 2 ||
    !Number.isInteger(n) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    n < 16384 ||
    n > 65536 ||
    r < 8 ||
    r > 16 ||
    p < 1 ||
    p > 4
  ) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, { N: n, r, p });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSameOriginPost(request: Request): boolean {
  const fetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  if (fetchSite === 'cross-site') return false;

  const expectedHost =
    (request.headers.get('x-forwarded-host') || '').split(',')[0].trim() ||
    request.headers.get('host') ||
    '';

  const origin = request.headers.get('origin');
  if (origin) {
    if (!expectedHost) return false;
    try {
      return new URL(origin).host === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = request.headers.get('referer');
  if (referer && expectedHost) {
    try {
      return new URL(referer).host === expectedHost;
    } catch {
      return false;
    }
  }

  return true;
}

export function isAllowedJsonContentType(request: Request, hasBody: boolean): boolean {
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (!hasBody && !ct) return true;
  return ct.includes('application/json');
}

async function getSessionHmacSecret(): Promise<string> {
  const envSecret = process.env.AUTH_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) {
    return envSecret;
  }
  if (process.env.VERCEL === '1') {
    throw new AuthConfigurationError('Production session signing secret is missing or too short.');
  }
  // Local dev/preview fallback only — production requires AUTH_SESSION_SECRET env var
  const stored = await kvGet('pet_sys:session_hmac_secret');
  if (stored && stored.length >= 32) {
    return stored;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  await kvSet('pet_sys:session_hmac_secret', generated);
  return generated;
}

function signSessionId(sid: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(`pet_sid_v1:${sid}`).digest('base64url');
}

export function getClientIp(headers: Headers | Record<string, string | string[] | undefined>): string {
  const read = (name: string): string => {
    if (headers instanceof Headers) return headers.get(name) || '';
    const v = headers[name] ?? headers[name.toLowerCase()];
    return Array.isArray(v) ? v[0] || '' : v || '';
  };
  const forwarded = read('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return read('x-real-ip') || '127.0.0.1';
}

export function isHttpsRequest(url: string, headers: Headers | Record<string, string | string[] | undefined>): boolean {
  if (url.startsWith('https://')) return true;
  const proto =
    headers instanceof Headers
      ? headers.get('x-forwarded-proto') || ''
      : String(headers['x-forwarded-proto'] || '');
  return proto.toLowerCase() === 'https' || process.env.VERCEL === '1';
}

export function enforceProductionHttps(request: Request): Response | null {
  if (process.env.VERCEL !== '1') return null;

  const host = (
    (request.headers.get('x-forwarded-host') || '').split(',')[0].trim() ||
    request.headers.get('host') ||
    ''
  ).toLowerCase();
  if (host.startsWith('localhost') || host.startsWith('127.0.0.1')) {
    return null;
  }

  const proto = (request.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  const isHttps = request.url.startsWith('https://') || proto === 'https';
  if (!isHttps || proto === 'http') {
    logSecurityEvent({
      event: 'insecure_http_blocked',
      severity: 'warn',
      ip: getClientIp(request.headers),
      method: request.method,
      path: new URL(request.url, 'https://localhost').pathname,
      status: 426,
      reason: 'Plaintext HTTP request rejected in production; HTTPS required.',
    });
    return Response.json(
      { error: 'HTTPS is required.' },
      { status: 426, headers: { 'Cache-Control': 'no-store', Upgrade: 'TLS/1.2' } }
    );
  }
  return null;
}

export function parseCookies(cookieHeader: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function buildSessionCookieHeader(cookieVal: string, maxAgeSeconds: number, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(cookieVal)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export async function getUserByEmail(email: string): Promise<ServerUserRecord | null> {
  const userId = await kvGet(`pet_email:${normalizeEmail(email)}`);
  if (!userId) return null;
  return getUserById(userId);
}

export async function getUserById(userId: string): Promise<ServerUserRecord | null> {
  if (!isValidUserId(userId)) return null;
  const raw = await kvGet(`pet_user:${userId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ServerUserRecord;
    if (!parsed || parsed.id !== userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveUser(user: ServerUserRecord): Promise<boolean> {
  if (!isValidUserId(user.id)) return false;
  const ok1 = await kvSet(`pet_user:${user.id}`, JSON.stringify(user));
  const ok2 = await kvSet(`pet_email:${normalizeEmail(user.email)}`, user.id);
  return ok1 && ok2;
}

export async function createSession(
  user: ServerUserRecord,
  secure: boolean
): Promise<{ setCookie: string; expiresAt: number }> {
  const sid = crypto.randomBytes(24).toString('base64url');
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_SECONDS * 1000;
  const record: SessionRecord = {
    sid,
    userId: user.id,
    sessionVersion: user.sessionVersion,
    createdAt: now,
    expiresAt,
    maxExpiresAt: now + SESSION_MAX_LIFETIME_MS,
  };
  await kvSet(`pet_session:${sid}`, JSON.stringify(record), SESSION_TTL_SECONDS);
  const secret = await getSessionHmacSecret();
  const sig = signSessionId(sid, secret);
  return {
    setCookie: buildSessionCookieHeader(`${sid}.${sig}`, SESSION_TTL_SECONDS, secure),
    expiresAt,
  };
}

async function verifySignedSessionCookie(
  cookieHeader: string | null | undefined
): Promise<{ sid: string; rawCookie: string } | null> {
  const cookies = parseCookies(cookieHeader);
  const rawCookie = cookies[SESSION_COOKIE_NAME];
  if (!rawCookie) return null;

  const dotIdx = rawCookie.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const sid = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  if (!sid || !sig || !/^[A-Za-z0-9_-]{16,64}$/.test(sid)) return null;

  const secret = await getSessionHmacSecret();
  const expectedSig = signSessionId(sid, secret);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
  } catch {
    return null;
  }

  return { sid, rawCookie };
}

export async function authenticateRequest(
  cookieHeader: string | null | undefined,
  secure: boolean
): Promise<{
  user: ServerUserRecord;
  session: SessionRecord;
  refreshedCookie?: string;
} | null> {
  const verified = await verifySignedSessionCookie(cookieHeader);
  if (!verified) return null;
  const { sid, rawCookie } = verified;

  const rawSession = await kvGet(`pet_session:${sid}`);
  if (!rawSession) return null;

  let session: SessionRecord;
  try {
    session = JSON.parse(rawSession) as SessionRecord;
  } catch {
    return null;
  }

  const now = Date.now();
  if (
    session.sid !== sid ||
    !isValidUserId(session.userId) ||
    now > session.expiresAt ||
    now > session.maxExpiresAt
  ) {
    await kvDel(`pet_session:${sid}`);
    return null;
  }

  const user = await getUserById(session.userId);
  if (
    !user ||
    user.id !== session.userId ||
    !user.emailVerified ||
    user.sessionVersion !== session.sessionVersion
  ) {
    await kvDel(`pet_session:${sid}`);
    return null;
  }

  // Sliding refresh if less than 30 minutes remaining (bounded by maxExpiresAt)
  let refreshedCookie: string | undefined;
  if (session.expiresAt - now < 30 * 60 * 1000 && session.maxExpiresAt > now) {
    const nextExpiry = Math.min(session.maxExpiresAt, now + SESSION_TTL_SECONDS * 1000);
    const ttlSec = Math.max(60, Math.floor((nextExpiry - now) / 1000));
    session.expiresAt = nextExpiry;
    await kvSet(`pet_session:${sid}`, JSON.stringify(session), ttlSec);
    refreshedCookie = buildSessionCookieHeader(rawCookie, ttlSec, secure);
  }

  return { user, session, refreshedCookie };
}

export async function revokeSessionFromCookie(
  cookieHeader: string | null | undefined,
  secure: boolean,
  expectedUserId?: string
): Promise<string> {
  const verified = await verifySignedSessionCookie(cookieHeader);
  if (verified) {
    const rawSession = await kvGet(`pet_session:${verified.sid}`);
    if (rawSession) {
      try {
        const session = JSON.parse(rawSession) as SessionRecord;
        const ownerMatches = !expectedUserId || session.userId === expectedUserId;
        if (session.sid === verified.sid && ownerMatches) {
          await kvDel(`pet_session:${verified.sid}`);
        }
      } catch {
        // ignore malformed session entry
      }
    }
  }
  return buildSessionCookieHeader('', 0, secure);
}

export function sanitizeUser(user: ServerUserRecord, sessionExpiresAt: number): PublicUserProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    referredBy: user.referredBy,
    emailVerified: user.emailVerified,
    sessionExpiresAt,
  };
}

export async function checkIpRateLimit(
  ip: string,
  bucket: string,
  max = MAX_IP_REQUESTS,
  windowSeconds = RATE_LIMIT_WINDOW_SECONDS
): Promise<number | null> {
  const safeIp = ip.replace(/[^a-zA-Z0-9._:-]/g, '_');
  const { count, ttlRemaining } = await kvIncrWithWindow(`pet_rl:${bucket}:${safeIp}`, windowSeconds);
  if (count > max) return ttlRemaining;
  return null;
}

export async function checkScopedRateLimit(
  scope: string,
  max: number,
  windowSeconds = RATE_LIMIT_WINDOW_SECONDS
): Promise<number | null> {
  const { count, ttlRemaining } = await kvIncrWithWindow(`pet_rl:${scope}`, windowSeconds);
  if (count > max) return ttlRemaining;
  return null;
}

const AUTOMATED_BOT_UA_RE =
  /(curl\/|wget\/|python-requests|python-urllib|aiohttp|httpx|scrapy|go-http-client|libwww-perl|apache-httpclient|sqlmap|nikto|nmap|masscan|zgrab|phantomjs|headlesschrome|puppeteer|playwright|selenium)/i;

export function detectAutomatedBotRequest(request: Request): { blocked: boolean; reason?: string } {
  const fetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  if (fetchSite === 'cross-site') {
    return { blocked: true, reason: 'cross_site_request_blocked' };
  }
  const ua = (request.headers.get('user-agent') || '').trim();
  if (!ua) {
    return { blocked: true, reason: 'missing_user_agent' };
  }
  if (AUTOMATED_BOT_UA_RE.test(ua)) {
    return { blocked: true, reason: 'automated_scraper_user_agent' };
  }
  return { blocked: false };
}

export function isHoneypotTriggered(body: Record<string, unknown> | null): boolean {
  if (!body || typeof body !== 'object') return false;
  for (const field of ['website', 'companyUrl', 'hp_token']) {
    const val = body[field];
    if (typeof val === 'string' && val.trim().length > 0) {
      return true;
    }
  }
  return false;
}

export async function guardApiRequest(
  request: Request,
  path: string,
  options?: {
    action?: string;
    burstLimit?: number;
    sustainedLimit?: number;
  }
): Promise<{ ip: string; secure: boolean; blockedResponse?: Response }> {
  const httpsViolation = enforceProductionHttps(request);
  if (httpsViolation) {
    return { ip: '0.0.0.0', secure: false, blockedResponse: httpsViolation };
  }

  const ip = getClientIp(request.headers);
  const secure = isHttpsRequest(request.url, request.headers);

  try {
    const botCheck = detectAutomatedBotRequest(request);
    if (botCheck.blocked) {
      await recordSuspiciousActivity({
        ip,
        path,
        method: request.method,
        action: options?.action,
        event: 'automated_bot_blocked',
        status: 403,
        reason: botCheck.reason,
      });
      return {
        ip,
        secure,
        blockedResponse: Response.json(
          { error: 'Automated scraping or cross-site requests are not permitted.' },
          { status: 403, headers: { 'Cache-Control': 'no-store' } }
        ),
      };
    }

    const bannedRetry = await isIpTemporarilyBanned(ip);
    if (bannedRetry) {
      return {
        ip,
        secure,
        blockedResponse: Response.json(
          { error: `Too many abusive requests from this network. Try again in ${bannedRetry}s.` },
          {
            status: 429,
            headers: { 'Cache-Control': 'no-store', 'Retry-After': String(bannedRetry) },
          }
        ),
      };
    }

    const traffic = await trackTrafficAndDetectAnomalies(ip, path, request.method);
    if (traffic.blocked) {
      return {
        ip,
        secure,
        blockedResponse: Response.json(
          { error: 'Too many requests. Please slow down.' },
          {
            status: 429,
            headers: { 'Cache-Control': 'no-store', 'Retry-After': String(traffic.retryAfter || 60) },
          }
        ),
      };
    }

    const scopeKey = `${path.replace(/[^a-zA-Z0-9_-]/g, '_')}_${request.method.toLowerCase()}`;
    if (options?.burstLimit) {
      const retryAfter = await checkIpRateLimit(ip, `${scopeKey}_burst`, options.burstLimit, 60);
      if (retryAfter) {
        await recordSuspiciousActivity({
          ip,
          path,
          method: request.method,
          action: options.action,
          event: 'endpoint_burst_rate_limited',
          status: 429,
        });
        return {
          ip,
          secure,
          blockedResponse: Response.json(
            { error: `Too many requests in a short time. Wait ${retryAfter}s.` },
            {
              status: 429,
              headers: {
                'Cache-Control': 'no-store',
                'Retry-After': String(retryAfter),
                'X-RateLimit-Limit': String(options.burstLimit),
                'X-RateLimit-Remaining': '0',
              },
            }
          ),
        };
      }
    }

    if (options?.sustainedLimit) {
      const retryAfter = await checkIpRateLimit(ip, `${scopeKey}_15m`, options.sustainedLimit, RATE_LIMIT_WINDOW_SECONDS);
      if (retryAfter) {
        await recordSuspiciousActivity({
          ip,
          path,
          method: request.method,
          action: options.action,
          event: 'endpoint_sustained_rate_limited',
          status: 429,
        });
        return {
          ip,
          secure,
          blockedResponse: Response.json(
            { error: `Rate limit exceeded. Try again in ${retryAfter}s.` },
            {
              status: 429,
              headers: {
                'Cache-Control': 'no-store',
                'Retry-After': String(retryAfter),
                'X-RateLimit-Limit': String(options.sustainedLimit),
                'X-RateLimit-Remaining': '0',
              },
            }
          ),
        };
      }
    }

    return { ip, secure };
  } catch (error) {
    return {
      ip,
      secure,
      blockedResponse: buildSafeApiErrorResponse({
        path,
        method: request.method,
        ip,
        action: options?.action,
        error,
      }),
    };
  }
}

async function readWindowLockout(key: string, maxAttempts: number): Promise<number | null> {
  const raw = await kvGet(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { count: number; expiresAt: number };
    if (parsed.count >= maxAttempts && parsed.expiresAt > Date.now()) {
      return Math.max(1, Math.ceil((parsed.expiresAt - Date.now()) / 1000));
    }
  } catch {
    // ignore
  }
  return null;
}

export async function checkLoginRateLimit(ip: string, email: string): Promise<number | null> {
  const ipLimited = await checkIpRateLimit(ip, 'login_ip', MAX_IP_REQUESTS);
  if (ipLimited) return ipLimited;

  const emailHash = sha256Hex(normalizeEmail(email));
  const pairLockout = await readWindowLockout(`pet_rl:login_fail:${ip}:${emailHash}`, MAX_LOGIN_FAILURES);
  if (pairLockout) return pairLockout;

  const acctLockout = await readWindowLockout(`pet_rl:acct_fail:${emailHash}`, MAX_ACCOUNT_FAILURES);
  if (acctLockout) return acctLockout;

  return null;
}

export async function recordLoginFailure(ip: string, email: string): Promise<{ remaining: number; retryAfter: number }> {
  const emailHash = sha256Hex(normalizeEmail(email));
  const [ipWindow, acctWindow] = await Promise.all([
    kvIncrWithWindow(`pet_rl:login_fail:${ip}:${emailHash}`, RATE_LIMIT_WINDOW_SECONDS),
    kvIncrWithWindow(`pet_rl:acct_fail:${emailHash}`, RATE_LIMIT_WINDOW_SECONDS),
  ]);
  const ipRem = Math.max(0, MAX_LOGIN_FAILURES - ipWindow.count);
  const acctRem = Math.max(0, MAX_ACCOUNT_FAILURES - acctWindow.count);
  return {
    remaining: Math.min(ipRem, acctRem),
    retryAfter: Math.max(ipWindow.ttlRemaining, acctWindow.ttlRemaining),
  };
}

export async function clearLoginFailures(ip: string, email: string): Promise<void> {
  const emailHash = sha256Hex(normalizeEmail(email));
  await Promise.all([
    kvDel(`pet_rl:login_fail:${ip}:${emailHash}`),
    kvDel(`pet_rl:acct_fail:${emailHash}`),
  ]);
}

export async function createEmailVerificationToken(user: ServerUserRecord): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const nonce = crypto.randomBytes(16).toString('hex');
  user.verificationNonce = nonce;
  user.updatedAt = new Date().toISOString();
  await saveUser(user);

  const payload: TokenRecord = {
    userId: user.id,
    email: user.email,
    nonce,
    expiresAt: Date.now() + VERIFY_TOKEN_TTL_SECONDS * 1000,
  };
  await kvSet(`pet_verify:${tokenHash}`, JSON.stringify(payload), VERIFY_TOKEN_TTL_SECONDS);
  return rawToken;
}

export async function consumeEmailVerificationToken(rawToken: string): Promise<ServerUserRecord | null> {
  if (!rawToken || rawToken.length < 32) return null;
  const tokenHash = sha256Hex(rawToken.trim());
  const key = `pet_verify:${tokenHash}`;
  const raw = await kvGet(key);
  if (!raw) return null;
  await kvDel(key); // Single-use token

  let record: TokenRecord;
  try {
    record = JSON.parse(raw) as TokenRecord;
  } catch {
    return null;
  }
  if (Date.now() > record.expiresAt) return null;

  const user = await getUserById(record.userId);
  if (
    !user ||
    user.id !== record.userId ||
    normalizeEmail(user.email) !== normalizeEmail(record.email) ||
    !user.verificationNonce ||
    user.verificationNonce !== record.nonce
  ) {
    return null;
  }

  user.emailVerified = true;
  user.verificationNonce = undefined;
  user.updatedAt = new Date().toISOString();
  await saveUser(user);
  return user;
}

export async function createPasswordResetToken(user: ServerUserRecord): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const nonce = crypto.randomBytes(16).toString('hex');
  user.resetNonce = nonce;
  user.updatedAt = new Date().toISOString();
  await saveUser(user);

  const payload: TokenRecord = {
    userId: user.id,
    email: user.email,
    nonce,
    sessionVersion: user.sessionVersion,
    expiresAt: Date.now() + RESET_TOKEN_TTL_SECONDS * 1000,
  };
  await kvSet(`pet_reset:${tokenHash}`, JSON.stringify(payload), RESET_TOKEN_TTL_SECONDS);
  return rawToken;
}

export async function consumePasswordResetToken(
  rawToken: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const strengthErr = validatePasswordStrength(newPassword);
  if (strengthErr) return { ok: false, error: strengthErr };
  if (!rawToken || rawToken.length < 32) {
    return { ok: false, error: 'Invalid or expired password reset token.' };
  }

  const tokenHash = sha256Hex(rawToken.trim());
  const key = `pet_reset:${tokenHash}`;
  const raw = await kvGet(key);
  if (!raw) {
    return { ok: false, error: 'Invalid or expired password reset token.' };
  }

  let record: TokenRecord;
  try {
    record = JSON.parse(raw) as TokenRecord;
  } catch {
    await kvDel(key);
    return { ok: false, error: 'Invalid password reset token.' };
  }

  if (Date.now() > record.expiresAt) {
    await kvDel(key);
    return { ok: false, error: 'Password reset token has expired. Request a new one.' };
  }

  const user = await getUserById(record.userId);
  if (
    !user ||
    user.id !== record.userId ||
    normalizeEmail(user.email) !== normalizeEmail(record.email) ||
    !user.resetNonce ||
    user.resetNonce !== record.nonce ||
    record.sessionVersion !== user.sessionVersion
  ) {
    await kvDel(key);
    return { ok: false, error: 'Invalid or superseded password reset token.' };
  }

  await kvDel(key); // Single-use: invalidate immediately
  user.passwordHash = hashPassword(newPassword);
  user.emailVerified = true;
  user.verificationNonce = undefined;
  user.resetNonce = undefined;
  user.sessionVersion += 1; // Revoke ALL active sessions
  user.updatedAt = new Date().toISOString();
  await saveUser(user);
  return { ok: true };
}

export async function sendTransactionalEmail(options: {
  to: string;
  subject: string;
  html: string;
  text: string;
  linkForDevLog: string;
}): Promise<{ delivered: boolean; missingProvider: boolean }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.AUTH_FROM_EMAIL?.trim() || 'Personal Expense Tracker <onboarding@resend.dev>';

  if (!resendKey) {
    if (process.env.VERCEL !== '1') {
      // Local dev server stdout only — never sent in HTTP responses
      console.info(`\n[DEV EMAIL] To: ${options.to}\nSubject: ${options.subject}\nAction URL: ${options.linkForDevLog}\n`);
      return { delivered: true, missingProvider: false };
    }
    return { delivered: false, missingProvider: true };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [options.to],
        subject: options.subject,
        html: options.html,
        text: options.text,
      }),
    });
    return { delivered: res.ok, missingProvider: false };
  } catch {
    return { delivered: false, missingProvider: false };
  }
}

export function getDummyVerifyDelay(password: string): void {
  verifyPassword(password, DUMMY_PASSWORD_HASH);
}

export function getAuthEnvironmentStatus() {
  return {
    cloudStorage: isCloudStorageConfigured(),
    emailProviderConfigured: Boolean(process.env.RESEND_API_KEY?.trim()) || process.env.VERCEL !== '1',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    maxLoginAttempts: MAX_LOGIN_FAILURES,
    sessionTtlMinutes: SESSION_TTL_SECONDS / 60,
    verifyTtlMinutes: VERIFY_TOKEN_TTL_SECONDS / 60,
    resetTtlMinutes: RESET_TOKEN_TTL_SECONDS / 60,
    actionRateLimitMax: MAX_EMAIL_ACTION_REQUESTS,
  };
}
