import {
  authenticateRequest,
  detectForeignObjectReference,
  isAllowedJsonContentType,
  isHttpsRequest,
  isSameOriginPost,
  isValidUserId,
} from './_lib/authEngine.js';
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
      return { exists: true, forbidden: false, state: inner as Record<string, unknown> };
    }

    // Legacy pre-envelope record: reject if any embedded ownership marker points elsewhere
    const legacyOwner = obj.ownerUserId ?? obj.userId;
    if (legacyOwner !== undefined && String(legacyOwner) !== userId) {
      return { exists: true, forbidden: true, state: null };
    }

    return { exists: true, forbidden: false, state: obj };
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
  const secure = isHttpsRequest(request.url, request.headers);
  const auth = await authenticateRequest(request.headers.get('cookie'), secure);
  if (!auth || !isValidUserId(auth.user.id)) {
    return Response.json(
      { error: 'Unauthorized: active verified session required.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const headers = buildHeaders(auth.refreshedCookie);
  const idorError = detectForeignObjectReference(request, null, auth.user.id);
  if (idorError) {
    return Response.json({ error: idorError }, { status: 403, headers });
  }

  const ledger = await loadVerifiedOwnedLedger(auth.user.id);
  if (ledger.forbidden) {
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
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginPost(request)) {
    return Response.json({ error: 'Cross-origin request blocked.' }, { status: 403 });
  }

  const secure = isHttpsRequest(request.url, request.headers);
  const auth = await authenticateRequest(request.headers.get('cookie'), secure);
  if (!auth || !isValidUserId(auth.user.id)) {
    return Response.json(
      { ok: false, error: 'Unauthorized: active verified session required.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const headers = buildHeaders(auth.refreshedCookie);
  try {
    const bodyText = await request.text();
    if (bodyText.length > MAX_LEDGER_BODY_BYTES) {
      return Response.json({ ok: false, error: 'Payload exceeds 5 MB limit.' }, { status: 413, headers });
    }
    if (!isAllowedJsonContentType(request, bodyText.length > 0)) {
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
      return Response.json({ ok: false, error: idorError }, { status: 403, headers });
    }

    const existing = await loadVerifiedOwnedLedger(auth.user.id);
    if (existing.forbidden) {
      return Response.json(
        { ok: false, error: 'Forbidden: ledger ownership check failed.' },
        { status: 403, headers }
      );
    }

    const envelope: OwnedLedgerEnvelope = {
      __petOwnedLedger: true,
      ownerUserId: auth.user.id,
      updatedAt: new Date().toISOString(),
      state: parsedObj,
    };

    const ok = await kvSet(getLedgerKey(auth.user.id), JSON.stringify(envelope));
    if (!ok) {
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
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON payload.' }, { status: 400, headers });
  }
}

export async function DELETE(request: Request): Promise<Response> {
  if (!isSameOriginPost(request)) {
    return Response.json({ error: 'Cross-origin request blocked.' }, { status: 403 });
  }

  const secure = isHttpsRequest(request.url, request.headers);
  const auth = await authenticateRequest(request.headers.get('cookie'), secure);
  if (!auth || !isValidUserId(auth.user.id)) {
    return Response.json(
      { ok: false, error: 'Unauthorized: active verified session required.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const headers = buildHeaders(auth.refreshedCookie);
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
    return Response.json({ ok: false, error: idorError }, { status: 403, headers });
  }

  const existing = await loadVerifiedOwnedLedger(auth.user.id);
  if (existing.forbidden) {
    return Response.json(
      { ok: false, error: 'Forbidden: ledger ownership check failed.' },
      { status: 403, headers }
    );
  }

  if (existing.exists) {
    await kvDel(getLedgerKey(auth.user.id));
  }

  return Response.json({ ok: true, deleted: existing.exists }, { status: 200, headers });
}
