import type { FinanceState } from '../types/finance';

const STORAGE_PREFIX = 'pet_ledger_cache_v4_';
const IDB_NAME = 'pet_secure_cache_v4';
const IDB_STORE = 'user_ledgers';

export type StorageMode = 'disk+browser' | 'cloud+browser' | 'browser';

export async function requestPersistentBrowserStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveToIndexedDb(userId: string, state: FinanceState): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(state, userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

async function loadFromIndexedDb(userId: string): Promise<FinanceState | null> {
  try {
    const db = await openIdb();
    const result = await new Promise<FinanceState | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(userId);
      req.onsuccess = () => resolve((req.result as FinanceState) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

function loadFromLocalStorageSync(userId: string): FinanceState | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FinanceState;
    if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.transactions)) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function persistBrowserSync(userId: string, state: FinanceState): void {
  if (!userId) return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
  void saveToIndexedDb(userId, state);
}

export async function clearUserBrowserCache(userId: string): Promise<void> {
  if (!userId) return;
  try {
    localStorage.removeItem(`${STORAGE_PREFIX}${userId}`);
    const db = await openIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function persistAuthenticatedState(
  userId: string,
  state: FinanceState
): Promise<{ mode: StorageMode; unauthorized: boolean }> {
  persistBrowserSync(userId, state);

  try {
    const res = await fetch('/api/finance-state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(state),
    });
    if (res.status === 401) {
      return { mode: 'browser', unauthorized: true };
    }
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; mode?: string };
      if (data.ok) {
        return {
          mode: data.mode === 'disk' ? 'disk+browser' : 'cloud+browser',
          unauthorized: false,
        };
      }
    }
  } catch {
    // offline fallback
  }
  return { mode: 'browser', unauthorized: false };
}

function getStateRichnessScore(s: FinanceState): number {
  const txScore = s.transactions.length * 100;
  const extraScore = s.accounts.length + s.goals.length + s.ious.length + s.recurring.length;
  const modTs = s.lastModified ? Date.parse(s.lastModified) || 0 : 0;
  return modTs > 0 ? modTs : txScore + extraScore;
}

export async function loadAuthenticatedState(userId: string): Promise<{
  state: FinanceState | null;
  mode: StorageMode;
  unauthorized: boolean;
}> {
  const idbState = await loadFromIndexedDb(userId);
  const lsState = loadFromLocalStorageSync(userId);
  const browserState = idbState || lsState;

  try {
    const res = await fetch('/api/finance-state', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.status === 401) {
      return { state: null, mode: 'browser', unauthorized: true };
    }
    if (res.ok) {
      const payload = (await res.json()) as {
        mode?: string;
        state?: FinanceState | null;
      };
      const mode: StorageMode = payload.mode === 'disk' ? 'disk+browser' : 'cloud+browser';
      const remoteState =
        payload.state && Array.isArray(payload.state.accounts) ? payload.state : null;

      if (remoteState && browserState) {
        return {
          state:
            getStateRichnessScore(remoteState) >= getStateRichnessScore(browserState)
              ? remoteState
              : browserState,
          mode,
          unauthorized: false,
        };
      }
      if (remoteState) {
        return { state: remoteState, mode, unauthorized: false };
      }
      return { state: browserState, mode, unauthorized: false };
    }
  } catch {
    // offline fallback
  }

  return { state: browserState, mode: 'browser', unauthorized: false };
}
