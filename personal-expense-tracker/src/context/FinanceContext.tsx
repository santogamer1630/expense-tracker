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
  WishlistItem,
} from '../types/finance';
import {
  changeAccountPassword,
  fetchAuthSession,
  logoutAllSessions,
  logoutSession,
  verifyEmailToken,
  type AuthEnvStatus,
  type AuthUser,
} from '../utils/authClient';
import {
  advanceRecurringPastDate,
  computeAccountAllTimeDelta,
  extractDayOfMonth,
} from '../utils/financeEngine';
import { generateId, toISODate } from '../utils/formatters';
import {
  clearUserBrowserCache,
  loadAuthenticatedState,
  persistAuthenticatedState,
  persistBrowserSync,
  requestPersistentBrowserStorage,
  type StorageMode,
} from '../utils/localDb';

export interface UrlAuthParams {
  verifyToken?: string;
  resetToken?: string;
  referralName?: string;
  referredBy?: string;
}

export function readUrlAuthParams(): UrlAuthParams {
  try {
    const params = new URLSearchParams(window.location.search);
    return {
      verifyToken: (params.get('verifyToken') || '').trim() || undefined,
      resetToken: (params.get('resetToken') || '').trim() || undefined,
      referralName: (params.get('name') || params.get('user') || '').trim() || undefined,
      referredBy: (params.get('ref') || params.get('invitedBy') || '').trim() || undefined,
    };
  } catch {
    return {};
  }
}

interface FinanceContextValue {
  state: FinanceState;
  authStatus: 'loading' | 'authenticated' | 'unauthenticated';
  authUser: AuthUser | null;
  authEnv: AuthEnvStatus | null;
  authNotice: string | null;
  completeAuthLogin: (user: AuthUser) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string; message?: string }>;
  saveStatus: 'saved' | 'saving';
  storageMode: StorageMode;
  browserPersistent: boolean;
  lastSavedAt: string;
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
  setAccountOpeningBalance: (accountId: string, openingBalance: number) => void;
  resetAccountLedger: (accountId: string, clearRecurring?: boolean) => void;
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
  addWishlistItem: (item: Omit<WishlistItem, 'id' | 'createdAt'>) => void;
  updateWishlistItem: (id: string, patch: Partial<WishlistItem>) => void;
  contributeWishlist: (id: string, amount: number) => void;
  purchaseWishlistItem: (id: string, actualPrice?: number, accountId?: string) => void;
  deleteWishlistItem: (id: string) => void;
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

function buildRecurringTransaction(rule: RecurringRule, dateIso: string): Transaction {
  return {
    id: generateId('tx'),
    type: rule.type,
    amount: rule.amount,
    date: dateIso,
    time: new Date().toTimeString().slice(0, 5),
    title: rule.title,
    merchant: rule.merchant || rule.title,
    categoryId: rule.type === 'transfer' ? 'cat_transfer' : rule.categoryId,
    accountId: rule.accountId,
    toAccountId: rule.type === 'transfer' ? rule.toAccountId : undefined,
    isRecurring: true,
    recurringId: rule.id,
    source: 'recurring',
    status: 'completed',
    createdAt: new Date().toISOString(),
  };
}

function applyDueRecurringRules(
  prev: FinanceState,
  todayIso = toISODate(new Date())
): { state: FinanceState; appliedCount: number } {
  let accounts = prev.accounts;
  const newTransactions: Transaction[] = [];
  let appliedCount = 0;
  let touchedRules = false;

  const nextRecurring = prev.recurring.map((rule) => {
    const day = rule.billingDay ?? extractDayOfMonth(rule.nextDueDate);
    if (!rule.active || !rule.autoLog || !rule.nextDueDate || rule.nextDueDate > todayIso) {
      return rule;
    }

    // Prevent duplicate logging if already logged today, but ensure due date stays ahead of today.
    if (rule.lastLoggedDate === todayIso) {
      touchedRules = true;
      return {
        ...rule,
        billingDay: day,
        nextDueDate: advanceRecurringPastDate(rule.nextDueDate, rule.frequency, todayIso, day),
      };
    }

    if (rule.type === 'transfer' && (!rule.toAccountId || rule.toAccountId === rule.accountId)) {
      return rule;
    }

    const tx = buildRecurringTransaction(rule, todayIso);
    accounts = applyTxToAccounts(accounts, tx, false);
    newTransactions.push(tx);
    appliedCount += 1;
    touchedRules = true;

    return {
      ...rule,
      billingDay: day,
      lastLoggedDate: todayIso,
      nextDueDate: advanceRecurringPastDate(rule.nextDueDate, rule.frequency, todayIso, day),
    };
  });

  if (appliedCount === 0 && !touchedRules) {
    return { state: prev, appliedCount: 0 };
  }

  return {
    appliedCount,
    state: {
      ...prev,
      accounts,
      transactions: [...newTransactions, ...prev.transactions],
      recurring: nextRecurring,
    },
  };
}

