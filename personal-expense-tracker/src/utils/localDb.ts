import type { FinanceState } from '../types/finance';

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

export async function persistEverywhere(state: FinanceState): Promise<StorageMode> {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota error
  }

  await saveToIndexedDb(state);

  const syncId = encodeURIComponent((state.settings.syncId || 'santo-ledger').trim() || 'santo-ledger');
  try {
    const res = await fetch(`/api/finance-state?syncId=${syncId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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

export async function loadBestSavedState(syncId = 'santo-ledger'): Promise<{
  state: FinanceState | null;
  mode: StorageMode;
}> {
  const idbState = await loadFromIndexedDb();
  const lsState = loadFromLocalStorageSync();
  const browserState = idbState || lsState;

  let remoteState: FinanceState | null = null;
  let remoteMode: StorageMode = 'browser';

  try {
    const res = await fetch(`/api/finance-state?syncId=${encodeURIComponent(syncId)}`);
    if (res.ok) {
      const payload = (await res.json()) as
        | { cloudConfigured?: boolean; mode?: string; state?: FinanceState | null }
        | FinanceState;

      if ('cloudConfigured' in payload) {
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

  if (remoteState && browserState) {
    // Prefer whichever copy is newer or richer so local edits are never wiped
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
