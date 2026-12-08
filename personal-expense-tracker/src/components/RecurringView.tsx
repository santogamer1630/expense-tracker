import { useState } from 'react';
import {
  CalendarClock,
  Check,
  Edit2,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { RecurringFrequency, RecurringRule } from '../types/finance';
import { getMonthlyMultiplier } from '../utils/financeEngine';
import { formatCurrency, formatDateLabel, toISODate } from '../utils/formatters';

export function RecurringView() {
  const {
    state,
    addRecurring,
    updateRecurring,
    toggleRecurring,
    executeRecurringNow,
    deleteRecurring,
  } = useFinance();
  const { currency, privacyMode } = state.settings;

  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    () => state.accounts[0]?.id || 'ALL_SEPARATED'
  );
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'debit' | 'credit'>('debit');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [nextDueDate, setNextDueDate] = useState(() => toISODate(new Date()));
  const [accountId, setAccountId] = useState(() => state.accounts[0]?.id || 'acc_card');
  const [categoryId, setCategoryId] = useState('cat_subs');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editAccountId, setEditAccountId] = useState('');

  const activeAccount =
    selectedAccountId !== 'ALL_SEPARATED'
      ? state.accounts.find((a) => a.id === selectedAccountId) || state.accounts[0] || null
      : null;

  const scopedRules = activeAccount
    ? state.recurring.filter((r) => r.accountId === activeAccount.id)
    : state.recurring;

  const monthlyDebitCommit = scopedRules
    .filter((r) => r.active && r.type === 'debit')
    .reduce((s, r) => s + r.amount * getMonthlyMultiplier(r.frequency), 0);

  const monthlyCreditCommit = scopedRules
    .filter((r) => r.active && r.type === 'credit')
    .reduce((s, r) => s + r.amount * getMonthlyMultiplier(r.frequency), 0);

  const formCategories = state.categories.filter((c) => c.type === type || c.type === 'both');

  const openAddForAccount = (targetAccId?: string) => {
    const resolved = targetAccId || activeAccount?.id || state.accounts[0]?.id || '';
    if (resolved) setAccountId(resolved);
    setShowAdd(true);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!title.trim() || !num || num <= 0) return;
    addRecurring({
      title: title.trim(),
      merchant: title.trim(),
      type,
      amount: num,
      frequency,
      nextDueDate,
      accountId,
      categoryId,
      active: true,
      autoLog: false,
    });
    setTitle('');
    setAmount('');
    setShowAdd(false);
  };

  const startEdit = (rule: RecurringRule) => {
    setEditingId(rule.id);
    setEditTitle(rule.title);
    setEditAmount(String(rule.amount));
    setEditAccountId(rule.accountId);
  };

  const saveEdit = (id: string) => {
    const parsedAmt = parseFloat(editAmount);
    if (editTitle.trim()) {
      updateRecurring(id, {
        title: editTitle.trim(),
        merchant: editTitle.trim(),
        accountId: editAccountId,
        ...(parsedAmt > 0 ? { amount: parsedAmt } : {}),
      });
    }
    setEditingId(null);
  };

  const accMap = new Map(state.accounts.map((a) => [a.id, a]));
  const catMap = new Map(state.categories.map((c) => [c.id, c]));

  const renderRuleRow = (rule: RecurringRule) => {
    const cat = catMap.get(rule.categoryId);
    const acc = accMap.get(rule.accountId);
    const isEditing = editingId === rule.id;

    return (
      <div
        key={rule.id}
        className={`rounded-2xl bg-zinc-950/90 border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          rule.active ? 'border-zinc-800' : 'border-zinc-800/40 opacity-60'
        }`}
      >
        {isEditing ? (
          <div className="flex flex-wrap items-center gap-2 w-full">
            <input
              type="text"
              autoFocus
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveEdit(rule.id);
                if (e.key === 'Escape') setEditingId(null);
              }}
              placeholder="Recurring bill name"
              className="flex-1 min-w-[160px] px-3 py-1.5 text-sm rounded-lg bg-black border border-zinc-700 text-white"
            />
            <input
              type="number"
              step="0.01"
              value={editAmount}
              onChange={(e) => setEditAmount(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveEdit(rule.id);
                if (e.key === 'Escape') setEditingId(null);
              }}
              placeholder="Amount"
              className="w-28 px-3 py-1.5 text-sm rounded-lg bg-black border border-zinc-700 text-white"
            />
            <select
              value={editAccountId}
              onChange={(e) => setEditAccountId(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg bg-black border border-zinc-700 text-white"
            >
              {state.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => saveEdit(rule.id)}
              className="px-3 py-1.5 rounded-lg bg-zinc-200 text-black font-bold text-xs flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" /> Save
            </button>
            <button
              onClick={() => setEditingId(null)}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 text-zinc-400 text-xs flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-zinc-900 flex items-center justify-center text-xl">
                {cat?.icon || '🔁'}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-white text-sm">{rule.title}</span>
                  <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-300">
                    {rule.frequency}
                  </span>
                </div>
                <div className="text-xs text-zinc-400 flex items-center gap-1.5 mt-0.5">
                  <CalendarClock className="w-3.5 h-3.5" />
                  Next due: {formatDateLabel(rule.nextDueDate)} ({rule.nextDueDate}) • {acc?.name || 'Account'}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3">
              <div
                className={`text-base font-bold ${
                  rule.type === 'credit' ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {rule.type === 'credit' ? '+' : '-'}
                {formatCurrency(rule.amount, currency, privacyMode)}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => startEdit(rule)}
                  className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300"
                  title="Edit name, amount, or account"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => executeRecurringNow(rule.id)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-800 text-zinc-200 text-xs font-medium"
                  title="Log transaction now & advance next due date"
                >
                  <Zap className="w-3.5 h-3.5" /> Log Now
                </button>
                <button
                  onClick={() => toggleRecurring(rule.id)}
                  className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300"
                  title={rule.active ? 'Pause' : 'Resume'}
                >
                  {rule.active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => deleteRecurring(rule.id)}
                  className="p-1.5 rounded-lg hover:bg-rose-500/15 text-zinc-500 hover:text-rose-400"
                  title="Delete Rule"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Repeat className="w-5 h-5 text-zinc-300" /> Recurring Bills & Subscriptions (Per Account)
          </h2>
          <p className="text-xs text-zinc-400">
            Track, filter, and manage recurring bills, EMIs, SIPs, and credits separately for each account
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter recurring rules by account"
            value={activeAccount ? activeAccount.id : 'ALL_SEPARATED'}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedAccountId(val);
              if (val !== 'ALL_SEPARATED') setAccountId(val);
            }}
            className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white font-medium"
          >
            {state.accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({state.recurring.filter((r) => r.accountId === acc.id).length} rules)
              </option>
            ))}
            <option value="ALL_SEPARATED">All Accounts (Grouped Separately)</option>
          </select>

          <button
            onClick={() => {
              if (showAdd) {
                setShowAdd(false);
              } else {
                openAddForAccount();
              }
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-xs"
          >
            <Plus className="w-4 h-4" /> Add Recurring Rule
          </button>
        </div>
      </div>

      {/* Per-Account Recurring Breakdown Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        {state.accounts.map((acc) => {
          const accRules = state.recurring.filter((r) => r.accountId === acc.id);
          const accDebitsMo = accRules
            .filter((r) => r.active && r.type === 'debit')
            .reduce((s, r) => s + r.amount * getMonthlyMultiplier(r.frequency), 0);
          const accCreditsMo = accRules
            .filter((r) => r.active && r.type === 'credit')
            .reduce((s, r) => s + r.amount * getMonthlyMultiplier(r.frequency), 0);
          const isSelected = activeAccount?.id === acc.id;

          return (
            <button
              key={acc.id}
              type="button"
              onClick={() => {
                setSelectedAccountId(acc.id);
                setAccountId(acc.id);
              }}
              className={`text-left rounded-2xl p-3.5 border transition ${
                isSelected
                  ? 'bg-zinc-900 border-zinc-200 ring-1 ring-zinc-300/40'
                  : 'bg-zinc-950/90 border-zinc-800 hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: acc.color }} />
                  {acc.name}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-black border border-zinc-800 text-zinc-400">
                  {accRules.length}
                </span>
              </div>
              <div className="text-sm font-bold text-rose-400">
                -{formatCurrency(Math.round(accDebitsMo), currency, privacyMode)}/mo
              </div>
              <div className="flex items-center justify-between text-[10px] text-zinc-400 mt-1">
                <span className="text-emerald-400">
                  +{formatCurrency(Math.round(accCreditsMo), currency, privacyMode, { compact: true })}/mo
                </span>
                <span>Bal {formatCurrency(acc.balance, currency, privacyMode, { compact: true })}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Scoped KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">
            {activeAccount ? `${activeAccount.name} Monthly Credits` : 'All Monthly Credits'}
          </div>
          <div className="text-lg font-bold text-emerald-400 mt-1">
            +{formatCurrency(Math.round(monthlyCreditCommit), currency, privacyMode)}/mo
          </div>
        </div>
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">
            {activeAccount ? `${activeAccount.name} Fixed Bills` : 'All Monthly Fixed Bills'}
          </div>
          <div className="text-lg font-bold text-rose-400 mt-1">
            -{formatCurrency(Math.round(monthlyDebitCommit), currency, privacyMode)}/mo
          </div>
        </div>
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">
            {activeAccount ? `${activeAccount.name} Active Rules` : 'Total Active Rules'}
          </div>
          <div className="text-lg font-bold text-white mt-1">
            {scopedRules.filter((r) => r.active).length} active / {scopedRules.length} total
          </div>
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="rounded-2xl bg-zinc-950 border border-zinc-700 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Title (e.g. House Rent, Gym, Salary)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            />
            <select
              value={type}
              onChange={(e) => {
                const nextType = e.target.value as 'debit' | 'credit';
                setType(nextType);
                const firstCat = state.categories.find((c) => c.type === nextType || c.type === 'both');
                if (firstCat) setCategoryId(firstCat.id);
              }}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            >
              <option value="debit">Debit (Bill / Subscription / EMI)</option>
              <option value="credit">Credit (Salary / Retainer)</option>
            </select>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="Amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            >
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </select>
            <input
              type="date"
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            />
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            >
              {state.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            >
              {formCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 rounded-xl border border-zinc-800 text-xs text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-zinc-200 text-black font-bold text-xs"
            >
              Save Rule
            </button>
          </div>
        </form>
      )}

      {activeAccount ? (
        <div className="space-y-3">
          {scopedRules.length === 0 ? (
            <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
              No recurring rules set for <span className="text-white font-semibold">{activeAccount.name}</span> yet.
              Click <span className="text-zinc-200 font-semibold">Add Recurring Rule</span> above to add one!
            </div>
          ) : (
            scopedRules
              .slice()
              .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
              .map(renderRuleRow)
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {state.accounts.map((acc) => {
            const accRules = state.recurring
              .filter((r) => r.accountId === acc.id)
              .slice()
              .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
            const accDebits = accRules
              .filter((r) => r.active && r.type === 'debit')
              .reduce((s, r) => s + r.amount * getMonthlyMultiplier(r.frequency), 0);

            return (
              <div key={acc.id} className="space-y-2.5">
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Wallet className="w-4 h-4 text-zinc-300" />
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: acc.color }} />
                    <span>{acc.name}</span>
                    <span className="text-zinc-400 font-normal">
                      ({accRules.length} rules • -{formatCurrency(Math.round(accDebits), currency, privacyMode)}/mo)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAddForAccount(acc.id)}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Add to {acc.name}
                  </button>
                </div>
                {accRules.length === 0 ? (
                  <p className="text-xs text-zinc-500 px-3 py-2">No recurring rules on {acc.name}.</p>
                ) : (
                  <div className="space-y-2.5">{accRules.map(renderRuleRow)}</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
