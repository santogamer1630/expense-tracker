import { useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Check, Edit3, Plus, RotateCcw, Scale, Trash2, Wallet, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { Transaction, TransactionType } from '../types/finance';
import {
  computeAccountPeriodMetrics,
  computeBalancesAsOf,
  computeMonthStats,
  computeSafeToSpend,
  getAccountOpeningBalance,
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
  onQuickAdd: (type: TransactionType, accountId?: string) => void;
  onEditTx: (tx: Transaction) => void;
}) {
  const { state, deleteTransaction, setAccountOpeningBalance, resetAccountLedger } = useFinance();
  const { currency, privacyMode } = state.settings;
  const currentKey = getCurrentMonthKey();

  const [selectedYear, setSelectedYear] = useState<string>(() => currentKey.slice(0, 4));
  const [selectedMonth, setSelectedMonth] = useState<string>(() => currentKey.slice(5, 7));
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    () => state.accounts[0]?.id || 'ALL_SEPARATED'
  );
  const [creditCategoryFilter, setCreditCategoryFilter] = useState<string>('ALL');
  const [editingOpening, setEditingOpening] = useState(false);
  const [openingInput, setOpeningInput] = useState('');
  const [confirmResetAccount, setConfirmResetAccount] = useState(false);
  const [includeProjection, setIncludeProjection] = useState(false);
  const [mobileSection, setMobileSection] = useState<'credit' | 'debit' | 'balance'>('credit');

  const activeAccount =
    selectedAccountId !== 'ALL_SEPARATED'
      ? state.accounts.find((a) => a.id === selectedAccountId) || state.accounts[0] || null
      : null;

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
  const periodBalances = computeBalancesAsOf(state, periodEndDate, includeProjection);
  const safe = computeSafeToSpend(state);

  const perAccountRows = periodBalances.accounts.map((acc) => {
    const metrics = computeAccountPeriodMetrics(state.transactions, acc.id, filterPrefix);
    const accBills = state.recurring
      .filter(
        (r) =>
          r.active &&
          r.type === 'debit' &&
          r.accountId === acc.id &&
          r.nextDueDate.startsWith(currentKey)
      )
      .reduce((s, r) => s + r.amount, 0);
    return {
      account: acc,
      metrics,
      upcomingBills: accBills,
      safeBalance: acc.balance - accBills,
    };
  });

  const activeRow = activeAccount
    ? perAccountRows.find((r) => r.account.id === activeAccount.id) || null
    : null;

  const periodTxs = filterPrefix
    ? state.transactions.filter((t) => t.date.startsWith(filterPrefix))
    : state.transactions.filter((t) => t.date >= '2020-01-01' && t.date <= '2030-12-31');

  const baseCredits = activeRow ? activeRow.metrics.credits : periodTxs.filter((t) => t.type === 'credit');
  const credits =
    creditCategoryFilter === 'ALL'
      ? baseCredits
      : baseCredits.filter((t) => t.categoryId === creditCategoryFilter);
  const debits = activeRow ? activeRow.metrics.debits : periodTxs.filter((t) => t.type === 'debit');
  const transfers = activeRow
    ? activeRow.metrics.transfers
    : periodTxs.filter((t) => t.type === 'transfer');

  const creditCategories = state.categories.filter((c) => c.type === 'credit' || c.type === 'both');
  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const accMap = new Map(state.accounts.map((a) => [a.id, a]));
  const quickAccId = activeRow?.account.id;

  const displayedCreditTotal = activeRow ? activeRow.metrics.totalCredit : periodStats.credit;
  const displayedDebitTotal = activeRow ? activeRow.metrics.totalDebit : periodStats.debit;
  const displayedBalanceTotal = activeRow ? activeRow.account.balance : periodBalances.totalBalance;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Credit, Debit & Balance (Per Account)</h2>
          <p className="text-xs text-zinc-400">
            Credits, Debits, and Balances are tracked separately for each account so balances stay isolated
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter account"
            value={activeRow ? activeRow.account.id : 'ALL_SEPARATED'}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-sm text-white font-medium"
          >
            {state.accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} (Separate Ledger)
              </option>
            ))}
            <option value="ALL_SEPARATED">Compare All Accounts Separately</option>
          </select>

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

          {(selectedYear === 'ALL' || Number(selectedYear) > Number(currentKey.slice(0, 4))) && (
            <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeProjection}
                onChange={(e) => setIncludeProjection(e.target.checked)}
                className="accent-zinc-300"
              />
              Project Surplus
            </label>
          )}
        </div>
      </div>

      {/* Separated Account Summary Strip (Never Lumped Together) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        {perAccountRows.map(({ account, metrics }) => {
          const isSelected = activeRow?.account.id === account.id;
          return (
            <button
              key={account.id}
              type="button"
              onClick={() => setSelectedAccountId(account.id)}
              className={`text-left rounded-2xl p-3.5 border transition ${
                isSelected
                  ? 'bg-zinc-900 border-zinc-200 ring-1 ring-zinc-300/40'
                  : 'bg-zinc-950/90 border-zinc-800 hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: account.color }} />
                  {account.name}
                </span>
                <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-black text-zinc-400 border border-zinc-800">
                  {account.type}
                </span>
              </div>
              <div className={`text-lg font-bold ${account.balance < 0 ? 'text-rose-400' : 'text-white'}`}>
                {formatCurrency(account.balance, currency, privacyMode)}
              </div>
              <div className="flex items-center justify-between text-[11px] mt-1.5 pt-1.5 border-t border-zinc-800/80">
                <span className="text-emerald-400">
                  +{formatCurrency(metrics.totalCredit, currency, privacyMode, { compact: true })}
                </span>
                <span className="text-rose-400">
                  -{formatCurrency(metrics.totalDebit, currency, privacyMode, { compact: true })}
                </span>
              </div>
            </button>
          );
        })}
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
                <div className="text-xs text-zinc-400">
                  {activeRow ? `${activeRow.account.name} Credit` : 'Separated Credits'} ({periodLabel})
                </div>
                <div className="text-xl font-bold text-emerald-400">
                  +{formatCurrency(displayedCreditTotal, currency, privacyMode)}
                </div>
              </div>
            </div>
            <button
              onClick={() => onQuickAdd('credit', quickAccId)}
              className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold"
              title="Add Credit"
            >
              <Plus className="w-3.5 h-3.5" /> Add Credit
            </button>
          </div>

          <div className="mb-2.5">
            <select
              aria-label="Filter credit category"
              value={creditCategoryFilter}
              onChange={(e) => setCreditCategoryFilter(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl bg-black border border-zinc-800 text-xs text-zinc-200"
            >
              <option value="ALL">All Credit Categories ({creditCategories.length} available)</option>
              {creditCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs text-zinc-400 mb-2">
            {credits.length} credit entries
            {activeRow && activeRow.metrics.transferIn > 0 && (
              <span className="text-zinc-300">
                {' '}• +{formatCurrency(activeRow.metrics.transferIn, currency, privacyMode)} transfer in
              </span>
            )}
          </div>
          <div className="space-y-2 flex-1 max-h-[420px] overflow-y-auto pr-1">
            {credits.length === 0 && (
              <p className="text-xs text-zinc-500 py-6 text-center">
                No credits for {activeRow ? activeRow.account.name : 'all accounts'} in {periodLabel}
              </p>
            )}
            {credits.map((tx) => {
              const cat = catMap.get(tx.categoryId);
              return (
                <div
                  key={tx.id}
                  className="p-3 rounded-xl bg-black/80 border border-zinc-800 hover:border-emerald-500/30 flex items-center justify-between gap-2"
                >
                  <div onClick={() => onEditTx(tx)} className="min-w-0 flex-1 cursor-pointer">
                    <div className="text-sm font-medium text-white truncate">
                      {cat?.icon ? `${cat.icon} ` : ''}
                      {tx.title}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {formatDateLabel(tx.date)} • {accMap.get(tx.accountId)?.name}
                      {cat ? ` • ${cat.name}` : ''}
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
              );
            })}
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
                <div className="text-xs text-zinc-400">
                  {activeRow ? `${activeRow.account.name} Debit` : 'Separated Debits'} ({periodLabel})
                </div>
                <div className="text-xl font-bold text-rose-400">
                  -{formatCurrency(displayedDebitTotal, currency, privacyMode)}
                </div>
              </div>
            </div>
            <button
              onClick={() => onQuickAdd('debit', quickAccId)}
              className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-semibold"
              title="Add Debit"
            >
              <Plus className="w-3.5 h-3.5" /> Add Debit
            </button>
          </div>

          <div className="text-xs text-zinc-400 mb-2">
            {debits.length} debit entries
            {activeRow && activeRow.metrics.transferOut > 0 && (
              <span className="text-zinc-300">
                {' '}• -{formatCurrency(activeRow.metrics.transferOut, currency, privacyMode)} transfer out
              </span>
            )}
          </div>
          <div className="space-y-2 flex-1 max-h-[420px] overflow-y-auto pr-1">
            {debits.length === 0 && (
              <p className="text-xs text-zinc-500 py-6 text-center">
                No debits for {activeRow ? activeRow.account.name : 'all accounts'} in {periodLabel}
              </p>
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

        {/* BALANCE & TRANSFERS SECTION (Maintained Separately Per Account) */}
        <div
          className={`rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5 flex flex-col ${
            mobileSection === 'balance' ? 'block' : 'hidden lg:flex'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-zinc-800 text-zinc-200">
                {activeRow ? <Wallet className="w-4 h-4" /> : <Scale className="w-4 h-4" />}
              </div>
              <div>
                <div className="text-xs text-zinc-400">
                  {activeRow
                    ? `${activeRow.account.name} Balance (${periodLabel})`
                    : periodBalances.isProjected
                      ? `Projected Balances (${periodLabel})`
                      : `Separated Balances (${periodLabel})`}
                </div>
                <div className={`text-xl font-bold ${displayedBalanceTotal < 0 ? 'text-rose-400' : 'text-white'}`}>
                  {activeRow
                    ? formatCurrency(activeRow.account.balance, currency, privacyMode)
                    : `${perAccountRows.length} Separate Accounts`}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {activeRow && (
                <button
                  type="button"
                  onClick={() => setConfirmResetAccount(!confirmResetAccount)}
                  className="px-2.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-semibold flex items-center gap-1"
                  title="Reset this account's ledger to ₹0"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
              )}
              <button
                onClick={() => onQuickAdd('transfer', quickAccId)}
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700"
                title="Transfer Between Accounts"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {activeRow && confirmResetAccount && (
            <div className="mb-3 p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/35 flex items-center justify-between gap-2 text-xs">
              <span className="text-amber-200">
                Reset <strong>{activeRow.account.name}</strong> transactions &amp; balance to ₹0?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmResetAccount(false)}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetAccountLedger(activeRow.account.id);
                    setConfirmResetAccount(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 text-black font-bold"
                >
                  Confirm
                </button>
              </div>
            </div>
          )}

          {activeRow ? (
            <div className="space-y-2 mb-4">
              <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-400">Already Having Balance (before entries)</span>
                  <button
                    type="button"
                    onClick={() => {
                      const rawAcc = accMap.get(activeRow.account.id);
                      const opening = rawAcc ? getAccountOpeningBalance(rawAcc, state.transactions) : 0;
                      setOpeningInput(String(opening));
                      setEditingOpening(!editingOpening);
                    }}
                    className="text-[11px] text-emerald-300 hover:text-emerald-200 flex items-center gap-1 font-medium"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                </div>
                {!editingOpening ? (
                  <div className="text-sm font-bold text-white mt-0.5">
                    {formatCurrency(
                      (() => {
                        const rawAcc = accMap.get(activeRow.account.id);
                        return rawAcc ? getAccountOpeningBalance(rawAcc, state.transactions) : 0;
                      })(),
                      currency,
                      privacyMode
                    )}
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const val = parseFloat(openingInput);
                      if (Number.isFinite(val)) {
                        setAccountOpeningBalance(activeRow.account.id, val);
                        setEditingOpening(false);
                      }
                    }}
                    className="flex items-center gap-1.5 mt-1.5"
                  >
                    <input
                      type="number"
                      step="0.01"
                      value={openingInput}
                      onChange={(e) => setOpeningInput(e.target.value)}
                      className="flex-1 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-white font-bold"
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="px-2 py-1 rounded-lg bg-zinc-200 text-black text-[11px] font-bold flex items-center gap-0.5"
                    >
                      <Check className="w-3 h-3" /> Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingOpening(false)}
                      className="p-1 rounded-lg bg-zinc-900 text-zinc-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </form>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                  <div className="text-[11px] text-zinc-400">Account Credit</div>
                  <div className="text-sm font-bold text-emerald-400">
                    +{formatCurrency(activeRow.metrics.totalCredit, currency, privacyMode)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                  <div className="text-[11px] text-zinc-400">Account Debit</div>
                  <div className="text-sm font-bold text-rose-400">
                    -{formatCurrency(activeRow.metrics.totalDebit, currency, privacyMode)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                  <div className="text-[11px] text-zinc-400">Account Net ({periodLabel})</div>
                  <div
                    className={`text-sm font-bold ${
                      activeRow.metrics.netChange >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(activeRow.metrics.netChange, currency, privacyMode, { showSign: true })}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                  <div className="text-[11px] text-zinc-400">Safe Balance</div>
                  <div className="text-sm font-bold text-zinc-200">
                    {formatCurrency(activeRow.safeBalance, currency, privacyMode)}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 mb-4">
              <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                <div className="text-[11px] text-zinc-400">Total Debits</div>
                <div className="text-sm font-bold text-rose-400">
                  -{formatCurrency(periodStats.debit, currency, privacyMode)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                <div className="text-[11px] text-zinc-400">Total Credits</div>
                <div className="text-sm font-bold text-emerald-400">
                  +{formatCurrency(periodStats.credit, currency, privacyMode)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                <div className="text-[11px] text-zinc-400">Upcoming Bills</div>
                <div className="text-sm font-bold text-zinc-300">
                  {formatCurrency(safe.upcomingBillsThisMonth, currency, privacyMode)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                <div className="text-[11px] text-zinc-400">Investments</div>
                <div className="text-sm font-bold text-zinc-300">
                  {formatCurrency(periodBalances.investments, currency, privacyMode)}
                </div>
              </div>
            </div>
          )}

          <div className="text-xs font-semibold text-zinc-300 mb-2">
            Separate Account Balances ({periodLabel})
          </div>
          <div className="space-y-2 mb-4">
            {perAccountRows.map(({ account, metrics }) => (
              <div
                key={account.id}
                onClick={() => setSelectedAccountId(account.id)}
                className={`px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${
                  activeRow?.account.id === account.id
                    ? 'bg-zinc-900 border-zinc-400'
                    : 'bg-black/70 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-zinc-200 font-medium">{account.name}</span>
                  <span className={`font-bold ${account.balance < 0 ? 'text-rose-400' : 'text-white'}`}>
                    {formatCurrency(account.balance, currency, privacyMode)}
                  </span>
                </div>
                <div className="flex justify-between text-[10px] text-zinc-400 mt-0.5">
                  <span className="text-emerald-400">
                    C: +{formatCurrency(metrics.totalCredit, currency, privacyMode, { compact: true })}
                  </span>
                  <span className="text-rose-400">
                    D: -{formatCurrency(metrics.totalDebit, currency, privacyMode, { compact: true })}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="text-xs font-semibold text-zinc-300 mb-1.5">
            {activeRow ? `Transfers (${activeRow.account.name})` : `Internal Transfers`} ({transfers.length})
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
