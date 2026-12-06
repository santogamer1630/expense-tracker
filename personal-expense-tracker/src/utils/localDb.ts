import type { FinanceState } from '../types/finance';
import { getSessionAuthToken, loadSecurityConfig } from './security';

const STORAGE_KEY = 'pet_santo_clean_state_v3';
const IDB_NAME = 'pet_santo_db_v3';
const IDB_STORE = 'state_store';
const IDB_KEY = 'primary_ledger_v3';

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

export async function saveToIndexedDb(state: FinanceState): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(state, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore IndexedDB failures
  }
}

export async function loadFromIndexedDb(): Promise<FinanceState | null> {
  try {
    const db = await openIdb();
    const result = await new Promise<FinanceState | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as FinanceState) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export function loadFromLocalStorageSync(): FinanceState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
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

export function persistBrowserSync(state: FinanceState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
  void saveToIndexedDb(state);
}

function getActiveAuthToken(): string {
  const sessionToken = getSessionAuthToken();
  if (sessionToken) return sessionToken;
  const sec = loadSecurityConfig();
  return sec.enabled ? '' : sec.authHash || '';
}

export async function persistEverywhere(
  state: FinanceState,
  options?: { authToken?: string; newAuthToken?: string }
): Promise<StorageMode> {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota error
  }

  await saveToIndexedDb(state);

  const syncId = encodeURIComponent((state.settings.syncId || 'santo-ledger').trim() || 'santo-ledger');
  const auth = options?.authToken ?? getActiveAuthToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth) headers['x-ledger-auth'] = auth;
  if (options?.newAuthToken) headers['x-ledger-new-auth'] = options.newAuthToken;

  try {
    const res = await fetch(`/api/finance-state?syncId=${syncId}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(state),
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; cloudConfigured?: boolean; mode?: string };
      if (data.ok && data.cloudConfigured) {
        return data.mode === 'disk' ? 'disk+browser' : 'cloud+browser';
      }
    }
  } catch {
    // static / offline fallback
  }
  return 'browser';
}

function getStateRichnessScore(s: FinanceState): number {
  const txScore = s.transactions.length * 100;
  const extraScore = s.accounts.length + s.goals.length + s.ious.length + s.recurring.length;
  const modTs = s.lastModified ? Date.parse(s.lastModified) || 0 : 0;
  return modTs > 0 ? modTs : txScore + extraScore;
}

export async function loadBestSavedState(
  syncId = 'santo-ledger',
  authOverride?: string
): Promise<{
  state: FinanceState | null;
  mode: StorageMode;
  remoteLocked?: boolean;
}> {
  const idbState = await loadFromIndexedDb();
  const lsState = loadFromLocalStorageSync();
  const browserState = idbState || lsState;

  let remoteState: FinanceState | null = null;
  let remoteMode: StorageMode = 'browser';
  let remoteLocked = false;

  const auth = authOverride ?? getActiveAuthToken();
  const headers: Record<string, string> = {};
  if (auth) headers['x-ledger-auth'] = auth;

  try {
    const res = await fetch(`/api/finance-state?syncId=${encodeURIComponent(syncId)}`, { headers });
    if (res.status === 401) {
      return { state: null, mode: 'cloud+browser', remoteLocked: true };
    }
    if (res.ok) {
      const payload = (await res.json()) as
        | { cloudConfigured?: boolean; mode?: string; locked?: boolean; state?: FinanceState | null }
        | FinanceState;

      if ('cloudConfigured' in payload) {
        if (payload.locked) {
          remoteLocked = true;
        }
        if (payload.cloudConfigured) {
          remoteMode = payload.mode === 'disk' ? 'disk+browser' : 'cloud+browser';
        }
        if (payload.state && Array.isArray(payload.state.accounts)) {
          remoteState = payload.state;
        }
      } else if (Array.isArray((payload as FinanceState).accounts)) {
        remoteMode = 'disk+browser';
        remoteState = payload as FinanceState;
      }
    }
  } catch {
    // offline or no API
  }

  if (remoteLocked) {
    return { state: null, mode: remoteMode, remoteLocked: true };
  }

  if (remoteState && browserState) {
    const rScore = getStateRichnessScore(remoteState);
    const bScore = getStateRichnessScore(browserState);
    return {
      state: rScore >= bScore ? remoteState : browserState,
      mode: remoteMode,
    };
  }

  if (remoteState) {
    return { state: remoteState, mode: remoteMode };
  }

  return { state: browserState, mode: remoteMode };
}
