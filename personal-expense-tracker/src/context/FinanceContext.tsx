import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createEmptyState, createSeedState } from '../presets/ledgerDefaults';
import type {
  Account,
  AppSettings,
  Category,
  FinanceState,
  Goal,
  IOURecord,
  MerchantRule,
  RecurringRule,
  Transaction,
} from '../types/finance';
import { getNextDueDate } from '../utils/financeEngine';
import { generateId, toISODate } from '../utils/formatters';
import {
  loadBestSavedState,
  loadFromLocalStorageSync,
  persistBrowserSync,
  persistEverywhere,
  requestPersistentBrowserStorage,
  type StorageMode,
} from '../utils/localDb';
import {
  deriveLedgerAuthHash,
  getSessionAuthToken,
  loadSecurityConfig,
  saveSecurityConfig,
  setSessionAuthToken,
  type SecurityConfig,
} from '../utils/security';

interface FinanceContextValue {
  state: FinanceState;
  saveStatus: 'saved' | 'saving';
  storageMode: StorageMode;
  browserPersistent: boolean;
  lastSavedAt: string;
  security: SecurityConfig;
  isLocked: boolean;
  remoteLocked: boolean;
  unlockWithPasscode: (passcode: string, syncIdOverride?: string) => Promise<{ ok: boolean; error?: string }>;
  enablePasscode: (passcode: string, hint?: string, autoLockMinutes?: number) => Promise<void>;
  updateAutoLock: (minutes: number) => void;
  disablePasscode: (currentPasscode: string) => Promise<boolean>;
  lockNow: () => void;
  pendingReferralBy: string | null;
  acceptReferralName: (friendName: string, startFresh: boolean) => void;
  dismissReferralPrompt: () => void;
  forceSaveNow: () => Promise<void>;
  pullFromCloud: () => Promise<boolean>;
  addTransaction: (tx: Omit<Transaction, 'id' | 'createdAt'>) => void;
  addTransactionsBulk: (txs: Transaction[]) => void;
  updateTransaction: (id: string, patch: Partial<Transaction>) => void;
  deleteTransaction: (id: string) => void;
  deleteTransactionsBulk: (ids: string[]) => void;
  bulkUpdateCategory: (ids: string[], categoryId: string) => void;
  addAccount: (acc: Omit<Account, 'id' | 'updatedAt'>) => void;
  updateAccount: (accountId: string, patch: Partial<Account>) => void;
  deleteAccount: (accountId: string) => void;
  reconcileAccount: (accountId: string, actualBalance: number) => void;
  addCategory: (cat: Omit<Category, 'id'>) => void;
  updateCategory: (id: string, patch: Partial<Category>) => void;
  deleteCategory: (id: string) => void;
  addRecurring: (rule: Omit<RecurringRule, 'id'>) => void;
  updateRecurring: (id: string, patch: Partial<RecurringRule>) => void;
  toggleRecurring: (id: string) => void;
  executeRecurringNow: (id: string) => void;
  deleteRecurring: (id: string) => void;
  addGoal: (goal: Omit<Goal, 'id'>) => void;
  contributeGoal: (id: string, amount: number) => void;
  deleteGoal: (id: string) => void;
  addIOU: (iou: Omit<IOURecord, 'id' | 'createdAt' | 'settled'>) => void;
  settleIOU: (id: string, recordAsTransaction: boolean) => void;
  deleteIOU: (id: string) => void;
  learnMerchantRule: (pattern: string, categoryId: string, preferredAccountId?: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  loadDemoData: () => void;
  clearAllData: () => void;
  importFullJson: (state: FinanceState) => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

function applyTxToAccounts(
  accounts: Account[],
  tx: Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId'>,
  reverse = false
): Account[] {
  const dir = reverse ? -1 : 1;
  const today = toISODate(new Date());
  return accounts.map((acc) => {
    if (tx.type === 'credit' && acc.id === tx.accountId) {
      return { ...acc, balance: acc.balance + dir * tx.amount, updatedAt: today };
    }
    if (tx.type === 'debit' && acc.id === tx.accountId) {
      return { ...acc, balance: acc.balance - dir * tx.amount, updatedAt: today };
    }
    if (tx.type === 'transfer') {
      if (acc.id === tx.accountId) {
        return { ...acc, balance: acc.balance - dir * tx.amount, updatedAt: today };
      }
      if (tx.toAccountId && acc.id === tx.toAccountId) {
        return { ...acc, balance: acc.balance + dir * tx.amount, updatedAt: today };
      }
    }
    return acc;
  });
}

function readReferralFromUrl(): { name?: string; ref?: string } {
  try {
    const params = new URLSearchParams(window.location.search);
    const name = (params.get('name') || params.get('user') || '').trim();
    const ref = (params.get('ref') || params.get('invitedBy') || '').trim();
    return { name: name || undefined, ref: ref || undefined };
  } catch {
    return {};
  }
}

function makeFriendSyncId(friendName: string): string {
  const slug = friendName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'friend';
  return `${slug}-${Math.random().toString(36).slice(2, 6)}`;
}

function getInitialSyncState(): FinanceState {
  const ls = loadFromLocalStorageSync();
  const base = ls ? { ...ls, settings: { ...ls.settings, theme: 'dark' as const } } : createEmptyState();
  const migratedName = base.settings.userName === 'Alex' ? 'Santo' : base.settings.userName;
  const { name, ref } = readReferralFromUrl();

  // If a friend arrives with ?ref=...&name=..., give them an isolated syncId so they never collide with Santo's ledger
  const friendSyncId =
    ref && name && (!ls || ls.settings.userName !== name)
      ? makeFriendSyncId(name)
      : base.settings.syncId || 'santo-ledger';

  return {
    ...base,
    settings: {
      ...base.settings,
      lowRunwayAlertMonths: base.settings.lowRunwayAlertMonths ?? 3,
      defaultDebitAccountId: base.settings.defaultDebitAccountId || base.accounts[0]?.id || 'acc_gpay',
      autoLearnMerchantRules: base.settings.autoLearnMerchantRules ?? true,
      syncId: friendSyncId,
      userName: name || migratedName,
      referredBy: ref || base.settings.referredBy,
    },
  };
}

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<FinanceState>(getInitialSyncState);
  const [security, setSecurity] = useState<SecurityConfig>(() => loadSecurityConfig());
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const sec = loadSecurityConfig();
    if (!sec.enabled) return false;
    return getSessionAuthToken() !== sec.authHash;
  });
  const [remoteLocked, setRemoteLocked] = useState(false);

  const [pendingReferralBy, setPendingReferralBy] = useState<string | null>(() => {
    const { name, ref } = readReferralFromUrl();
    return ref && !name ? ref : null;
  });
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [storageMode, setStorageMode] = useState<StorageMode>('browser');
  const [browserPersistent, setBrowserPersistent] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const hydratedRef = useRef(false);
  const lastSavedJsonRef = useRef<string>('');

  // Hydrate from disk / Vercel cloud / IndexedDB on startup & request persistent browser storage
  useEffect(() => {
    document.documentElement.classList.add('dark');
    let cancelled = false;
    requestPersistentBrowserStorage().then((ok) => {
      if (!cancelled) setBrowserPersistent(ok);
    });

    const initialSyncId = state.settings.syncId || 'santo-ledger';
    loadBestSavedState(initialSyncId).then(({ state: loaded, mode, remoteLocked: rLocked }) => {
      if (cancelled) return;
      setStorageMode(mode);
      if (rLocked) {
        setRemoteLocked(true);
        setIsLocked(true);
        hydratedRef.current = true;
        return;
      }

      const { name, ref } = readReferralFromUrl();
      if (loaded) {
        const migratedName = loaded.settings.userName === 'Alex' ? 'Santo' : loaded.settings.userName;
        const normalized: FinanceState = {
          ...loaded,
          settings: {
            ...loaded.settings,
            lowRunwayAlertMonths: loaded.settings.lowRunwayAlertMonths ?? 3,
            defaultDebitAccountId: loaded.settings.defaultDebitAccountId || loaded.accounts[0]?.id || 'acc_gpay',
            autoLearnMerchantRules: loaded.settings.autoLearnMerchantRules ?? true,
            syncId: loaded.settings.syncId || 'santo-ledger',
            theme: 'dark',
            userName: name || migratedName,
            referredBy: ref || loaded.settings.referredBy,
          },
        };
        lastSavedJsonRef.current = JSON.stringify(normalized);
        persistBrowserSync(normalized);
        setState(normalized);
      } else {
        lastSavedJsonRef.current = JSON.stringify(state);
        persistEverywhere(state).then((m) => {
          if (!cancelled) setStorageMode(m);
        });
      }
      hydratedRef.current = true;
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Immediate browser persistence + debounced remote/disk sync (only when unlocked)
  useEffect(() => {
    if (!hydratedRef.current || isLocked) return;
    const stamped: FinanceState = { ...state, lastModified: new Date().toISOString() };
    const serialized = JSON.stringify(state);
    if (serialized === lastSavedJsonRef.current) return;

    persistBrowserSync(stamped);

    const timer = window.setTimeout(async () => {
      setSaveStatus('saving');
      const mode = await persistEverywhere(stamped);
      lastSavedJsonRef.current = serialized;
      setStorageMode(mode);
      setSaveStatus('saved');
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [state, isLocked]);

  // Auto-lock on inactivity
  useEffect(() => {
    if (!security.enabled || isLocked || security.autoLockMinutes <= 0) return;
    let timer = window.setTimeout(() => {
      setSessionAuthToken('');
      setIsLocked(true);
    }, security.autoLockMinutes * 60 * 1000);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setSessionAuthToken('');
        setIsLocked(true);
      }, security.autoLockMinutes * 60 * 1000);
    };

    const events = ['mousemove', 'keydown', 'touchstart', 'click'] as const;
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [security.enabled, security.autoLockMinutes, isLocked]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveStatus === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [saveStatus]);

  const unlockWithPasscode = async (
    passcode: string,
    syncIdOverride?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const cleanCode = passcode.trim();
    if (!cleanCode) return { ok: false, error: 'Enter your PIN or password.' };

    const targetSyncId = (syncIdOverride || state.settings.syncId || 'santo-ledger').trim() || 'santo-ledger';
    const derived = await deriveLedgerAuthHash(targetSyncId, cleanCode);

    // Local verification if configured on this browser
    if (security.enabled && security.authHash && !syncIdOverride) {
      if (derived !== security.authHash) {
        return { ok: false, error: 'Incorrect PIN / password.' };
      }
    }

    // Remote verification & load
    const { state: remoteLoaded, mode, remoteLocked: stillLocked } = await loadBestSavedState(
      targetSyncId,
      derived
    );
    if (stillLocked) {
      return { ok: false, error: 'Incorrect PIN / password for this Sync ID.' };
    }

    setSessionAuthToken(derived);
    if (!security.enabled || syncIdOverride) {
      const nextSec: SecurityConfig = {
        enabled: true,
        authHash: derived,
        autoLockMinutes: security.autoLockMinutes || 5,
        hint: security.hint,
      };
      saveSecurityConfig(nextSec);
      setSecurity(nextSec);
    }

    if (remoteLoaded) {
      const normalized: FinanceState = {
        ...remoteLoaded,
        settings: {
          ...remoteLoaded.settings,
          syncId: targetSyncId,
          theme: 'dark',
        },
      };
      lastSavedJsonRef.current = JSON.stringify(normalized);
      persistBrowserSync(normalized);
      setState(normalized);
    } else if (syncIdOverride) {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, syncId: targetSyncId },
      }));
    }

    setStorageMode(mode);
    setRemoteLocked(false);
    setIsLocked(false);
    return { ok: true };
  };

  const enablePasscode = async (passcode: string, hint?: string, autoLockMinutes = 5) => {
    const syncId = state.settings.syncId || 'santo-ledger';
    const derived = await deriveLedgerAuthHash(syncId, passcode.trim());
    const nextSec: SecurityConfig = {
      enabled: true,
      authHash: derived,
      autoLockMinutes,
      hint: hint?.trim() || undefined,
    };
    saveSecurityConfig(nextSec);
    setSecurity(nextSec);
    setSessionAuthToken(derived);
    setRemoteLocked(false);
    setIsLocked(false);

    const stamped: FinanceState = { ...state, lastModified: new Date().toISOString() };
    const mode = await persistEverywhere(stamped, {
      authToken: security.authHash || derived,
      newAuthToken: derived,
    });
    setStorageMode(mode);
  };

  const updateAutoLock = (minutes: number) => {
    const nextSec: SecurityConfig = { ...security, autoLockMinutes: minutes };
    saveSecurityConfig(nextSec);
    setSecurity(nextSec);
  };

  const disablePasscode = async (currentPasscode: string): Promise<boolean> => {
    const syncId = state.settings.syncId || 'santo-ledger';
    const derived = await deriveLedgerAuthHash(syncId, currentPasscode.trim());
    if (security.authHash && derived !== security.authHash) {
      return false;
    }
    const nextSec: SecurityConfig = { enabled: false, authHash: '', autoLockMinutes: 5 };
    saveSecurityConfig(nextSec);
    setSecurity(nextSec);
    setSessionAuthToken('');
    setIsLocked(false);
    return true;
  };

  const lockNow = () => {
    if (!security.enabled) return;
    setSessionAuthToken('');
    setIsLocked(true);
  };

  const forceSaveNow = async () => {
    setSaveStatus('saving');
    const stamped: FinanceState = { ...state, lastModified: new Date().toISOString() };
    const mode = await persistEverywhere(stamped);
    lastSavedJsonRef.current = JSON.stringify(state);
    setStorageMode(mode);
    setSaveStatus('saved');
    setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  };

  const pullFromCloud = async (): Promise<boolean> => {
    const syncId = state.settings.syncId || 'santo-ledger';
    const { state: loaded, mode, remoteLocked: rLocked } = await loadBestSavedState(syncId);
    if (rLocked) {
      setRemoteLocked(true);
      setIsLocked(true);
      return false;
    }
    setStorageMode(mode);
    if (loaded) {
      lastSavedJsonRef.current = JSON.stringify(loaded);
      persistBrowserSync(loaded);
      setState(loaded);
      return true;
    }
    return false;
  };

  const addTransaction = (txInput: Omit<Transaction, 'id' | 'createdAt'>) => {
    const newTx: Transaction = {
      ...txInput,
      id: generateId('tx'),
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      accounts: applyTxToAccounts(prev.accounts, newTx, false),
      transactions: [newTx, ...prev.transactions].sort((a, b) => b.date.localeCompare(a.date)),
    }));
  };

  const addTransactionsBulk = (txs: Transaction[]) => {
    if (txs.length === 0) return;
    setState((prev) => {
      let nextAccounts = prev.accounts;
      for (const tx of txs) {
        nextAccounts = applyTxToAccounts(nextAccounts, tx, false);
      }
      return {
        ...prev,
        accounts: nextAccounts,
        transactions: [...txs, ...prev.transactions].sort((a, b) => b.date.localeCompare(a.date)),
      };
    });
  };

  const updateTransaction = (id: string, patch: Partial<Transaction>) => {
    setState((prev) => {
      const existing = prev.transactions.find((t) => t.id === id);
      if (!existing) return prev;
      const updated: Transaction = { ...existing, ...patch };
      let nextAccounts = applyTxToAccounts(prev.accounts, existing, true);
      nextAccounts = applyTxToAccounts(nextAccounts, updated, false);
      return {
        ...prev,
        accounts: nextAccounts,
        transactions: prev.transactions
          .map((t) => (t.id === id ? updated : t))
          .sort((a, b) => b.date.localeCompare(a.date)),
      };
    });
  };

  const deleteTransaction = (id: string) => {
    setState((prev) => {
      const existing = prev.transactions.find((t) => t.id === id);
      if (!existing) return prev;
      return {
        ...prev,
        accounts: applyTxToAccounts(prev.accounts, existing, true),
        transactions: prev.transactions.filter((t) => t.id !== id),
      };
    });
  };

  const deleteTransactionsBulk = (ids: string[]) => {
    const idSet = new Set(ids);
    setState((prev) => {
      let nextAccounts = prev.accounts;
      for (const t of prev.transactions) {
        if (idSet.has(t.id)) {
          nextAccounts = applyTxToAccounts(nextAccounts, t, true);
        }
      }
      return {
        ...prev,
        accounts: nextAccounts,
        transactions: prev.transactions.filter((t) => !idSet.has(t.id)),
      };
    });
  };

  const bulkUpdateCategory = (ids: string[], categoryId: string) => {
    const idSet = new Set(ids);
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => (idSet.has(t.id) ? { ...t, categoryId } : t)),
    }));
  };

  const addAccount = (acc: Omit<Account, 'id' | 'updatedAt'>) => {
    const newAcc: Account = {
      ...acc,
      id: generateId('acc'),
      updatedAt: toISODate(new Date()),
    };
    setState((prev) => ({ ...prev, accounts: [...prev.accounts, newAcc] }));
  };

  const updateAccount = (accountId: string, patch: Partial<Account>) => {
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === accountId ? { ...a, ...patch, updatedAt: toISODate(new Date()) } : a
      ),
    }));
  };

  const deleteAccount = (accountId: string) => {
    setState((prev) => {
      if (prev.accounts.length <= 1) return prev;
      return {
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== accountId),
        transactions: prev.transactions.filter(
          (t) => t.accountId !== accountId && t.toAccountId !== accountId
        ),
        recurring: prev.recurring.filter((r) => r.accountId !== accountId),
      };
    });
  };

  const reconcileAccount = (accountId: string, actualBalance: number) => {
    setState((prev) => {
      const acc = prev.accounts.find((a) => a.id === accountId);
      if (!acc) return prev;
      const diff = actualBalance - acc.balance;
      if (diff === 0) return prev;
      const adjTx: Transaction = {
        id: generateId('tx'),
        type: diff > 0 ? 'credit' : 'debit',
        amount: Math.abs(diff),
        date: toISODate(new Date()),
        time: new Date().toTimeString().slice(0, 5),
        title: `Balance Reconciliation (${acc.name})`,
        merchant: 'Reconciliation',
        categoryId: diff > 0 ? 'cat_returns' : 'cat_utilities',
        accountId,
        notes: 'Manual balance adjustment',
        status: 'completed',
        createdAt: new Date().toISOString(),
      };
      return {
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId ? { ...a, balance: actualBalance, updatedAt: toISODate(new Date()) } : a
        ),
        transactions: [adjTx, ...prev.transactions],
      };
    });
  };

  const addCategory = (cat: Omit<Category, 'id'>) => {
    setState((prev) => ({
      ...prev,
      categories: [...prev.categories, { ...cat, id: generateId('cat') }],
    }));
  };

  const updateCategory = (id: string, patch: Partial<Category>) => {
    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const deleteCategory = (id: string) => {
    setState((prev) => {
      if (id === 'cat_transfer') return prev;
      const remaining = prev.categories.filter((c) => c.id !== id);
      const fallbackId = remaining.find((c) => c.type === 'debit')?.id || remaining[0]?.id || 'cat_transfer';
      return {
        ...prev,
        categories: remaining,
        transactions: prev.transactions.map((t) =>
          t.categoryId === id ? { ...t, categoryId: fallbackId } : t
        ),
        recurring: prev.recurring.map((r) =>
          r.categoryId === id ? { ...r, categoryId: fallbackId } : r
        ),
        merchantRules: prev.merchantRules.filter((m) => m.categoryId !== id),
      };
    });
  };

  const addRecurring = (rule: Omit<RecurringRule, 'id'>) => {
    setState((prev) => ({
      ...prev,
      recurring: [...prev.recurring, { ...rule, id: generateId('rec') }],
    }));
  };

  const updateRecurring = (id: string, patch: Partial<RecurringRule>) => {
    setState((prev) => ({
      ...prev,
      recurring: prev.recurring.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const toggleRecurring = (id: string) => {
    setState((prev) => ({
      ...prev,
      recurring: prev.recurring.map((r) => (r.id === id ? { ...r, active: !r.active } : r)),
    }));
  };

  const executeRecurringNow = (id: string) => {
    setState((prev) => {
      const rule = prev.recurring.find((r) => r.id === id);
      if (!rule) return prev;
      const tx: Transaction = {
        id: generateId('tx'),
        type: rule.type,
        amount: rule.amount,
        date: toISODate(new Date()),
        time: new Date().toTimeString().slice(0, 5),
        title: rule.title,
        merchant: rule.merchant || rule.title,
        categoryId: rule.categoryId,
        accountId: rule.accountId,
        isRecurring: true,
        recurringId: rule.id,
        source: 'recurring',
        status: 'completed',
        createdAt: new Date().toISOString(),
      };
      return {
        ...prev,
        accounts: applyTxToAccounts(prev.accounts, tx, false),
        transactions: [tx, ...prev.transactions],
        recurring: prev.recurring.map((r) =>
          r.id === id ? { ...r, nextDueDate: getNextDueDate(r.nextDueDate, r.frequency) } : r
        ),
      };
    });
  };

  const deleteRecurring = (id: string) => {
    setState((prev) => ({
      ...prev,
      recurring: prev.recurring.filter((r) => r.id !== id),
    }));
  };

  const addGoal = (goal: Omit<Goal, 'id'>) => {
    setState((prev) => ({
      ...prev,
      goals: [...prev.goals, { ...goal, id: generateId('goal') }],
    }));
  };

  const contributeGoal = (id: string, amount: number) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) =>
        g.id === id ? { ...g, currentAmount: Math.max(0, g.currentAmount + amount) } : g
      ),
    }));
  };

  const deleteGoal = (id: string) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== id),
    }));
  };

  const addIOU = (iou: Omit<IOURecord, 'id' | 'createdAt' | 'settled'>) => {
    setState((prev) => ({
      ...prev,
      ious: [
        {
          ...iou,
          id: generateId('iou'),
          settled: false,
          createdAt: toISODate(new Date()),
        },
        ...prev.ious,
      ],
    }));
  };

  const settleIOU = (id: string, recordAsTransaction: boolean) => {
    setState((prev) => {
      const iou = prev.ious.find((x) => x.id === id);
      if (!iou || iou.settled) return prev;
      let nextAccounts = prev.accounts;
      let nextTxs = prev.transactions;

      if (recordAsTransaction) {
        const accId = iou.accountId || prev.accounts[0]?.id || 'acc_gpay';
        const tx: Transaction = {
          id: generateId('tx'),
          type: iou.direction === 'owed_to_me' ? 'credit' : 'debit',
          amount: iou.amount,
          date: toISODate(new Date()),
          time: new Date().toTimeString().slice(0, 5),
          title: `IOU Settled: ${iou.person}`,
          merchant: iou.person,
          categoryId: iou.direction === 'owed_to_me' ? 'cat_freelance' : 'cat_food',
          accountId: accId,
          notes: iou.description,
          status: 'completed',
          createdAt: new Date().toISOString(),
        };
        nextAccounts = applyTxToAccounts(nextAccounts, tx, false);
        nextTxs = [tx, ...nextTxs];
      }

      return {
        ...prev,
        accounts: nextAccounts,
        transactions: nextTxs,
        ious: prev.ious.map((x) => (x.id === id ? { ...x, settled: true } : x)),
      };
    });
  };

  const deleteIOU = (id: string) => {
    setState((prev) => ({ ...prev, ious: prev.ious.filter((x) => x.id !== id) }));
  };

  const learnMerchantRule = (pattern: string, categoryId: string, preferredAccountId?: string) => {
    const clean = pattern.trim().toLowerCase();
    if (!clean) return;
    setState((prev) => {
      const existing = prev.merchantRules.find((r) => r.pattern.toLowerCase() === clean);
      if (existing) {
        return {
          ...prev,
          merchantRules: prev.merchantRules.map((r) =>
            r.id === existing.id
              ? { ...r, categoryId, preferredAccountId: preferredAccountId || r.preferredAccountId, hits: r.hits + 1 }
              : r
          ),
        };
      }
      const rule: MerchantRule = {
        id: generateId('mr'),
        pattern: clean,
        categoryId,
        preferredAccountId,
        hits: 1,
      };
      return { ...prev, merchantRules: [rule, ...prev.merchantRules] };
    });
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch, theme: 'dark' },
    }));
  };

  const loadDemoData = () => setState(createSeedState());
  const clearAllData = () => setState(createEmptyState());
  const importFullJson = (nextState: FinanceState) =>
    setState({ ...nextState, settings: { ...nextState.settings, theme: 'dark' } });

  const acceptReferralName = (friendName: string, startFresh: boolean) => {
    const clean = friendName.trim();
    if (!clean) return;
    const isolatedSyncId = makeFriendSyncId(clean);
    setState((prev) => {
      const base = startFresh ? createEmptyState() : prev;
      return {
        ...base,
        settings: {
          ...base.settings,
          syncId: isolatedSyncId,
          userName: clean,
          referredBy: pendingReferralBy || prev.settings.referredBy,
        },
      };
    });
    setPendingReferralBy(null);
  };

  const dismissReferralPrompt = () => setPendingReferralBy(null);

  return (
    <FinanceContext.Provider
      value={{
        state,
        saveStatus,
        storageMode,
        browserPersistent,
        lastSavedAt,
        security,
        isLocked,
        remoteLocked,
        unlockWithPasscode,
        enablePasscode,
        updateAutoLock,
        disablePasscode,
        lockNow,
        pendingReferralBy,
        acceptReferralName,
        dismissReferralPrompt,
        forceSaveNow,
        pullFromCloud,
        addTransaction,
        addTransactionsBulk,
        updateTransaction,
        deleteTransaction,
        deleteTransactionsBulk,
        bulkUpdateCategory,
        addAccount,
        updateAccount,
        deleteAccount,
        reconcileAccount,
        addCategory,
        updateCategory,
        deleteCategory,
        addRecurring,
        updateRecurring,
        toggleRecurring,
        executeRecurringNow,
        deleteRecurring,
        addGoal,
        contributeGoal,
        deleteGoal,
        addIOU,
        settleIOU,
        deleteIOU,
        learnMerchantRule,
        updateSettings,
        loadDemoData,
        clearAllData,
        importFullJson,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance() {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
