import {
  authenticateRequest,
  checkIpRateLimit,
  checkScopedRateLimit,
  detectForeignObjectReference,
  guardApiRequest,
  isAllowedJsonContentType,
  isSameOriginPost,
  isValidUserId,
} from './_lib/authEngine.js';
import {
  buildSafeApiErrorResponse,
  logSecurityEvent,
  recordSuspiciousActivity,
} from './_lib/securityLogger.js';
import { isCloudStorageConfigured, kvDel, kvGet, kvSet } from './_lib/storage.js';

const MAX_LEDGER_BODY_BYTES = 5 * 1024 * 1024;

interface OwnedLedgerEnvelope {
  __petOwnedLedger: true;
  ownerUserId: string;
  updatedAt: string;
  state: Record<string, unknown>;
}

interface VerifiedLedgerRead {
  exists: boolean;
  forbidden: boolean;
  state: Record<string, unknown> | null;
}

function getLedgerKey(userId: string): string {
  if (!isValidUserId(userId)) {
    throw new Error('Invalid authenticated user identifier.');
  }
  return `pet_ledger:user:${userId}`;
}

function stripLegacySecretsFromLedger(obj: Record<string, unknown>): Record<string, unknown> {
  const settings = obj.settings;
  if (settings && typeof settings === 'object' && !Array.isArray(settings) && 'geminiApiKey' in settings) {
    const cleanSettings = { ...(settings as Record<string, unknown>) };
    delete cleanSettings.geminiApiKey;
    return { ...obj, settings: cleanSettings };
  }
  return obj;
}

/**
 * Loads the persisted ledger for the authenticated user and verifies ownership metadata
 * before exposing, overwriting, or deleting the resource.
 */
async function loadVerifiedOwnedLedger(userId: string): Promise<VerifiedLedgerRead> {
  const raw = await kvGet(getLedgerKey(userId));
  if (!raw) {
    return { exists: false, forbidden: false, state: null };
  }

  try {
    let parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { exists: false, forbidden: false, state: null };
    }

    const obj = parsed as Record<string, unknown>;
    if (obj.__petOwnedLedger === true) {
      if (obj.ownerUserId !== userId) {
        return { exists: true, forbidden: true, state: null };
      }
      const inner = obj.state;
      if (!inner || typeof inner !== 'object' || Array.isArray(inner)) {
        return { exists: true, forbidden: false, state: null };
      }
      return { exists: true, forbidden: false, state: stripLegacySecretsFromLedger(inner as Record<string, unknown>) };
    }

    // Legacy pre-envelope record: reject if any embedded ownership marker points elsewhere
    const legacyOwner = obj.ownerUserId ?? obj.userId;
    if (legacyOwner !== undefined && String(legacyOwner) !== userId) {
      return { exists: true, forbidden: true, state: null };
    }

    return { exists: true, forbidden: false, state: stripLegacySecretsFromLedger(obj) };
  } catch {
    return { exists: false, forbidden: false, state: null };
  }
}

function buildHeaders(refreshedCookie?: string): Record<string, string> {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  if (refreshedCookie) {
    headers['Set-Cookie'] = refreshedCookie;
  }
  return headers;
}

export async function GET(request: Request): Promise<Response> {
  const guard = await guardApiRequest(request, '/api/finance-state', {
    burstLimit: 15,
    sustainedLimit: 60,
  });
  if (guard.blockedResponse) return guard.blockedResponse;
  const { ip, secure } = guard;

  try {
    const auth = await authenticateRequest(request.headers.get('cookie'), secure);
    if (!auth || !isValidUserId(auth.user.id)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/finance-state',
        method: 'GET',
        event: 'unauthorized_ledger_read',
        status: 401,
      });
      return Response.json(
        { error: 'Unauthorized: active verified session required.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const headers = buildHeaders(auth.refreshedCookie);
    const userRetryAfter = await checkScopedRateLimit(`state_read:${auth.user.id}`, 60);
    if (userRetryAfter) {
      return Response.json(
        { error: `Too many ledger reads. Try again in ${userRetryAfter}s.` },
        { status: 429, headers: { ...headers, 'Retry-After': String(userRetryAfter) } }
      );
    }
    const idorError = detectForeignObjectReference(request, null, auth.user.id);
    if (idorError) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/finance-state',
        method: 'GET',
        event: 'idor_attempt_blocked',
        status: 403,
        userId: auth.user.id,
        reason: idorError,
      });
      return Response.json({ error: idorError }, { status: 403, headers });
    }

    const ledger = await loadVerifiedOwnedLedger(auth.user.id);
    if (ledger.forbidden) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/finance-state',
        method: 'GET',
        event: 'ledger_ownership_mismatch',
        status: 403,
        userId: auth.user.id,
      });
      return Response.json(
        { error: 'Forbidden: you do not own this ledger resource.' },
        { status: 403, headers }
      );
    }

    return Response.json(
      {
        cloudConfigured: isCloudStorageConfigured(),
        mode: isCloudStorageConfigured() ? 'cloud' : 'disk',
        state: ledger.state,
      },
      { status: 200, headers }
    );
  } catch (error) {
    return buildSafeApiErrorResponse({ path: '/api/finance-state', method: 'GET', ip, error });
  }
}

