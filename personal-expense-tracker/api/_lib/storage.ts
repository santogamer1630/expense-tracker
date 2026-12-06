import fs from 'node:fs';
import path from 'node:path';

interface DiskEntry {
  value: string;
  expiresAt?: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data', '.kv');

function getRedisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

export function isCloudStorageConfigured(): boolean {
  return Boolean(getRedisConfig());
}

function assertSafeStorageKey(key: string): void {
  if (!key || key.length > 256 || /[\s\0\\/]/.test(key) || key.includes('..')) {
    throw new Error('Invalid storage key.');
  }
}

function keyToDiskFile(key: string): string {
  assertSafeStorageKey(key);
  const safe = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(DATA_DIR, `${safe}.json`);
  if (!resolved.startsWith(`${DATA_DIR}${path.sep}`)) {
    throw new Error('Unsafe storage path.');
  }
  return resolved;
}

function ensureDiskDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export async function kvGet(key: string): Promise<string | null> {
  assertSafeStorageKey(key);
  const cfg = getRedisConfig();
  if (cfg) {
    try {
      const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${cfg.token}` },
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { result?: string | null };
      return data.result ?? null;
    } catch {
      return null;
    }
  }

  // Local disk KV fallback (for local development only)
  try {
    const file = keyToDiskFile(key);
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw) as DiskEntry;
    if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
      fs.unlinkSync(file);
      return null;
    }
    return parsed.value;
  } catch {
    return null;
  }
}

export async function kvSet(key: string, value: string, ttlSeconds?: number): Promise<boolean> {
  assertSafeStorageKey(key);
  const cfg = getRedisConfig();
  if (cfg) {
    try {
      const cmd = ttlSeconds && ttlSeconds > 0
        ? ['SET', key, value, 'EX', String(Math.ceil(ttlSeconds))]
        : ['SET', key, value];
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(cmd),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  try {
    ensureDiskDir();
    const entry: DiskEntry = {
      value,
      expiresAt: ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : undefined,
    };
    fs.writeFileSync(keyToDiskFile(key), JSON.stringify(entry), 'utf-8');
    return true;
  } catch {
    return false;
  }
}

export async function kvDel(key: string): Promise<void> {
  assertSafeStorageKey(key);
  const cfg = getRedisConfig();
  if (cfg) {
    try {
      await fetch(cfg.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['DEL', key]),
      });
    } catch {
      // ignore
    }
    return;
  }

  try {
    const file = keyToDiskFile(key);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    // ignore
  }
}

export async function kvIncrWithWindow(key: string, windowSeconds: number): Promise<{ count: number; ttlRemaining: number }> {
  const cfg = getRedisConfig();
  if (cfg) {
    try {
      const res = await fetch(`${cfg.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', key],
          ['TTL', key],
        ]),
      });
      if (res.ok) {
        const results = (await res.json()) as Array<{ result?: number }>;
        const count = Number(results?.[0]?.result ?? 1);
        let ttl = Number(results?.[1]?.result ?? -1);
        if (ttl < 0) {
          await fetch(cfg.url, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${cfg.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(['EXPIRE', key, String(windowSeconds)]),
          });
          ttl = windowSeconds;
        }
        return { count, ttlRemaining: Math.max(1, ttl) };
      }
    } catch {
      // fallback
    }
  }

  // Local disk sliding/fixed window counter
  const existing = await kvGet(key);
  let count = 1;
  let expiresAt = Date.now() + windowSeconds * 1000;
  if (existing) {
    try {
      const parsed = JSON.parse(existing) as { count: number; expiresAt: number };
      if (parsed.expiresAt > Date.now()) {
        count = parsed.count + 1;
        expiresAt = parsed.expiresAt;
      }
    } catch {
      // reset
    }
  }
  const ttlRemaining = Math.max(1, Math.ceil((expiresAt - Date.now()) / 1000));
  await kvSet(key, JSON.stringify({ count, expiresAt }), ttlRemaining);
  return { count, ttlRemaining };
}
