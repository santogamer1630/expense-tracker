// Vercel Serverless Function (Node / Web Standard Request-Response)
// Persists personal finance ledger to Upstash Redis / Vercel KV when configured,
// and enforces per-ledger `x-ledger-auth` passcode hash verification.

function getRedisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

function getCleanSyncId(reqUrl: string): string {
  try {
    const u = new URL(reqUrl, 'https://localhost');
    const raw = (u.searchParams.get('syncId') || 'santo-ledger').trim();
    return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'santo-ledger';
  } catch {
    return 'santo-ledger';
  }
}

async function redisGet(cfg: { url: string; token: string }, key: string): Promise<string | null> {
  const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${cfg.token}` },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { result?: string | null };
  return data.result ?? null;
}

async function redisSet(cfg: { url: string; token: string }, key: string, value: string): Promise<boolean> {
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(['SET', key, value]),
  });
  return res.ok;
}

export async function GET(request: Request): Promise<Response> {
  const cfg = getRedisConfig();
  if (!cfg) {
    return Response.json({ cloudConfigured: false, state: null }, { status: 200 });
  }

  const syncId = getCleanSyncId(request.url);
  const dataKey = `pet_ledger:${syncId}`;
  const authKey = `pet_auth:${syncId}`;
  const suppliedAuth = (request.headers.get('x-ledger-auth') || '').trim();

  try {
    const storedAuth = await redisGet(cfg, authKey);
    if (storedAuth && storedAuth !== suppliedAuth) {
      return Response.json(
        { cloudConfigured: true, locked: true, error: 'Unauthorized: passcode required' },
        { status: 401 }
      );
    }

    const raw = await redisGet(cfg, dataKey);
    if (!raw) {
      return Response.json({ cloudConfigured: true, protected: Boolean(storedAuth), state: null }, { status: 200 });
    }
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const finalState = typeof parsed === 'string' ? JSON.parse(parsed) : parsed;
    return Response.json(
      { cloudConfigured: true, protected: Boolean(storedAuth), state: finalState },
      { status: 200 }
    );
  } catch (err) {
    return Response.json({ cloudConfigured: true, state: null, error: String(err) }, { status: 200 });
  }
}

export async function POST(request: Request): Promise<Response> {
  const cfg = getRedisConfig();
  if (!cfg) {
    return Response.json({ ok: false, cloudConfigured: false }, { status: 200 });
  }

  const syncId = getCleanSyncId(request.url);
  const dataKey = `pet_ledger:${syncId}`;
  const authKey = `pet_auth:${syncId}`;
  const suppliedAuth = (request.headers.get('x-ledger-auth') || '').trim();
  const newAuth = (request.headers.get('x-ledger-new-auth') || '').trim();

  try {
    const storedAuth = await redisGet(cfg, authKey);
    if (storedAuth && storedAuth !== suppliedAuth) {
      return Response.json(
        { ok: false, cloudConfigured: true, locked: true, error: 'Unauthorized: invalid passcode' },
        { status: 401 }
      );
    }

    const bodyText = await request.text();
    JSON.parse(bodyText); // validate JSON

    const ok = await redisSet(cfg, dataKey, bodyText);
    if (!ok) {
      return Response.json({ ok: false, cloudConfigured: true, error: 'Cloud write failed' }, { status: 502 });
    }

    if (newAuth) {
      await redisSet(cfg, authKey, newAuth);
    } else if (!storedAuth && suppliedAuth) {
      await redisSet(cfg, authKey, suppliedAuth);
    }

    return Response.json({ ok: true, cloudConfigured: true, savedAt: new Date().toISOString() }, { status: 200 });
  } catch (err) {
    return Response.json({ ok: false, cloudConfigured: true, error: String(err) }, { status: 400 });
  }
}