export async function POST(request: Request): Promise<Response> {
  const guard = await guardApiRequest(request, '/api/finance-state', {
    burstLimit: 20,
    sustainedLimit: 80,
  });
  if (guard.blockedResponse) return guard.blockedResponse;
  const { ip, secure } = guard;

  try {
    if (!isSameOriginPost(request)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/finance-state',
        method: 'POST',
        event: 'csrf_origin_blocked',
        status: 403,
      });
      return Response.json({ error: 'Cross-origin request blocked.' }, { status: 403 });
    }

    const auth = await authenticateRequest(request.headers.get('cookie'), secure);
    if (!auth || !isValidUserId(auth.user.id)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/finance-state',
        method: 'POST',
        event: 'unauthorized_ledger_write',
        status: 401,
      });
      return Response.json(
        { ok: false, error: 'Unauthorized: active verified session required.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const headers = buildHeaders(auth.refreshedCookie);
    const userRetryAfter = await checkScopedRateLimit(`state_write:${auth.user.id}`, 80);
    if (userRetryAfter) {
      return Response.json(
        { ok: false, error: `Too many save requests. Try again in ${userRetryAfter}s.` },
        { status: 429, headers: { ...headers, 'Retry-After': String(userRetryAfter) } }
      );
    }
    try {
      const bodyText = await request.text();
      if (bodyText.length > MAX_LEDGER_BODY_BYTES) {
        await recordSuspiciousActivity({
          ip,
          path: '/api/finance-state',
          method: 'POST',
          event: 'payload_too_large',
          status: 413,
          userId: auth.user.id,
        });
        return Response.json({ ok: false, error: 'Payload exceeds 5 MB limit.' }, { status: 413, headers });
      }
      if (!isAllowedJsonContentType(request, bodyText.length > 0)) {
        await recordSuspiciousActivity({
          ip,
          path: '/api/finance-state',
          method: 'POST',
          event: 'unsupported_media_type',
          status: 415,
          userId: auth.user.id,
        });
        return Response.json(
          { ok: false, error: 'Unsupported Content-Type. Expected application/json.' },
          { status: 415, headers }
        );
      }

      const parsedUnknown: unknown = JSON.parse(bodyText);
      if (!parsedUnknown || typeof parsedUnknown !== 'object' || Array.isArray(parsedUnknown)) {
        return Response.json({ ok: false, error: 'Invalid ledger JSON object.' }, { status: 400, headers });
      }

      const parsedObj = parsedUnknown as Record<string, unknown>;
      const idorError = detectForeignObjectReference(request, parsedObj, auth.user.id);
      if (idorError) {
        await recordSuspiciousActivity({
          ip,
          path: '/api/finance-state',
          method: 'POST',
          event: 'idor_attempt_blocked',
          status: 403,
          userId: auth.user.id,
          reason: idorError,
        });
        return Response.json({ ok: false, error: idorError }, { status: 403, headers });
      }

      const existing = await loadVerifiedOwnedLedger(auth.user.id);
      if (existing.forbidden) {
        await recordSuspiciousActivity({
          ip,
          path: '/api/finance-state',
          method: 'POST',
          event: 'ledger_ownership_mismatch',
          status: 403,
          userId: auth.user.id,
        });
        return Response.json(
          { ok: false, error: 'Forbidden: ledger ownership check failed.' },
          { status: 403, headers }
        );
      }

      const envelope: OwnedLedgerEnvelope = {
        __petOwnedLedger: true,
        ownerUserId: auth.user.id,
        updatedAt: new Date().toISOString(),
        state: stripLegacySecretsFromLedger(parsedObj),
      };

      const ok = await kvSet(getLedgerKey(auth.user.id), JSON.stringify(envelope));
      if (!ok) {
        logSecurityEvent({
          event: 'ledger_storage_write_failed',
          severity: 'error',
          ip,
          method: 'POST',
          path: '/api/finance-state',
          status: 502,
          userId: auth.user.id,
        });
        return Response.json({ ok: false, error: 'Storage write failed.' }, { status: 502, headers });
      }

      return Response.json(
        {
          ok: true,
          cloudConfigured: isCloudStorageConfigured(),
          mode: isCloudStorageConfigured() ? 'cloud' : 'disk',
          savedAt: envelope.updatedAt,
        },
        { status: 200, headers }
      );
    } catch (parseErr) {
      if (parseErr instanceof Error && parseErr.name === 'StorageConfigurationError') {
        throw parseErr;
      }
      await recordSuspiciousActivity({
        ip,
        path: '/api/finance-state',
        method: 'POST',
        event: 'malformed_json_body',
        status: 400,
        userId: auth.user.id,
      });
      return Response.json({ ok: false, error: 'Invalid JSON payload.' }, { status: 400, headers });
    }
  } catch (error) {
    return buildSafeApiErrorResponse({ path: '/api/finance-state', method: 'POST', ip, error });
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const guard = await guardApiRequest(request, '/api/finance-state', {
    burstLimit: 3,
    sustainedLimit: 5,
  });
  if (guard.blockedResponse) return guard.blockedResponse;
  const { ip, secure } = guard;

  try {
    if (!isSameOriginPost(request)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/finance-state',
        method: 'DELETE',
        event: 'csrf_origin_blocked',
        status: 403,
      });
      return Response.json({ error: 'Cross-origin request blocked.' }, { status: 403 });
    }

    const auth = await authenticateRequest(request.headers.get('cookie'), secure);
    if (!auth || !isValidUserId(auth.user.id)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/finance-state',
        method: 'DELETE',
        event: 'unauthorized_ledger_delete',
        status: 401,
      });
      return Response.json(
        { ok: false, error: 'Unauthorized: active verified session required.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const headers = buildHeaders(auth.refreshedCookie);
    const delRetryAfter =
      (await checkIpRateLimit(ip, 'state_delete_ip', 5)) ||
      (await checkScopedRateLimit(`state_delete:${auth.user.id}`, 5));
    if (delRetryAfter) {
      return Response.json(
        { ok: false, error: `Too many delete requests. Try again in ${delRetryAfter}s.` },
        { status: 429, headers: { ...headers, 'Retry-After': String(delRetryAfter) } }
      );
    }
    let bodyObj: Record<string, unknown> | null = null;
    try {
      const raw = await request.text();
      if (raw) {
        if (!isAllowedJsonContentType(request, true)) {
          return Response.json(
            { ok: false, error: 'Unsupported Content-Type. Expected application/json.' },
            { status: 415, headers }
          );
        }
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          bodyObj = parsed as Record<string, unknown>;
        }
      }
    } catch {
      return Response.json({ ok: false, error: 'Invalid JSON payload.' }, { status: 400, headers });
    }

    const idorError = detectForeignObjectReference(request, bodyObj, auth.user.id);
    if (idorError) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/finance-state',
        method: 'DELETE',
        event: 'idor_attempt_blocked',
        status: 403,
        userId: auth.user.id,
        reason: idorError,
      });
      return Response.json({ ok: false, error: idorError }, { status: 403, headers });
    }

    const existing = await loadVerifiedOwnedLedger(auth.user.id);
    if (existing.forbidden) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/finance-state',
        method: 'DELETE',
        event: 'ledger_ownership_mismatch',
        status: 403,
        userId: auth.user.id,
      });
      return Response.json(
        { ok: false, error: 'Forbidden: ledger ownership check failed.' },
        { status: 403, headers }
      );
    }

    if (existing.exists) {
      await kvDel(getLedgerKey(auth.user.id));
    }

    logSecurityEvent({
      event: 'ledger_deleted',
      severity: 'info',
      ip,
      method: 'DELETE',
      path: '/api/finance-state',
      status: 200,
      userId: auth.user.id,
      details: { deleted: existing.exists },
    });

    return Response.json({ ok: true, deleted: existing.exists }, { status: 200, headers });
  } catch (error) {
    return buildSafeApiErrorResponse({ path: '/api/finance-state', method: 'DELETE', ip, error });
  }
}
