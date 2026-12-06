import crypto from 'node:crypto';
import { kvGet, kvIncrWithWindow } from './storage.js';

export type SecuritySeverity = 'info' | 'warn' | 'error';

export interface SecurityEventInput {
  event: string;
  severity?: SecuritySeverity;
  ip?: string;
  method?: string;
  path?: string;
  action?: string;
  status?: number;
  userId?: string;
  email?: string;
  reason?: string;
  details?: Record<string, string | number | boolean | undefined>;
}

const TRAFFIC_WINDOW_SECONDS = 15 * 60;
const TRAFFIC_BURST_SECONDS = 60;
const TRAFFIC_BURST_BLOCK_THRESHOLD = 45;
const TRAFFIC_WARN_THRESHOLD = 120;
const TRAFFIC_BLOCK_THRESHOLD = 180;
const SUSPICIOUS_BURST_WARN_THRESHOLD = 10;
const IP_BAN_THRESHOLD = 15;
const IP_BAN_SECONDS = 15 * 60;

export function maskEmail(email: string | undefined): { masked?: string; hashPrefix?: string } {
  if (!email) return {};
  const normalized = email.trim().toLowerCase();
  if (!normalized) return {};
  const atIdx = normalized.indexOf('@');
  const hashPrefix = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 10);
  if (atIdx <= 1) {
    return { masked: `***${atIdx >= 0 ? normalized.slice(atIdx) : ''}`, hashPrefix };
  }
  return {
    masked: `${normalized.slice(0, 2)}***${normalized.slice(atIdx)}`,
    hashPrefix,
  };
}

