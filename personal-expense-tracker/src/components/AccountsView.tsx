import { useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  Check,
  CreditCard,
  Edit2,
  Landmark,
  Plus,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { AccountType, TransactionType } from '../types/finance';
import { computeBalances, getAccountOpeningBalance } from '../utils/financeEngine';
import { formatCurrency } from '../utils/formatters';

function AccountIcon({ type }: { type: AccountType }) {
  switch (type) {
    case 'cash':
      return <Banknote className="w-5 h-5" />;
    case 'gpay':
    case 'wallet':
      return <Smartphone className="w-5 h-5" />;
    case 'investment':
      return <TrendingUp className="w-5 h-5" />;
    case 'bank':
      return <Landmark className="w-5 h-5" />;
    default:
      return <CreditCard className="w-5 h-5" />;
  }
}

export function AccountsView({ onQuickAdd }: { onQuickAdd: (type: TransactionType) => void }) {
  const {
    state,
    addAccount,
    updateAccount,
    deleteAccount,
    setAccountOpeningBalance,
    resetAccountLedger,
    reconcileAccount,
  } = useFinance();
  const { currency, privacyMode } = state.settings;
  const balances = computeBalances(state.accounts);

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('gpay');
  const [balance, setBalance] = useState('');
  const [institution, setInstitution] = useState('');
  const [last4, setLast4] = useState('');
  const [isLiquid, setIsLiquid] = useState(true);

  const [reconcileId, setReconcileId] = useState<string | null>(null);
  const [actualBal, setActualBal] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openingInput, setOpeningInput] = useState('');
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);
  const [resetClearRecurring, setResetClearRecurring] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editInstitution, setEditInstitution] = useState('');

  const handleAddAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const palette: Record<AccountType, string> = {
      cash: '#f59e0b',
      card: '#3b82f6',
      gpay: '#10b981',
      bank: '#06b6d4',
      investment: '#8b5cf6',
      wallet: '#ec4899',
    };
    const starting = parseFloat(balance) || 0;
    addAccount({
      name: name.trim(),
      type,
      balance: starting,
      openingBalance: starting,
      institution: institution.trim() || undefined,
      last4: last4.trim() || undefined,
      color: palette[type],
      isLiquid: type === 'investment' ? false : isLiquid,
    });
    setName('');
    setBalance('');
    setInstitution('');
    setLast4('');
    setShowAdd(false);
  };

  const handleSaveOpeningBalance = (accountId: string) => {
    const val = parseFloat(openingInput);
    if (Number.isNaN(val)) return;
    setAccountOpeningBalance(accountId, val);
    setOpeningId(null);
    setOpeningInput('');
  };

  const handleReconcile = (accountId: string) => {
    const val = parseFloat(actualBal);
    if (Number.isNaN(val)) return;
    reconcileAccount(accountId, val);
    setReconcileId(null);
    setActualBal('');
  };

  const startRename = (accId: string, curName: string, curInst?: string) => {
    setEditingId(accId);
    setEditName(curName);
    setEditInstitution(curInst || '');
    setReconcileId(null);
    setConfirmDeleteId(null);
  };

  const saveRename = (accId: string) => {
    if (editName.trim()) {
      updateAccount(accId, {
        name: editName.trim(),
        institution: editInstitution.trim() || undefined,
      });
    }
    setEditingId(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Multi-Account Tracker</h2>
          <p className="text-xs text-zinc-400">
            Track, rename, reconcile, or delete Cash, Debit/Credit Cards, GPay UPI, Bank Accounts & Investments
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => onQuickAdd('transfer')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold"
          >
            <ArrowLeftRight className="w-4 h-4" /> Transfer Funds
          </button>
          <button
            onClick={() => setShowAdd(!showAdd)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-xs"
          >
            <Plus className="w-4 h-4" /> Add Account
          </button>
        </div>
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Total Combined Balance</div>
          <div className="text-lg font-bold text-white mt-1">
            {formatCurrency(balances.totalBalance, currency, privacyMode)}
          </div>
        </div>
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Liquid Cash (Runway Base)</div>
          <div className="text-lg font-bold text-zinc-200 mt-1">
            {formatCurrency(balances.liquidCash, currency, privacyMode)}
          </div>
        </div>
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Investments</div>
          <div className="text-lg font-bold text-zinc-300 mt-1">
            {formatCurrency(balances.investments, currency, privacyMode)}
          </div>
        </div>
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Card / Credit Due</div>
          <div className="text-lg font-bold text-rose-400 mt-1">
            {formatCurrency(balances.totalDebt, currency, privacyMode)}
          </div>
        </div>
      </div>

      {/* Add Account Form */}
      {showAdd && (
        <form
          onSubmit={handleAddAccount}
          className="rounded-2xl bg-zinc-950 border border-zinc-700 p-4 sm:p-5 space-y-3"
        >
          <h3 className="text-sm font-semibold text-white">Create New Account</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Account Name (e.g. SBI Savings, Cash)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            />
            <select
              value={type}
              onChange={(e) => {
                const next = e.target.value as AccountType;
                setType(next);
                setIsLiquid(next !== 'investment');
              }}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            >
              <option value="gpay">GPay / UPI</option>
              <option value="card">Card (Debit / Credit)</option>
              <option value="cash">Physical Cash</option>
              <option value="bank">Bank Account</option>
              <option value="investment">Investment Portfolio</option>
              <option value="wallet">Digital Wallet</option>
            </select>
            <input
              type="number"
              step="0.01"
              placeholder="Already Having / Starting Balance"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <input
              type="text"
              placeholder="Institution (optional)"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            />
            <input
              type="text"
              placeholder="Last 4 digits / tag (optional)"
              value={last4}
              onChange={(e) => setLast4(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            />
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={isLiquid}
                onChange={(e) => setIsLiquid(e.target.checked)}
                className="accent-zinc-300"
              />
              Counts toward Liquid Cash Runway
            </label>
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
              Save Account
            </button>
          </div>
        </form>
      )}

      {/* Account Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {state.accounts.map((acc) => {
          const txCount = state.transactions.filter(
            (t) => t.accountId === acc.id || t.toAccountId === acc.id
          ).length;
          const isReconciling = reconcileId === acc.id;
          const isEditingOpening = openingId === acc.id;
          const isConfirmingReset = confirmResetId === acc.id;
          const isConfirmingDel = confirmDeleteId === acc.id;
          const isEditing = editingId === acc.id;
          const openingAmt = getAccountOpeningBalance(acc, state.transactions);

          return (
            <div
              key={acc.id}
              className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 flex flex-col justify-between"
            >
              <div>
                {isEditing ? (
                  <div className="space-y-2 mb-3">
                    <div className="text-xs text-zinc-400 font-medium">Rename Account</div>
                    <input
                      type="text"
                      autoFocus
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveRename(acc.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      placeholder="Account name"
                      className="w-full px-2.5 py-1.5 text-sm rounded-lg bg-black border border-zinc-700 text-white"
                    />
                    <input
                      type="text"
                      value={editInstitution}
                      onChange={(e) => setEditInstitution(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveRename(acc.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      placeholder="Institution / subtitle (optional)"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-black border border-zinc-800 text-zinc-300"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 text-zinc-400 text-xs flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                      <button
                        onClick={() => saveRename(acc.id)}
                        className="px-2.5 py-1 rounded-lg bg-zinc-200 text-black font-bold text-xs flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" /> Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: `${acc.color}25`, color: acc.color }}
                      >
                        <AccountIcon type={acc.type} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-white text-sm truncate">{acc.name}</h3>
                        <p className="text-xs text-zinc-400 truncate">
                          {acc.institution || acc.type.toUpperCase()}
                          {acc.last4 ? ` • ${acc.last4}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                        acc.isLiquid
                          ? 'bg-zinc-800 text-zinc-200'
                          : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      {acc.isLiquid ? 'Liquid' : 'Invested'}
                    </span>
                  </div>
                )}

                <div className="mt-4">
                  <div className="text-xs text-zinc-400">Current Balance</div>
                  <div
                    className={`text-2xl font-bold mt-0.5 ${
                      acc.balance < 0 ? 'text-rose-400' : 'text-white'
                    }`}
                  >
                    {formatCurrency(acc.balance, currency, privacyMode)}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1">
                    Already having (before entries):{' '}
                    <span className="text-zinc-200 font-medium">
                      {formatCurrency(openingAmt, currency, privacyMode)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-zinc-800/80 space-y-2">
                {isEditingOpening ? (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-zinc-300 font-medium">
                      Set Already Having Balance (keeps all entries intact):
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Already having amount"
                        value={openingInput}
                        onChange={(e) => setOpeningInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveOpeningBalance(acc.id);
                          if (e.key === 'Escape') setOpeningId(null);
                        }}
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-black border border-zinc-700 text-white"
                        autoFocus
                      />
                      <button
                        onClick={() => handleSaveOpeningBalance(acc.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-200 text-black text-xs font-bold"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => setOpeningId(null)}
                        className="p-1.5 rounded-lg bg-zinc-900 text-zinc-400"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : isReconciling ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Actual balance"
                      value={actualBal}
                      onChange={(e) => setActualBal(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-black border border-zinc-800 text-white"
                    />
                    <button
                      onClick={() => handleReconcile(acc.id)}
                      className="p-1.5 rounded-lg bg-emerald-600 text-white"
                      title="Apply Reconciliation"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  </div>
                ) : isConfirmingReset ? (
                  <div className="space-y-2 bg-amber-950/40 border border-amber-500/30 rounded-xl p-2.5 text-xs">
                    <div className="text-amber-200 font-medium">
                      Reset {acc.name} entries &amp; balance to ₹0?
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={resetClearRecurring}
                        onChange={(e) => setResetClearRecurring(e.target.checked)}
                        className="accent-amber-400"
                      />
                      Also remove recurring rules on this account
                    </label>
                    <div className="flex justify-end gap-1.5">
                      <button
                        onClick={() => {
                          setConfirmResetId(null);
                          setResetClearRecurring(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 text-zinc-300"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => {
                          resetAccountLedger(acc.id, resetClearRecurring);
                          setConfirmResetId(null);
                          setResetClearRecurring(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 text-black font-bold"
                      >
                        Confirm Reset
                      </button>
                    </div>
                  </div>
                ) : isConfirmingDel ? (
                  <div className="flex items-center justify-between gap-2 bg-rose-950/50 border border-rose-500/30 rounded-xl px-2.5 py-1.5 text-xs">
                    <span className="text-rose-200">Delete account?</span>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded-lg bg-zinc-900 text-zinc-300"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => {
                          deleteAccount(acc.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2 py-1 rounded-lg bg-rose-600 text-white font-semibold"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>{txCount} entries</span>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        onClick={() => {
                          setOpeningId(acc.id);
                          setOpeningInput(String(openingAmt));
                          setReconcileId(null);
                        }}
                        className="flex items-center gap-1 text-emerald-300 hover:text-emerald-200 font-medium"
                        title="Add or change already-existing balance before transactions"
                      >
                        <Plus className="w-3.5 h-3.5" /> Already Having
                      </button>
                      <button
                        onClick={() => startRename(acc.id, acc.name, acc.institution)}
                        className="flex items-center gap-1 text-zinc-300 hover:text-white font-medium"
                        title="Rename Account"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Rename
                      </button>
                      <button
                        onClick={() => {
                          setReconcileId(acc.id);
                          setActualBal(String(acc.balance));
                          setOpeningId(null);
                          setConfirmResetId(null);
                        }}
                        className="flex items-center gap-1 text-zinc-200 hover:text-white font-medium"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Reconcile
                      </button>
                      <button
                        onClick={() => {
                          setConfirmResetId(acc.id);
                          setResetClearRecurring(false);
                          setReconcileId(null);
                          setOpeningId(null);
                          setConfirmDeleteId(null);
                        }}
                        className="flex items-center gap-1 text-amber-300 hover:text-amber-200 font-medium"
                        title="Reset this account ledger to ₹0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Reset
                      </button>
                      {state.accounts.length > 1 && (
                        <button
                          onClick={() => setConfirmDeleteId(acc.id)}
                          className="flex items-center gap-1 text-zinc-500 hover:text-rose-400 font-medium"
                          title="Delete Account"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
