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

interface FinanceContextValue {
  state: FinanceState;
  saveStatus: 'saved' | 'saving';
  storageMode: StorageMode;
  browserPersistent: boolean;
  lastSavedAt: string;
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

function getInitialSyncState(): FinanceState {
  const ls = loadFromLocalStorageSync();
  const base = ls ? { ...ls, settings: { ...ls.settings, theme: 'dark' as const } } : createEmptyState();
  const migratedName = base.settings.userName === 'Alex' ? 'Santo' : base.settings.userName;
  const { name, ref } = readReferralFromUrl();
  return {
    ...base,
    settings: {
      ...base.settings,
      lowRunwayAlertMonths: base.settings.lowRunwayAlertMonths ?? 3,
      defaultDebitAccountId: base.settings.defaultDebitAccountId || base.accounts[0]?.id || 'acc_gpay',
      autoLearnMerchantRules: base.settings.autoLearnMerchantRules ?? true,
      userName: name || migratedName,
      referredBy: ref || base.settings.referredBy,
    },
  };
}

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<FinanceState>(getInitialSyncState);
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
    loadBestSavedState(initialSyncId).then(({ state: loaded, mode }) => {
      if (cancelled) return;
      setStorageMode(mode);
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

  // Immediate browser persistence + debounced remote/disk sync
  useEffect(() => {
    if (!hydratedRef.current) return;
    const stamped: FinanceState = { ...state, lastModified: new Date().toISOString() };
    const serialized = JSON.stringify(state);
    if (serialized === lastSavedJsonRef.current) return;

    // Immediate zero-loss browser write (localStorage + IndexedDB)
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
  }, [state]);

  // Warn only if a remote save is actively mid-flight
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
    const { state: loaded, mode } = await loadBestSavedState(syncId);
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
    setState((prev) => {
      const base = startFresh ? createEmptyState() : prev;
      return {
        ...base,
        settings: {
          ...base.settings,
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