function normalizeLoadedState(raw: FinanceState | null, user: AuthUser): FinanceState {
  const defaults = createEmptyState();
  const base = raw || defaults;
  const cleanSettings = { ...(base.settings as unknown as Record<string, unknown>) };
  delete cleanSettings.geminiApiKey;

  const existingCategories = Array.isArray(base.categories) ? base.categories : defaults.categories;
  const existingCatIds = new Set(existingCategories.map((c) => c.id));
  const mergedCategories = [
    ...existingCategories,
    ...defaults.categories.filter((c) => !existingCatIds.has(c.id)),
  ];

  return {
    ...base,
    categories: mergedCategories,
    recurring: (Array.isArray(base.recurring) ? base.recurring : []).map((r) => ({
      ...r,
      billingDay: r.billingDay ?? extractDayOfMonth(r.nextDueDate),
    })),
    wishlist: Array.isArray(base.wishlist) ? base.wishlist : [],
    settings: {
      ...(cleanSettings as unknown as FinanceState['settings']),
      lowRunwayAlertMonths: base.settings.lowRunwayAlertMonths ?? 3,
      defaultDebitAccountId: base.settings.defaultDebitAccountId || base.accounts[0]?.id || 'acc_gpay',
      autoLearnMerchantRules: base.settings.autoLearnMerchantRules ?? true,
      theme: 'dark',
      userName: user.name || base.settings.userName || 'Santo',
      referredBy: user.referredBy || base.settings.referredBy,
    },
  };
}

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<FinanceState>(() => createEmptyState());
  const [authStatus, setAuthStatus] = useState<'loading' | 'authenticated' | 'unauthenticated'>('loading');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authEnv, setAuthEnv] = useState<AuthEnvStatus | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [storageMode, setStorageMode] = useState<StorageMode>('browser');
  const [browserPersistent, setBrowserPersistent] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  const hydratedForUserRef = useRef<string | null>(null);
  const lastSavedJsonRef = useRef<string>('');

  const hydrateUserLedger = async (user: AuthUser) => {
    const { state: loaded, mode, unauthorized } = await loadAuthenticatedState(user.id);
    if (unauthorized) {
      setAuthUser(null);
      setAuthStatus('unauthenticated');
      hydratedForUserRef.current = null;
      return;
    }

    const normalized = normalizeLoadedState(loaded, user);
    const { state: withAutoRecurring, appliedCount } = applyDueRecurringRules(normalized);
    lastSavedJsonRef.current = appliedCount > 0 ? JSON.stringify(normalized) : JSON.stringify(withAutoRecurring);
    persistBrowserSync(user.id, withAutoRecurring);
    setState(withAutoRecurring);
    setStorageMode(mode);
    hydratedForUserRef.current = user.id;

    if (!loaded || appliedCount > 0) {
      const saved = await persistAuthenticatedState(user.id, withAutoRecurring);
      if (!saved.unauthorized) {
        lastSavedJsonRef.current = JSON.stringify(withAutoRecurring);
      }
      setStorageMode(saved.mode);
    }
  };

  useEffect(() => {
    document.documentElement.classList.add('dark');
    let cancelled = false;
    requestPersistentBrowserStorage().then((ok) => {
      if (!cancelled) setBrowserPersistent(ok);
    });

    const bootstrap = async () => {
      const urlParams = readUrlAuthParams();

      // Handle email verification link automatically
      if (urlParams.verifyToken) {
        const verified = await verifyEmailToken(urlParams.verifyToken);
        if (cancelled) return;
        // Strip verifyToken from address bar
        window.history.replaceState({}, '', window.location.pathname);
        if (verified.ok && verified.data.user) {
          setAuthUser(verified.data.user);
          await hydrateUserLedger(verified.data.user);
          if (!cancelled) setAuthStatus('authenticated');
          return;
        } else {
          setAuthNotice(verified.data.error || 'Verification link is invalid or expired.');
        }
      }

      const me = await fetchAuthSession();
      if (cancelled) return;
      if (me.env) setAuthEnv(me.env);

      if (me.authenticated && me.user && !urlParams.resetToken) {
        setAuthUser(me.user);
        await hydrateUserLedger(me.user);
        if (!cancelled) setAuthStatus('authenticated');
      } else {
        setAuthUser(null);
        setAuthStatus('unauthenticated');
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Periodic session expiry check (every 60s)
  useEffect(() => {
    if (authStatus !== 'authenticated' || !authUser) return;
    const interval = window.setInterval(async () => {
      const me = await fetchAuthSession();
      if (!me.authenticated || !me.user) {
        hydratedForUserRef.current = null;
        lastSavedJsonRef.current = '';
        setAuthUser(null);
        setState(createEmptyState());
        setAuthStatus('unauthenticated');
        setAuthNotice('Your session has expired. Please sign in again.');
      } else {
        setAuthUser(me.user);
        setState((prev) => {
          const res = applyDueRecurringRules(prev, toISODate(new Date()));
          return res.appliedCount > 0 ? res.state : prev;
        });
      }
    }, 60 * 1000);
    return () => window.clearInterval(interval);
  }, [authStatus, authUser]);

  // Immediate browser persistence + debounced authenticated server sync
  useEffect(() => {
    if (authStatus !== 'authenticated' || !authUser) return;
    if (hydratedForUserRef.current !== authUser.id) return;

    const serialized = JSON.stringify(state);
    if (serialized === lastSavedJsonRef.current) return;

    const stamped: FinanceState = { ...state, lastModified: new Date().toISOString() };
    persistBrowserSync(authUser.id, stamped);

    const timer = window.setTimeout(async () => {
      setSaveStatus('saving');
      const res = await persistAuthenticatedState(authUser.id, stamped);
      if (res.unauthorized) {
        hydratedForUserRef.current = null;
        lastSavedJsonRef.current = '';
        setAuthUser(null);
        setState(createEmptyState());
        setAuthStatus('unauthenticated');
        setAuthNotice('Your session has expired. Please sign in again.');
        return;
      }
      lastSavedJsonRef.current = serialized;
      setStorageMode(res.mode);
      setSaveStatus('saved');
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [state, authStatus, authUser]);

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

  const completeAuthLogin = async (user: AuthUser) => {
    setAuthNotice(null);
    setAuthUser(user);
    await hydrateUserLedger(user);
    setAuthStatus('authenticated');
  };

  const logout = async () => {
    const prevUserId = authUser?.id;
    await logoutSession();
    if (prevUserId) await clearUserBrowserCache(prevUserId);
    hydratedForUserRef.current = null;
    lastSavedJsonRef.current = '';
    setAuthUser(null);
    setState(createEmptyState());
    setAuthStatus('unauthenticated');
  };

  const logoutAll = async () => {
    const prevUserId = authUser?.id;
    await logoutAllSessions();
    if (prevUserId) await clearUserBrowserCache(prevUserId);
    hydratedForUserRef.current = null;
    lastSavedJsonRef.current = '';
    setAuthUser(null);
    setState(createEmptyState());
    setAuthStatus('unauthenticated');
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    const res = await changeAccountPassword(currentPassword, newPassword);
    if (!res.ok) {
      return { ok: false, error: res.data.error || 'Password change failed.' };
    }
    if (res.data.user) {
      setAuthUser(res.data.user);
    }
    return { ok: true, message: res.data.message };
  };

  const forceSaveNow = async () => {
    if (!authUser) return;
    setSaveStatus('saving');
    const stamped: FinanceState = { ...state, lastModified: new Date().toISOString() };
    const res = await persistAuthenticatedState(authUser.id, stamped);
    if (res.unauthorized) {
      hydratedForUserRef.current = null;
      setAuthUser(null);
      setAuthStatus('unauthenticated');
      return;
    }
    lastSavedJsonRef.current = JSON.stringify(state);
    setStorageMode(res.mode);
    setSaveStatus('saved');
    setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  };

  const pullFromCloud = async (): Promise<boolean> => {
    if (!authUser) return false;
    const { state: loaded, mode, unauthorized } = await loadAuthenticatedState(authUser.id);
    if (unauthorized) {
      hydratedForUserRef.current = null;
      setAuthUser(null);
      setAuthStatus('unauthenticated');
      return false;
    }
    setStorageMode(mode);
    if (loaded) {
      const normalized = normalizeLoadedState(loaded, authUser);
      lastSavedJsonRef.current = JSON.stringify(normalized);
      persistBrowserSync(authUser.id, normalized);
      setState(normalized);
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
      openingBalance: acc.openingBalance ?? acc.balance,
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
        recurring: prev.recurring.filter((r) => r.accountId !== accountId && r.toAccountId !== accountId),
      };
    });
  };

  const setAccountOpeningBalance = (accountId: string, openingBalance: number) => {
    if (!Number.isFinite(openingBalance)) return;
    setState((prev) => {
      const netDelta = computeAccountAllTimeDelta(prev.transactions, accountId);
      const nextBalance = openingBalance + netDelta;
      return {
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId
            ? {
                ...a,
                openingBalance,
                balance: nextBalance,
                updatedAt: toISODate(new Date()),
              }
            : a
        ),
      };
    });
  };

  const resetAccountLedger = (accountId: string, clearRecurring = false) => {
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === accountId
          ? {
              ...a,
              balance: 0,
              openingBalance: 0,
              updatedAt: toISODate(new Date()),
            }
          : a
      ),
      transactions: prev.transactions.filter(
        (t) => t.accountId !== accountId && t.toAccountId !== accountId
      ),
      recurring: clearRecurring
        ? prev.recurring.filter((r) => r.accountId !== accountId && r.toAccountId !== accountId)
        : prev.recurring,
    }));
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
    const billingDay = rule.billingDay ?? extractDayOfMonth(rule.nextDueDate);
    setState((prev) => ({
      ...prev,
      recurring: [
        ...prev.recurring,
        {
          ...rule,
          id: generateId('rec'),
          billingDay,
          categoryId: rule.type === 'transfer' ? 'cat_transfer' : rule.categoryId,
          toAccountId: rule.type === 'transfer' ? rule.toAccountId : undefined,
        },
      ],
    }));
  };

  const updateRecurring = (id: string, patch: Partial<RecurringRule>) => {
    setState((prev) => ({
      ...prev,
      recurring: prev.recurring.map((r) => {
        if (r.id !== id) return r;
        const merged = { ...r, ...patch };
        return {
          ...merged,
          billingDay: merged.billingDay ?? extractDayOfMonth(merged.nextDueDate),
          categoryId: merged.type === 'transfer' ? 'cat_transfer' : merged.categoryId,
          toAccountId: merged.type === 'transfer' ? merged.toAccountId : undefined,
        };
      }),
    }));
  };

  const toggleRecurring = (id: string) => {
    setState((prev) => ({
      ...prev,
      recurring: prev.recurring.map((r) => (r.id === id ? { ...r, active: !r.active } : r)),
    }));
  };

  const executeRecurringNow = (id: string) => {
    const todayIso = toISODate(new Date());
    setState((prev) => {
      const rule = prev.recurring.find((r) => r.id === id);
      if (!rule) return prev;
      if (rule.type === 'transfer' && (!rule.toAccountId || rule.toAccountId === rule.accountId)) {
        return prev;
      }
      const day = rule.billingDay ?? extractDayOfMonth(rule.nextDueDate);
      const tx = buildRecurringTransaction(rule, todayIso);
      return {
        ...prev,
        accounts: applyTxToAccounts(prev.accounts, tx, false),
        transactions: [tx, ...prev.transactions],
        recurring: prev.recurring.map((r) =>
          r.id === id
            ? {
                ...r,
                billingDay: day,
                lastLoggedDate: todayIso,
                nextDueDate: advanceRecurringPastDate(r.nextDueDate, r.frequency, todayIso, day),
              }
            : r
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

  const addWishlistItem = (item: Omit<WishlistItem, 'id' | 'createdAt'>) => {
    const cleanPrice = Number.isFinite(item.estimatedPrice) ? Math.max(0, item.estimatedPrice) : 0;
    const cleanSaved = Number.isFinite(item.savedAmount) ? Math.max(0, item.savedAmount) : 0;
    const derivedStatus =
      item.status === 'purchased'
        ? 'purchased'
        : cleanSaved >= cleanPrice && cleanPrice > 0
          ? 'ready'
          : cleanSaved > 0
            ? 'saving'
            : item.status || 'planning';
    const nextItem: WishlistItem = {
      ...item,
      id: generateId('wish'),
      name: item.name.trim().slice(0, 80),
      category: item.category.trim().slice(0, 40) || 'Other',
      estimatedPrice: cleanPrice,
      savedAmount: cleanSaved,
      status: derivedStatus,
      createdAt: toISODate(new Date()),
    };
    setState((prev) => ({
      ...prev,
      wishlist: [nextItem, ...(prev.wishlist || [])],
    }));
  };

  const updateWishlistItem = (id: string, patch: Partial<WishlistItem>) => {
    setState((prev) => ({
      ...prev,
      wishlist: (prev.wishlist || []).map((w) => {
        if (w.id !== id) return w;
        const merged = { ...w, ...patch };
        if (merged.status !== 'purchased') {
          if (merged.savedAmount >= merged.estimatedPrice && merged.estimatedPrice > 0) {
            merged.status = 'ready';
          } else if (merged.savedAmount > 0) {
            merged.status = 'saving';
          } else {
            merged.status = 'planning';
          }
        }
        return merged;
      }),
    }));
  };

  const contributeWishlist = (id: string, amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    setState((prev) => ({
      ...prev,
      wishlist: (prev.wishlist || []).map((w) => {
        if (w.id !== id || w.status === 'purchased') return w;
        const nextSaved = Math.max(0, w.savedAmount + amount);
        const nextStatus =
          nextSaved >= w.estimatedPrice && w.estimatedPrice > 0 ? 'ready' : nextSaved > 0 ? 'saving' : w.status;
        return { ...w, savedAmount: nextSaved, status: nextStatus };
      }),
    }));
  };

  const purchaseWishlistItem = (id: string, actualPrice?: number, overrideAccountId?: string) => {
    setState((prev) => {
      const target = (prev.wishlist || []).find((w) => w.id === id);
      if (!target || target.status === 'purchased') return prev;
      const spendAmount =
        actualPrice && Number.isFinite(actualPrice) && actualPrice > 0 ? actualPrice : target.estimatedPrice;
      const accId = overrideAccountId || target.accountId || prev.accounts[0]?.id || 'acc_gpay';
      const debitCat =
        prev.categories.find((c) => c.id === 'cat_shopping')?.id ||
        prev.categories.find((c) => c.type === 'debit')?.id ||
        'cat_shopping';

      let nextAccounts = prev.accounts;
      let nextTxs = prev.transactions;
      if (spendAmount > 0) {
        const tx: Transaction = {
          id: generateId('tx'),
          type: 'debit',
          amount: spendAmount,
          date: toISODate(new Date()),
          time: new Date().toTimeString().slice(0, 5),
          title: `Wishlist Purchased: ${target.name}`,
          merchant: target.category,
          categoryId: debitCat,
          accountId: accId,
          notes: target.notes || 'Purchased from Wishlist plan',
          status: 'completed',
          createdAt: new Date().toISOString(),
        };
        nextAccounts = applyTxToAccounts(prev.accounts, tx, false);
        nextTxs = [tx, ...prev.transactions];
      }

      return {
        ...prev,
        accounts: nextAccounts,
        transactions: nextTxs,
        wishlist: (prev.wishlist || []).map((w) =>
          w.id === id
            ? {
                ...w,
                status: 'purchased',
                estimatedPrice: spendAmount,
                accountId: accId,
                purchasedAt: toISODate(new Date()),
              }
            : w
        ),
      };
    });
  };

  const deleteWishlistItem = (id: string) => {
    setState((prev) => ({
      ...prev,
      wishlist: (prev.wishlist || []).filter((w) => w.id !== id),
    }));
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
  const clearAllData = () => {
    const clean = createEmptyState();
    if (authUser) {
      clean.settings.userName = authUser.name;
      clean.settings.referredBy = authUser.referredBy;
    }
    setState(clean);
  };
  const importFullJson = (nextState: FinanceState) =>
    setState({ ...nextState, settings: { ...nextState.settings, theme: 'dark' } });

  return (
    <FinanceContext.Provider
      value={{
        state,
        authStatus,
        authUser,
        authEnv,
        authNotice,
        completeAuthLogin,
        logout,
        logoutAll,
        changePassword,
        saveStatus,
        storageMode,
        browserPersistent,
        lastSavedAt,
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
        setAccountOpeningBalance,
        resetAccountLedger,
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
        addWishlistItem,
        updateWishlistItem,
        contributeWishlist,
        purchaseWishlistItem,
        deleteWishlistItem,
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
