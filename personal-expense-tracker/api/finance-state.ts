// Vercel Serverless Function (Node / Web Standard Request-Response)
// Persists personal finance ledger to Upstash Redis / Vercel KV when configured.
// Environment variables supported:
//   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
//   or KV_REST_API_URL + KV_REST_API_TOKEN

function getRedisConfig(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

function getSafeKey(reqUrl: string): string {
  try {
    const u = new URL(reqUrl, 'https://localhost');
    const raw = (u.searchParams.get('syncId') || 'santo-ledger').trim();
    const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'santo-ledger';
    return `pet_ledger:${cleaned}`;
  } catch {
    return 'pet_ledger:santo-ledger';
  }
}

export async function GET(request: Request): Promise<Response> {
  const cfg = getRedisConfig();
  if (!cfg) {
    return Response.json({ cloudConfigured: false, state: null }, { status: 200 });
  }

  const key = getSafeKey(request.url);
  try {
    const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
      cache: 'no-store',
    });
    if (!res.ok) {
      return Response.json({ cloudConfigured: true, state: null, error: `HTTP ${res.status}` }, { status: 200 });
    }
    const data = (await res.json()) as { result?: string | null };
    if (!data.result) {
      return Response.json({ cloudConfigured: true, state: null }, { status: 200 });
    }
    const parsed = typeof data.result === 'string' ? JSON.parse(data.result) : data.result;
    const finalState = typeof parsed === 'string' ? JSON.parse(parsed) : parsed;
    return Response.json({ cloudConfigured: true, state: finalState }, { status: 200 });
  } catch (err) {
    return Response.json({ cloudConfigured: true, state: null, error: String(err) }, { status: 200 });
  }
}

export async function POST(request: Request): Promise<Response> {
  const cfg = getRedisConfig();
  if (!cfg) {
    return Response.json({ ok: false, cloudConfigured: false }, { status: 200 });
  }

  const key = getSafeKey(request.url);
  try {
    const bodyText = await request.text();
    JSON.parse(bodyText); // validate JSON

    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', key, bodyText]),
    });

    if (!res.ok) {
      return Response.json({ ok: false, cloudConfigured: true, error: `HTTP ${res.status}` }, { status: 502 });
    }

    return Response.json({ ok: true, cloudConfigured: true, savedAt: new Date().toISOString() }, { status: 200 });
  } catch (err) {
    return Response.json({ ok: false, cloudConfigured: true, error: String(err) }, { status: 400 });
  }
}