export function logSecurityEvent(input: SecurityEventInput): void {
  const emailMeta = maskEmail(input.email);
  const entry = {
    ts: new Date().toISOString(),
    category: 'security_audit',
    severity: input.severity || 'info',
    event: input.event,
    method: input.method,
    path: input.path,
    action: input.action,
    status: input.status,
    ip: input.ip,
    userId: input.userId,
    emailMasked: emailMeta.masked,
    emailHash: emailMeta.hashPrefix,
    reason: input.reason,
    ...(input.details || {}),
  };

  const line = JSON.stringify(entry);
  if (entry.severity === 'error') {
    console.error(line);
  } else if (entry.severity === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export function logApiError(options: {
  path: string;
  method: string;
  status: number;
  ip?: string;
  userId?: string;
  action?: string;
  error: unknown;
}): void {
  const message = options.error instanceof Error ? options.error.message : String(options.error || 'Unknown error');
  logSecurityEvent({
    event: 'api_error',
    severity: options.status >= 500 ? 'error' : 'warn',
    path: options.path,
    method: options.method,
    status: options.status,
    ip: options.ip,
    userId: options.userId,
    action: options.action,
    reason: message.slice(0, 200),
  });
}

export async function recordSuspiciousActivity(options: {
  ip: string;
  path: string;
  method: string;
  event: string;
  status: number;
  userId?: string;
  email?: string;
  action?: string;
  reason?: string;
}): Promise<void> {
  logSecurityEvent({
    event: options.event,
    severity: 'warn',
    ip: options.ip,
    path: options.path,
    method: options.method,
    status: options.status,
    userId: options.userId,
    email: options.email,
    action: options.action,
    reason: options.reason,
  });

  try {
    const safeIp = options.ip.replace(/[^a-zA-Z0-9._:-]/g, '_');
    const { count, ttlRemaining } = await kvIncrWithWindow(`pet_sec:suspicious:${safeIp}`, TRAFFIC_WINDOW_SECONDS);
    if (count === SUSPICIOUS_BURST_WARN_THRESHOLD || (count > SUSPICIOUS_BURST_WARN_THRESHOLD && count % 10 === 0)) {
      logSecurityEvent({
        event: 'SECURITY_ALERT_ELEVATED_FAILURES',
        severity: 'error',
        ip: options.ip,
        path: options.path,
        method: options.method,
        reason: 'Elevated security failures detected from IP within 15-minute window.',
        details: {
          failureCount: count,
          windowRemainingSec: ttlRemaining,
          triggerEvent: options.event,
        },
      });
    }
    if (count >= IP_BAN_THRESHOLD) {
      await kvIncrWithWindow(`pet_sec:banned_ip:${safeIp}`, IP_BAN_SECONDS);
      logSecurityEvent({
        event: 'SECURITY_ALERT_ABUSIVE_IP_TEMP_BANNED',
        severity: 'error',
        ip: options.ip,
        path: options.path,
        method: options.method,
        status: 429,
        reason: 'Repeated suspicious failures triggered temporary abusive IP lockout.',
        details: { failureCount: count, banSeconds: IP_BAN_SECONDS },
      });
    }
  } catch {
    // Do not break request flow if telemetry increment fails
  }
}

export async function isIpTemporarilyBanned(ip: string): Promise<number | null> {
  try {
    const safeIp = ip.replace(/[^a-zA-Z0-9._:-]/g, '_');
    const raw = await kvGet(`pet_sec:banned_ip:${safeIp}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { count?: number; expiresAt?: number };
    if (parsed?.expiresAt && parsed.expiresAt > Date.now()) {
      return Math.max(1, Math.ceil((parsed.expiresAt - Date.now()) / 1000));
    }
  } catch {
    // ignore
  }
  return null;
}

export async function trackTrafficAndDetectAnomalies(
  ip: string,
  path: string,
  method: string
): Promise<{ blocked: boolean; retryAfter?: number }> {
  try {
    const safeIp = ip.replace(/[^a-zA-Z0-9._:-]/g, '_');
    const [burst, sustained] = await Promise.all([
      kvIncrWithWindow(`pet_sec:burst:${safeIp}`, TRAFFIC_BURST_SECONDS),
      kvIncrWithWindow(`pet_sec:traffic:${safeIp}`, TRAFFIC_WINDOW_SECONDS),
    ]);
    if (burst.count > TRAFFIC_BURST_BLOCK_THRESHOLD) {
      logSecurityEvent({
        event: 'SECURITY_ALERT_BURST_THROTTLED',
        severity: 'error',
        ip,
        path,
        method,
        status: 429,
        reason: 'Automated rapid request burst exceeded 60-second limit.',
        details: { burstCount: burst.count, retryAfterSec: burst.ttlRemaining },
      });
      return { blocked: true, retryAfter: burst.ttlRemaining };
    }
    if (sustained.count === TRAFFIC_WARN_THRESHOLD) {
      logSecurityEvent({
        event: 'SECURITY_ALERT_UNUSUAL_TRAFFIC_SPIKE',
        severity: 'warn',
        ip,
        path,
        method,
        reason: 'High request volume detected from client IP in 15-minute window.',
        details: { requestCount: sustained.count, windowRemainingSec: sustained.ttlRemaining },
      });
    }
    if (sustained.count > TRAFFIC_BLOCK_THRESHOLD) {
      logSecurityEvent({
        event: 'SECURITY_ALERT_TRAFFIC_THROTTLED',
        severity: 'error',
        ip,
        path,
        method,
        status: 429,
        reason: 'Excessive traffic threshold exceeded; request throttled.',
        details: { requestCount: sustained.count, retryAfterSec: sustained.ttlRemaining },
      });
      return { blocked: true, retryAfter: sustained.ttlRemaining };
    }
  } catch {
    // Fail open only for telemetry tracking
  }
  return { blocked: false };
}

export function buildSafeApiErrorResponse(options: {
  path: string;
  method: string;
  ip?: string;
  userId?: string;
  action?: string;
  error: unknown;
}): Response {
  const isConfigError =
    options.error instanceof Error &&
    (options.error.name === 'AuthConfigurationError' || options.error.name === 'StorageConfigurationError');
  const status = isConfigError ? 503 : 500;
  logApiError({ ...options, status });
  return Response.json(
    {
      error: isConfigError
        ? 'Service security or database configuration is incomplete on the server.'
        : 'Internal server error.',
    },
    { status, headers: { 'Cache-Control': 'no-store' } }
  );
}
