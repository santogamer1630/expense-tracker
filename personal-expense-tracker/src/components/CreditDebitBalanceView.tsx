import { useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Plus, Scale, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { Transaction, TransactionType } from '../types/finance';
import {
  computeBalancesAsOf,
  computeMonthStats,
  computeSafeToSpend,
} from '../utils/financeEngine';
import { formatCurrency, formatDateLabel, getCurrentMonthKey, toISODate } from '../utils/formatters';

const YEARS_2020_2030 = [2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];
const MONTHS = [
  { val: 'ALL', label: 'Full Year (All 12 Months)' },
  { val: '01', label: 'January' },
  { val: '02', label: 'February' },
  { val: '03', label: 'March' },
  { val: '04', label: 'April' },
  { val: '05', label: 'May' },
  { val: '06', label: 'June' },
  { val: '07', label: 'July' },
  { val: '08', label: 'August' },
  { val: '09', label: 'September' },
  { val: '10', label: 'October' },
  { val: '11', label: 'November' },
  { val: '12', label: 'December' },
];

function getPeriodEndDate(selectedYear: string, selectedMonth: string): string {
  const today = toISODate(new Date());
  const currentMonth = today.slice(0, 7);

  if (selectedYear === 'ALL') return '2030-12-31';
  if (selectedMonth === 'ALL') {
    return selectedYear === today.slice(0, 4) ? today : `${selectedYear}-12-31`;
  }

  const ym = `${selectedYear}-${selectedMonth}`;
  if (ym === currentMonth) return today;
  const lastDay = new Date(Number(selectedYear), Number(selectedMonth), 0).getDate();
  return `${ym}-${String(lastDay).padStart(2, '0')}`;
}

export function CreditDebitBalanceView({
  onQuickAdd,
  onEditTx,
}: {
  onQuickAdd: (type: TransactionType) => void;
  onEditTx: (tx: Transaction) => void;
}) {
  const { state, deleteTransaction } = useFinance();
  const { currency, privacyMode } = state.settings;
  const currentKey = getCurrentMonthKey();

  const [selectedYear, setSelectedYear] = useState<string>(() => currentKey.slice(0, 4));
  const [selectedMonth, setSelectedMonth] = useState<string>(() => currentKey.slice(5, 7));
  const [mobileSection, setMobileSection] = useState<'credit' | 'debit' | 'balance'>('credit');

  const filterPrefix =
    selectedYear === 'ALL'
      ? ''
      : selectedMonth === 'ALL'
        ? `${selectedYear}-`
        : `${selectedYear}-${selectedMonth}`;

  const periodLabel =
    selectedYear === 'ALL'
      ? '2020–2030'
      : selectedMonth === 'ALL'
        ? `Year ${selectedYear}`
        : `${selectedYear}-${selectedMonth}`;

  const periodStats = computeMonthStats(state.transactions, filterPrefix);
  const periodEndDate = getPeriodEndDate(selectedYear, selectedMonth);
  const periodBalances = computeBalancesAsOf(state, periodEndDate);
  const safe = computeSafeToSpend(state);
  const periodSafeToSpend = periodBalances.liquidCash - safe.upcomingBillsThisMonth;

  const periodTxs = filterPrefix
    ? state.transactions.filter((t) => t.date.startsWith(filterPrefix))
    : state.transactions.filter((t) => t.date >= '2020-01-01' && t.date <= '2030-12-31');

  const credits = periodTxs.filter((t) => t.type === 'credit');
  const debits = periodTxs.filter((t) => t.type === 'debit');
  const transfers = periodTxs.filter((t) => t.type === 'transfer');

  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const accMap = new Map(state.accounts.map((a) => [a.id, a]));

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Credit, Debit & Balance Ledger</h2>
          <p className="text-xs text-zinc-400">
            Select any Year/Month (2020–2030) — Credits, Debits, and Balances all update for that period
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
          >
            <option value="ALL">All Years (2020–2030)</option>
            {YEARS_2020_2030.map((yr) => (
              <option key={yr} value={String(yr)}>
                Year {yr}
              </option>
            ))}
          </select>

          {selectedYear !== 'ALL' && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
            >
              {MONTHS.map((m) => (
                <option key={m.val} value={m.val}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Mobile Tab Switcher */}
      <div className="grid grid-cols-3 gap-2 lg:hidden p-1 rounded-xl bg-zinc-950 border border-zinc-800">
        {(['credit', 'debit', 'balance'] as const).map((sec) => (
          <button
            key={sec}
            onClick={() => setMobileSection(sec)}
            className={`py-2 rounded-lg text-xs font-semibold capitalize ${
              mobileSection === sec ? 'bg-zinc-200 text-black font-bold' : 'text-zinc-400'
            }`}
          >
            {sec}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* CREDIT SECTION */}
        <div
          className={`rounded-2xl bg-zinc-950/90 border border-emerald-500/25 p-4 sm:p-5 flex flex-col ${
            mobileSection === 'credit' ? 'block' : 'hidden lg:flex'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
                <ArrowDownLeft className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs text-zinc-400">Credit ({periodLabel})</div>
                <div className="text-xl font-bold text-emerald-400">
                  +{formatCurrency(periodStats.credit, currency, privacyMode)}
                </div>
              </div>
            </div>
            <button
              onClick={() => onQuickAdd('credit')}
              className="p-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300"
              title="Add Credit"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="text-xs text-zinc-400 mb-2">{credits.length} credit entries</div>
          <div className="space-y-2 flex-1 max-h-[420px] overflow-y-auto pr-1">
            {credits.length === 0 && (
              <p className="text-xs text-zinc-500 py-6 text-center">No credits for {periodLabel}</p>
            )}
            {credits.map((tx) => (
              <div
                key={tx.id}
                className="p-3 rounded-xl bg-black/80 border border-zinc-800 hover:border-emerald-500/30 flex items-center justify-between gap-2"
              >
                <div onClick={() => onEditTx(tx)} className="min-w-0 flex-1 cursor-pointer">
                  <div className="text-sm font-medium text-white truncate">{tx.title}</div>
                  <div className="text-[11px] text-zinc-400">
                    {formatDateLabel(tx.date)} • {accMap.get(tx.accountId)?.name}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-sm font-bold text-emerald-400">
                    +{formatCurrency(tx.amount, currency, privacyMode)}
                  </span>
                  <button
                    onClick={() => deleteTransaction(tx.id)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                    title="Delete credit entry"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* DEBIT SECTION */}
        <div
          className={`rounded-2xl bg-zinc-950/90 border border-rose-500/25 p-4 sm:p-5 flex flex-col ${
            mobileSection === 'debit' ? 'block' : 'hidden lg:flex'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-rose-500/15 text-rose-400">
                <ArrowUpRight className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs text-zinc-400">Debit ({periodLabel})</div>
                <div className="text-xl font-bold text-rose-400">
                  -{formatCurrency(periodStats.debit, currency, privacyMode)}
                </div>
              </div>
            </div>
            <button
              onClick={() => onQuickAdd('debit')}
              className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300"
              title="Add Debit"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="text-xs text-zinc-400 mb-2">{debits.length} debit entries</div>
          <div className="space-y-2 flex-1 max-h-[420px] overflow-y-auto pr-1">
            {debits.length === 0 && (
              <p className="text-xs text-zinc-500 py-6 text-center">No debits for {periodLabel}</p>
            )}
            {debits.map((tx) => {
              const cat = catMap.get(tx.categoryId);
              return (
                <div
                  key={tx.id}
                  className="p-3 rounded-xl bg-black/80 border border-zinc-800 hover:border-rose-500/30 flex items-center justify-between gap-2"
                >
                  <div onClick={() => onEditTx(tx)} className="min-w-0 flex-1 cursor-pointer">
                    <div className="text-sm font-medium text-white truncate">
                      {cat?.icon} {tx.title}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {formatDateLabel(tx.date)} • {accMap.get(tx.accountId)?.name}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-sm font-bold text-rose-400">
                      -{formatCurrency(tx.amount, currency, privacyMode)}
                    </span>
                    <button
                      onClick={() => deleteTransaction(tx.id)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                      title="Delete debit entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* BALANCE & TRANSFERS SECTION (Period-reactive) */}
        <div
          className={`rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5 flex flex-col ${
            mobileSection === 'balance' ? 'block' : 'hidden lg:flex'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-zinc-800 text-zinc-200">
                <Scale className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs text-zinc-400">
                  {periodBalances.isProjected ? `Projected Balance (${periodLabel})` : `Balance as of ${periodLabel}`}
                </div>
                <div className="text-xl font-bold text-white">
                  {formatCurrency(periodBalances.totalBalance, currency, privacyMode)}
                </div>
              </div>
            </div>
            <button
              onClick={() => onQuickAdd('transfer')}
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700"
              title="Transfer Between Accounts"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 mb-4">
            <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
              <div className="text-[11px] text-zinc-400">Liquid Cash</div>
              <div className="text-sm font-bold text-zinc-200">
                {formatCurrency(periodBalances.liquidCash, currency, privacyMode)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
              <div className="text-[11px] text-zinc-400">Safe-to-Spend</div>
              <div className="text-sm font-bold text-emerald-300">
                {formatCurrency(periodSafeToSpend, currency, privacyMode)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
              <div className="text-[11px] text-zinc-400">Period Net ({periodLabel})</div>
              <div
                className={`text-sm font-bold ${
                  periodStats.netSavings >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatCurrency(periodStats.netSavings, currency, privacyMode, { showSign: true })}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
              <div className="text-[11px] text-zinc-400">Investments</div>
              <div className="text-sm font-bold text-zinc-300">
                {formatCurrency(periodBalances.investments, currency, privacyMode)}
              </div>
            </div>
          </div>

          <div className="text-xs font-semibold text-zinc-300 mb-2">
            Account Balances ({periodLabel})
          </div>
          <div className="space-y-2 mb-4">
            {periodBalances.accounts.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-black/70 border border-zinc-800 text-xs"
              >
                <span className="text-zinc-200 font-medium">{acc.name}</span>
                <span className={`font-bold ${acc.balance < 0 ? 'text-rose-400' : 'text-white'}`}>
                  {formatCurrency(acc.balance, currency, privacyMode)}
                </span>
              </div>
            ))}
          </div>

          <div className="text-xs font-semibold text-zinc-300 mb-1.5">
            Internal Transfers ({transfers.length})
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {transfers.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg bg-black/60 border border-zinc-800/70"
              >
                <span
                  onClick={() => onEditTx(tx)}
                  className="truncate text-zinc-300 flex-1 cursor-pointer"
                >
                  {accMap.get(tx.accountId)?.name} → {accMap.get(tx.toAccountId || '')?.name || 'Target'}
                </span>
                <span className="font-semibold text-zinc-200 shrink-0">
                  {formatCurrency(tx.amount, currency, privacyMode)}
                </span>
                <button
                  onClick={() => deleteTransaction(tx.id)}
                  className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                  title="Delete transfer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
