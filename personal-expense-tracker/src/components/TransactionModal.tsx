import { useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { Transaction, TransactionType } from '../types/finance';
import { toISODate } from '../utils/formatters';

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialType?: TransactionType;
  initialAccountId?: string;
  editingTx?: Transaction | null;
}

export function TransactionModal({
  isOpen,
  onClose,
  initialType = 'debit',
  initialAccountId,
  editingTx = null,
}: TransactionModalProps) {
  const { state, addTransaction, updateTransaction, deleteTransaction, addCategory, learnMerchantRule } =
    useFinance();

  const [type, setType] = useState<TransactionType>(() => editingTx?.type ?? initialType);
  const [amount, setAmount] = useState(() => (editingTx ? String(editingTx.amount) : ''));
  const [title, setTitle] = useState(() => editingTx?.title ?? '');
  const [merchant, setMerchant] = useState(() => editingTx?.merchant ?? '');
  const [date, setDate] = useState(() => editingTx?.date ?? toISODate(new Date()));
  const [time, setTime] = useState(() => editingTx?.time ?? new Date().toTimeString().slice(0, 5));
  const [accountId, setAccountId] = useState(() =>
    editingTx
      ? editingTx.accountId
      : initialAccountId && state.accounts.some((a) => a.id === initialAccountId)
        ? initialAccountId
        : initialType === 'debit'
          ? state.accounts.find((a) => a.id === state.settings.defaultDebitAccountId)?.id ||
            state.accounts.find((a) => a.type === 'gpay')?.id ||
            state.accounts[0]?.id ||
            ''
          : state.accounts[0]?.id || ''
  );
  const [toAccountId, setToAccountId] = useState(
    () =>
      editingTx?.toAccountId ||
      state.accounts.find((a) => a.id !== (initialAccountId || ''))?.id ||
      state.accounts[1]?.id ||
      state.accounts[0]?.id ||
      ''
  );
  const [categoryId, setCategoryId] = useState(() =>
    editingTx
      ? editingTx.categoryId
      : initialType === 'credit'
        ? 'cat_salary'
        : initialType === 'transfer'
          ? 'cat_transfer'
          : 'cat_food'
  );
  const [notes, setNotes] = useState(() => editingTx?.notes ?? '');
  const [tagsInput, setTagsInput] = useState(() => (editingTx?.tags || []).join(', '));
  const [isRecurring, setIsRecurring] = useState(() => Boolean(editingTx?.isRecurring));
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('✨');

  if (!isOpen) return null;

  const filteredCategories = state.categories.filter((c) => {
    if (type === 'transfer') return c.id === 'cat_transfer' || c.id === 'cat_invest';
    return c.type === type || c.type === 'both';
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!num || num <= 0) return;

    const tags = tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      type,
      amount: num,
      title: title.trim() || merchant.trim() || `${type.toUpperCase()} Entry`,
      merchant: merchant.trim() || undefined,
      date,
      time,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      categoryId,
      notes: notes.trim() || undefined,
      tags: tags.length > 0 ? tags : undefined,
      isRecurring,
      source: 'manual' as const,
      status: 'completed' as const,
    };

    if (editingTx) {
      updateTransaction(editingTx.id, payload);
    } else {
      addTransaction(payload);
    }

    if (merchant.trim() && type !== 'transfer') {
      learnMerchantRule(merchant.trim(), categoryId, accountId);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl max-h-[92dvh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 sticky top-0 bg-zinc-950 z-10">
          <h3 className="text-base font-semibold text-white">
            {editingTx ? 'Edit Transaction Details' : 'Add Transaction Details'}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Type Switcher */}
          <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-black border border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setType('debit');
                setCategoryId('cat_food');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
                type === 'debit'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ArrowUpRight className="w-4 h-4" /> Debit (-)
            </button>
            <button
              type="button"
              onClick={() => {
                setType('credit');
                setCategoryId('cat_salary');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
                type === 'credit'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4" /> Credit (+)
            </button>
            <button
              type="button"
              onClick={() => {
                setType('transfer');
                setCategoryId('cat_transfer');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
                type === 'transfer'
                  ? 'bg-zinc-800/80 text-zinc-200 border border-zinc-600'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ArrowLeftRight className="w-4 h-4" /> Transfer
            </button>
          </div>

          {/* Amount */}
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Amount</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-4 py-3 text-2xl font-bold rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Title / Description</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Swiggy Lunch / Salary"
                className="w-full px-3 py-2.5 text-sm rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Merchant / Counterparty</label>
              <input
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="e.g. Blinkit, HDFC, Client"
                className="w-full px-3 py-2.5 text-sm rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                {type === 'transfer' ? 'From Account' : 'Account'}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
              >
                {state.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.type.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            {type === 'transfer' ? (
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">To Account</label>
                <select
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
                >
                  {state.accounts
                    .filter((a) => a.id !== accountId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.type.toUpperCase()})
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-zinc-400">Category</label>
                  <button
                    type="button"
                    onClick={() => setShowNewCat(!showNewCat)}
                    className="text-[11px] text-zinc-300 hover:text-white flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" /> New Category
                  </button>
                </div>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
                >
                  {filteredCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {type !== 'transfer' && (
            <div className="space-y-2">
              {showNewCat && (
                <div className="p-2.5 rounded-xl bg-black border border-zinc-700 flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={4}
                    value={newCatIcon}
                    onChange={(e) => setNewCatIcon(e.target.value)}
                    className="w-11 px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-center text-sm text-white"
                    aria-label="Category icon"
                  />
                  <input
                    type="text"
                    maxLength={40}
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder={`New ${type} category name...`}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newCatName.trim();
                      if (!clean) return;
                      addCategory({
                        name: clean,
                        icon: newCatIcon.trim() || '✨',
                        color: type === 'credit' ? '#10b981' : '#f97316',
                        type,
                        monthlyBudget: 0,
                        isEssential: false,
                      });
                      setNewCatName('');
                      setShowNewCat(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-zinc-200 hover:bg-white text-black text-xs font-bold"
                  >
                    Add
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {filteredCategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategoryId(c.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                      categoryId === c.id
                        ? type === 'credit'
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold'
                          : 'bg-zinc-200 border-zinc-200 text-black font-semibold'
                        : 'bg-black border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                    }`}
                  >
                    {c.icon} {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2.5 text-sm rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Time</label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-3 py-2.5 text-sm rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Tags (comma separated)</label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="e.g. work, tax-deductible, weekend"
              className="w-full px-3 py-2.5 text-sm rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Detailed Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Invoice #, split details, or context..."
              className="w-full px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
            />
          </div>

          <label className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-black border border-zinc-800 cursor-pointer">
            <span className="flex items-center gap-2 text-xs text-zinc-300">
              <Sparkles className="w-4 h-4 text-zinc-300" /> Mark as recurring transaction
            </span>
            <input
              type="checkbox"
              checked={isRecurring}
              onChange={(e) => setIsRecurring(e.target.checked)}
              className="w-4 h-4 accent-zinc-300"
            />
          </label>

          <div className="flex gap-3 pt-2">
            {editingTx && (
              <button
                type="button"
                onClick={() => {
                  deleteTransaction(editingTx.id);
                  onClose();
                }}
                className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-sm font-medium flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" /> Delete
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-zinc-800 text-zinc-300 text-sm font-medium hover:bg-zinc-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-sm font-semibold shadow-lg shadow-black/40"
            >
              {editingTx ? 'Save Changes' : 'Save Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
