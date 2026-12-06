import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Bot,
  Camera,
  Flame,
  Plus,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { NavTab, Transaction, TransactionType } from '../types/finance';
import {
  computeBalances,
  computeHealthScore,
  computeMonthStats,
  computeRunway,
  computeSafeToSpend,
  generateCfoInsights,
} from '../utils/financeEngine';
import { formatCurrency, formatDateLabel } from '../utils/formatters';

interface DashboardViewProps {
  onNavigate: (tab: NavTab) => void;
  onQuickAdd: (type: TransactionType) => void;
  onEditTx: (tx: Transaction) => void;
}

export function DashboardView({ onNavigate, onQuickAdd, onEditTx }: DashboardViewProps) {
  const { state } = useFinance();
  const { currency, privacyMode } = state.settings;

  const balances = computeBalances(state.accounts);
  const monthStats = computeMonthStats(state.transactions);
  const safe = computeSafeToSpend(state);
  const runway = computeRunway(state);
  const health = computeHealthScore(state);
  const insights = generateCfoInsights(state);

  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const accMap = new Map(state.accounts.map((a) => [a.id, a]));
  const recentTxs = state.transactions.slice(0, 8);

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
            onClick={() => onQuickAdd('debit')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-xs font-semibold transition"
          >
            <ArrowUpRight className="w-3.5 h-3.5" /> Add Debit
          </button>
          <button
            onClick={() => onQuickAdd('credit')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 text-xs font-semibold transition"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" /> Add Credit
          </button>
          <button
            onClick={() => onQuickAdd('transfer')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" /> Transfer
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

      {/* Executive Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div
          onClick={() => onNavigate('cdb')}
          className="col-span-2 lg:col-span-1 rounded-2xl bg-zinc-950/90 border border-zinc-800 hover:border-zinc-500/40 p-4 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
            <span>Total Balance</span>
            <TrendingUp className="w-4 h-4 text-zinc-300" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-white">
            {formatCurrency(balances.totalBalance, currency, privacyMode)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            Invested: {formatCurrency(balances.investments, currency, privacyMode, { compact: true })}
          </div>
        </div>

        <div
          onClick={() => onNavigate('cdb')}
          className="rounded-2xl bg-zinc-950/90 border border-zinc-800 hover:border-emerald-500/40 p-4 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
            <span>Month Credit</span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-lg sm:text-xl font-bold text-emerald-400">
            +{formatCurrency(monthStats.credit, currency, privacyMode)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            Savings Rate: {monthStats.savingsRate.toFixed(0)}%
          </div>
        </div>

        <div
          onClick={() => onNavigate('cdb')}
          className="rounded-2xl bg-zinc-950/90 border border-zinc-800 hover:border-rose-500/40 p-4 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
            <span>Month Debit</span>
            <ArrowUpRight className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-lg sm:text-xl font-bold text-rose-400">
            -{formatCurrency(monthStats.debit, currency, privacyMode)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            Burn: {formatCurrency(runway.avgMonthlyTotalBurn, currency, privacyMode, { compact: true })}/mo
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
            {formatCurrency(safe.safeToSpend, currency, privacyMode)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            Reserves {formatCurrency(safe.upcomingBillsThisMonth, currency, privacyMode, { compact: true })} bills
          </div>
        </div>

        <div
          onClick={() => onNavigate('forecasting')}
          className="col-span-2 lg:col-span-1 rounded-2xl bg-zinc-950/90 border border-zinc-800 hover:border-zinc-600 p-4 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
            <span>Cash Runway</span>
            <Flame className="w-4 h-4 text-zinc-300" />
          </div>
          <div className="text-lg sm:text-xl font-bold text-zinc-200">
            {runway.liquidRunwayMonths} months
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            Essential-only: {runway.essentialRunwayMonths} mo
          </div>
        </div>
      </div>

      {/* Multi-Account Horizontal Strip */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-zinc-300" /> Accounts Snapshot
          </h3>
          <button
            onClick={() => onNavigate('accounts')}
            className="text-xs text-zinc-300 hover:text-white font-medium"
          >
            Manage Accounts →
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {state.accounts.map((acc) => (
            <div
              key={acc.id}
              onClick={() => onNavigate('accounts')}
              className="rounded-xl bg-zinc-950/80 border border-zinc-800 hover:border-zinc-800 p-3.5 cursor-pointer transition"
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
          ))}
        </div>
      </div>

      {/* Clean Data Split: Recent Transactions + AI CFO Brief & Upcoming Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">Recent Transactions</h3>
            <div className="flex items-center gap-3">
              <button
                onClick={() => onQuickAdd('debit')}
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
