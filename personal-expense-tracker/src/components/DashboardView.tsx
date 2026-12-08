import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Bot,
  Camera,
  Check,
  Edit3,
  Flame,
  Heart,
  Plus,
  ShieldCheck,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { NavTab, Transaction, TransactionType } from '../types/finance';
import {
  computeAccountPeriodMetrics,
  computeBalances,
  computeHealthScore,
  computeMonthStats,
  computeRunway,
  computeSafeToSpend,
  generateCfoInsights,
} from '../utils/financeEngine';
import { formatCurrency, formatDateLabel, getCurrentMonthKey } from '../utils/formatters';

interface DashboardViewProps {
  onNavigate: (tab: NavTab) => void;
  onQuickAdd: (type: TransactionType, accountId?: string) => void;
  onEditTx: (tx: Transaction) => void;
}

export function DashboardView({ onNavigate, onQuickAdd, onEditTx }: DashboardViewProps) {
  const { state, updateSettings, reconcileAccount } = useFinance();
  const { currency, privacyMode } = state.settings;

  const [editingBalance, setEditingBalance] = useState(false);
  const [balanceInput, setBalanceInput] = useState('');

  const selectedAccountId =
    state.settings.selectedDashboardAccountId &&
    state.accounts.some((a) => a.id === state.settings.selectedDashboardAccountId)
      ? state.settings.selectedDashboardAccountId
      : 'ALL';

  const selectedAccount =
    selectedAccountId === 'ALL' ? null : state.accounts.find((a) => a.id === selectedAccountId) || null;

  const setSelectedAccount = (id: string) => {
    setEditingBalance(false);
    updateSettings({ selectedDashboardAccountId: id });
  };

  const currentMonth = getCurrentMonthKey();
  const balances = computeBalances(state.accounts);
  const monthStats = computeMonthStats(state.transactions, currentMonth);
  const selectedMetrics = selectedAccount
    ? computeAccountPeriodMetrics(state.transactions, selectedAccount.id, currentMonth)
    : null;

  const safe = computeSafeToSpend(state);
  const accountUpcomingBills = selectedAccount
    ? state.recurring
        .filter(
          (r) =>
            r.active &&
            r.type === 'debit' &&
            r.accountId === selectedAccount.id &&
            r.nextDueDate.startsWith(currentMonth)
        )
        .reduce((s, r) => s + r.amount, 0)
    : safe.upcomingBillsThisMonth;

  const displayedBalance = selectedAccount ? selectedAccount.balance : balances.totalBalance;
  const displayedCredit = selectedMetrics ? selectedMetrics.totalCredit : monthStats.credit;
  const displayedDebit = selectedMetrics ? selectedMetrics.totalDebit : monthStats.debit;
  const displayedSafeToSpend = selectedAccount
    ? selectedAccount.balance - accountUpcomingBills
    : safe.safeToSpend;

  const runway = computeRunway(state);
  const health = computeHealthScore(state);
  const insights = generateCfoInsights(state);

  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const accMap = new Map(state.accounts.map((a) => [a.id, a]));
  const scopedTxs = selectedAccount
    ? state.transactions.filter(
        (t) =>
          t.accountId === selectedAccount.id ||
          (t.type === 'transfer' && t.toAccountId === selectedAccount.id)
      )
    : state.transactions;
  const recentTxs = scopedTxs.slice(0, 8);

  const activeWishlist = (state.wishlist || []).filter((w) => w.status !== 'purchased');
  const wishlistTotalNeeded = activeWishlist.reduce(
    (s, w) => s + Math.max(0, w.estimatedPrice - w.savedAmount),
    0
  );

  const quickAccountArg = selectedAccount ? selectedAccount.id : undefined;

  const handleSaveInlineBalance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    const val = parseFloat(balanceInput);
    if (!Number.isFinite(val)) return;
    reconcileAccount(selectedAccount.id, val);
    setEditingBalance(false);
  };

  return (
    <div className="space-y-6">
      {/* Hero Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-zinc-950/70 via-zinc-950 to-zinc-950 border border-zinc-800 rounded-2xl p-4 sm:p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-200 mb-1">
            <span className="flex items-center gap-1.5">
              <Bot className="w-4 h-4" /> AI CFO Health Score: {health.total}/100 ({health.grade})
            </span>
            {state.settings.referredBy && (
              <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-300">
                Referred by {state.settings.referredBy}
              </span>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white">
            Welcome back, {state.settings.userName}
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">{health.label}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onQuickAdd('debit', quickAccountArg)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-xs font-semibold transition"
          >
            <ArrowUpRight className="w-3.5 h-3.5" /> Add Debit
          </button>
          <button
            onClick={() => onQuickAdd('credit', quickAccountArg)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 text-xs font-semibold transition"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" /> Add Credit
          </button>
          <button
            onClick={() => onQuickAdd('transfer', quickAccountArg)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" /> Transfer
          </button>
          <button
            onClick={() => onNavigate('wishlist')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition"
          >
            <Heart className="w-3.5 h-3.5 text-pink-400" /> Wishlist ({activeWishlist.length})
          </button>
          <button
            onClick={() => onNavigate('analytics')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition"
          >
            <BarChart3 className="w-3.5 h-3.5" /> Charts
          </button>
          <button
            onClick={() => onNavigate('scanner')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-xs shadow-lg shadow-black/40 transition"
          >
            <Camera className="w-3.5 h-3.5" /> Scan Bill
          </button>
        </div>
      </div>

      {/* Account Balance Switcher Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-zinc-950/80 border border-zinc-800 rounded-2xl p-3 sm:px-4">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold mr-1">
            Balance View:
          </span>
          <button
            type="button"
            onClick={() => setSelectedAccount('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
              selectedAccountId === 'ALL'
                ? 'bg-zinc-200 text-black font-bold'
                : 'bg-black border border-zinc-800 text-zinc-300 hover:border-zinc-600'
            }`}
          >
            All Accounts Combined
          </button>
          {state.accounts.map((acc) => {
            const active = selectedAccountId === acc.id;
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => setSelectedAccount(acc.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition ${
                  active
                    ? 'bg-zinc-200 text-black font-bold'
                    : 'bg-black border border-zinc-800 text-zinc-300 hover:border-zinc-600'
                }`}
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: acc.color }} />
                <span>{acc.name}</span>
              </button>
            );
          })}
        </div>

        <select
          aria-label="Switch dashboard account balance"
          value={selectedAccountId}
          onChange={(e) => setSelectedAccount(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white shrink-0"
        >
          <option value="ALL">All Accounts Combined</option>
          {state.accounts.map((acc) => (
            <option key={acc.id} value={acc.id}>
              {acc.name} ({formatCurrency(acc.balance, currency, privacyMode)})
            </option>
          ))}
        </select>
      </div>

      {/* Executive Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="col-span-2 lg:col-span-1 rounded-2xl bg-zinc-950/90 border border-zinc-800 hover:border-zinc-500/40 p-4 transition">
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-2 gap-1">
            <span className="truncate font-medium">
              {selectedAccount ? `${selectedAccount.name}` : 'Total Balance'}
            </span>
            {selectedAccount ? (
              <button
                type="button"
                onClick={() => {
                  setBalanceInput(String(selectedAccount.balance));
                  setEditingBalance(!editingBalance);
                }}
                className="p-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300"
                title="Change this account's balance"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            ) : (
              <TrendingUp className="w-4 h-4 text-zinc-300 shrink-0" />
            )}
          </div>

          {!editingBalance ? (
            <>
              <div
                onClick={() => onNavigate('cdb')}
                className={`text-xl sm:text-2xl font-bold cursor-pointer ${
                  displayedBalance < 0 ? 'text-rose-400' : 'text-white'
                }`}
              >
                {formatCurrency(displayedBalance, currency, privacyMode)}
              </div>
              <div className="text-[11px] text-zinc-400 mt-1 truncate">
                {selectedAccount
                  ? `${selectedAccount.type.toUpperCase()} • Tap pencil to adjust`
                  : `Invested: ${formatCurrency(balances.investments, currency, privacyMode, { compact: true })}`}
              </div>
            </>
          ) : (
            <form onSubmit={handleSaveInlineBalance} className="space-y-1.5">
              <input
                type="number"
                step="0.01"
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-600 text-sm text-white font-bold"
                autoFocus
              />
              <div className="flex gap-1.5">
                <button
                  type="submit"
                  className="flex-1 py-1 rounded-lg bg-zinc-200 hover:bg-white text-black text-[11px] font-bold flex items-center justify-center gap-1"
                >
                  <Check className="w-3 h-3" /> Update
                </button>
                <button
                  type="button"
                  onClick={() => setEditingBalance(false)}
                  className="px-2 py-1 rounded-lg bg-zinc-900 text-zinc-300 text-[11px]"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </form>
          )}
        </div>

        <div
          onClick={() => onNavigate('cdb')}
          className="rounded-2xl bg-zinc-950/90 border border-zinc-800 hover:border-emerald-500/40 p-4 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
            <span className="truncate">
              {selectedAccount ? 'Account Credit' : 'Month Credit'}
            </span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <div className="text-lg sm:text-xl font-bold text-emerald-400">
            +{formatCurrency(displayedCredit, currency, privacyMode)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1 truncate">
            {selectedMetrics
              ? `${selectedMetrics.credits.length} credits${
                  selectedMetrics.transferIn > 0
                    ? ` (+${formatCurrency(selectedMetrics.transferIn, currency, privacyMode, { compact: true })} in)`
                    : ''
                }`
              : `Savings Rate: ${monthStats.savingsRate.toFixed(0)}%`}
          </div>
        </div>

        <div
          onClick={() => onNavigate('cdb')}
          className="rounded-2xl bg-zinc-950/90 border border-zinc-800 hover:border-rose-500/40 p-4 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
            <span className="truncate">
              {selectedAccount ? 'Account Debit' : 'Month Debit'}
            </span>
            <ArrowUpRight className="w-4 h-4 text-rose-400 shrink-0" />
          </div>
          <div className="text-lg sm:text-xl font-bold text-rose-400">
            -{formatCurrency(displayedDebit, currency, privacyMode)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1 truncate">
            {selectedMetrics
              ? `${selectedMetrics.debits.length} debits${
                  selectedMetrics.transferOut > 0
                    ? ` (+${formatCurrency(selectedMetrics.transferOut, currency, privacyMode, { compact: true })} out)`
                    : ''
                }`
              : `Burn: ${formatCurrency(runway.avgMonthlyTotalBurn, currency, privacyMode, { compact: true })}/mo`}
          </div>
        </div>

        <div
          onClick={() => onNavigate('accounts')}
          className="rounded-2xl bg-zinc-950/90 border border-zinc-800 hover:border-zinc-700 p-4 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
            <span>Safe-to-Spend</span>
            <ShieldCheck className="w-4 h-4 text-zinc-300" />
          </div>
          <div className="text-lg sm:text-xl font-bold text-zinc-200">
            {formatCurrency(displayedSafeToSpend, currency, privacyMode)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1 truncate">
            Reserves {formatCurrency(accountUpcomingBills, currency, privacyMode, { compact: true })} bills
          </div>
        </div>

        <div
          onClick={() => onNavigate(selectedAccount ? 'wishlist' : 'forecasting')}
          className="col-span-2 lg:col-span-1 rounded-2xl bg-zinc-950/90 border border-zinc-800 hover:border-zinc-600 p-4 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
            <span>{selectedAccount ? 'Wishlist Plan' : 'Cash Runway'}</span>
            {selectedAccount ? (
              <Heart className="w-4 h-4 text-pink-400" />
            ) : (
              <Flame className="w-4 h-4 text-zinc-300" />
            )}
          </div>
          <div className="text-lg sm:text-xl font-bold text-zinc-200">
            {selectedAccount
              ? `${activeWishlist.length} items`
              : `${runway.liquidRunwayMonths} months`}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1 truncate">
            {selectedAccount
              ? `Need ${formatCurrency(wishlistTotalNeeded, currency, privacyMode, { compact: true })}`
              : `Essential-only: ${runway.essentialRunwayMonths} mo`}
          </div>
        </div>
      </div>

      {/* Multi-Account Horizontal Strip */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-zinc-300" /> Accounts Snapshot
            <span className="text-[11px] font-normal text-zinc-500">
              (Click any account to switch dashboard balance view)
            </span>
          </h3>
          <button
            onClick={() => onNavigate('accounts')}
            className="text-xs text-zinc-300 hover:text-white font-medium"
          >
            Manage Accounts →
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {state.accounts.map((acc) => {
            const isSelected = selectedAccountId === acc.id;
            return (
              <div
                key={acc.id}
                onClick={() => setSelectedAccount(isSelected ? 'ALL' : acc.id)}
                className={`rounded-xl p-3.5 cursor-pointer transition border ${
                  isSelected
                    ? 'bg-zinc-900 border-zinc-300 ring-1 ring-zinc-300/40'
                    : 'bg-zinc-950/80 border-zinc-800 hover:border-zinc-600'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-300">
                    {acc.type}
                  </span>
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: acc.color }} />
                </div>
                <div className="text-xs text-zinc-400 truncate">{acc.name}</div>
                <div className={`text-base font-bold mt-0.5 ${acc.balance < 0 ? 'text-rose-400' : 'text-white'}`}>
                  {formatCurrency(acc.balance, currency, privacyMode)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Clean Data Split: Recent Transactions + AI CFO Brief & Upcoming Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">
              Recent Transactions{selectedAccount ? ` — ${selectedAccount.name}` : ''}
            </h3>
            <div className="flex items-center gap-3">
              <button
                onClick={() => onQuickAdd('debit', quickAccountArg)}
                className="inline-flex items-center gap-1 text-xs bg-zinc-900 hover:bg-zinc-800 text-zinc-200 px-2.5 py-1 rounded-lg border border-zinc-800"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
              <button
                onClick={() => onNavigate('transactions')}
                className="text-xs text-zinc-300 hover:text-white font-medium"
              >
                Full History →
              </button>
            </div>
          </div>

          <div className="divide-y divide-zinc-800/80">
            {recentTxs.length === 0 && (
              <p className="text-xs text-zinc-500 py-8 text-center">
                No transactions recorded for {selectedAccount ? selectedAccount.name : 'your accounts'} yet.
              </p>
            )}
            {recentTxs.map((tx) => {
              const cat = catMap.get(tx.categoryId);
              const acc = accMap.get(tx.accountId);
              return (
                <div
                  key={tx.id}
                  onClick={() => onEditTx(tx)}
                  className="flex items-center justify-between py-3 gap-3 cursor-pointer hover:bg-zinc-900/40 -mx-2 px-2 rounded-xl transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-zinc-900 flex items-center justify-center text-lg shrink-0">
                      {cat?.icon || '💳'}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">{tx.title}</div>
                      <div className="text-xs text-zinc-400 flex items-center gap-1.5 truncate">
                        <span>{formatDateLabel(tx.date)}</span>
                        <span>•</span>
                        <span>{acc?.name || 'Account'}</span>
                        {cat && (
                          <>
                            <span>•</span>
                            <span className="truncate">{cat.name}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`text-sm font-bold shrink-0 ${
                      tx.type === 'credit'
                        ? 'text-emerald-400'
                        : tx.type === 'transfer'
                          ? 'text-zinc-200'
                          : 'text-rose-400'
                    }`}
                  >
                    {tx.type === 'credit' ? '+' : tx.type === 'transfer' ? '⇄ ' : '-'}
                    {formatCurrency(tx.amount, currency, privacyMode)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Bot className="w-4 h-4 text-zinc-300" /> AI CFO Brief
              </h3>
              <button
                onClick={() => onNavigate('cfo')}
                className="text-xs text-zinc-300 hover:text-white font-medium"
              >
                Open Recommendations →
              </button>
            </div>
            <div className="space-y-2.5">
              {insights.slice(0, 3).map((ins) => (
                <div
                  key={ins.id}
                  className="p-3 rounded-xl bg-black/80 border border-zinc-800/80 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-zinc-100">
                    <span>{ins.title}</span>
                    {ins.metric && (
                      <span className="px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-200 shrink-0">
                        {ins.metric}
                      </span>
                    )}
                  </div>
                  <p className="text-zinc-400 mt-1 leading-relaxed">{ins.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">Upcoming Recurring Bills</h3>
              <button
                onClick={() => onNavigate('recurring')}
                className="text-xs text-zinc-300 hover:text-white font-medium"
              >
                View All →
              </button>
            </div>
            {safe.upcomingItems.length === 0 ? (
              <p className="text-xs text-zinc-400">No upcoming bills in the next 30 days.</p>
            ) : (
              <div className="space-y-2">
                {safe.upcomingItems.slice(0, 4).map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between py-2 border-b border-zinc-800/70 last:border-0 text-xs"
                  >
                    <div>
                      <div className="font-medium text-zinc-200">{r.title}</div>
                      <div className="text-zinc-400">Due {formatDateLabel(r.nextDueDate)}</div>
                    </div>
                    <div className="font-semibold text-rose-300">
                      -{formatCurrency(r.amount, currency, privacyMode)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
