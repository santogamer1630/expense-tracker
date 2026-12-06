import { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { Transaction, TransactionType } from '../types/finance';
import { formatCurrency, formatDateLabel } from '../utils/formatters';

export function TransactionsView({
  onQuickAdd,
  onEditTx,
}: {
  onQuickAdd: (type: TransactionType) => void;
  onEditTx: (tx: Transaction) => void;
}) {
  const { state, deleteTransaction } = useFinance();
  const { currency, privacyMode } = state.settings;

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const catMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);
  const accMap = useMemo(() => new Map(state.accounts.map((a) => [a.id, a])), [state.accounts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (accountFilter !== 'all' && t.accountId !== accountFilter && t.toAccountId !== accountFilter)
        return false;
      if (categoryFilter !== 'all' && t.categoryId !== categoryFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.merchant || ''} ${t.notes || ''} ${(t.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.transactions, query, typeFilter, accountFilter, categoryFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of filtered) {
      const list = map.get(tx.date) || [];
      list.push(tx);
      map.set(tx.date, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  const totals = useMemo(() => {
    let credit = 0;
    let debit = 0;
    for (const t of filtered) {
      if (t.type === 'credit') credit += t.amount;
      if (t.type === 'debit') debit += t.amount;
    }
    return { credit, debit, net: credit - debit };
  }, [filtered]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Transaction History</h2>
          <p className="text-xs text-zinc-400">
            Mobile-first grouped ledger • Tap any transaction to edit full details
          </p>
        </div>
        <button
          onClick={() => onQuickAdd('debit')}
          className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-xs font-semibold"
        >
          <Plus className="w-4 h-4" /> Add Details
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-3 sm:p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search merchant, title, notes, or #tags..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="flex gap-1 bg-black p-1 rounded-xl border border-zinc-800">
            {(['all', 'credit', 'debit', 'transfer'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium capitalize ${
                  typeFilter === t ? 'bg-zinc-200 text-black font-bold' : 'text-zinc-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white"
          >
            <option value="all">All Accounts</option>
            {state.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white"
          >
            <option value="all">All Categories</option>
            {state.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 text-zinc-400">
          <span>Showing {filtered.length} transactions</span>
          <div className="flex items-center gap-4">
            <span className="text-emerald-400">
              In: +{formatCurrency(totals.credit, currency, privacyMode)}
            </span>
            <span className="text-rose-400">
              Out: -{formatCurrency(totals.debit, currency, privacyMode)}
            </span>
            <span className="text-zinc-200 font-semibold">
              Net: {formatCurrency(totals.net, currency, privacyMode, { showSign: true })}
            </span>
          </div>
        </div>
      </div>

      {/* Grouped Mobile-First List */}
      <div className="space-y-4">
        {grouped.length === 0 && (
          <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-8 text-center text-sm text-zinc-400">
            No matching transactions found.
          </div>
        )}

        {grouped.map(([dateKey, items]) => (
          <div key={dateKey} className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400 px-1">
              {formatDateLabel(dateKey)} ({dateKey})
            </div>
            <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden">
              {items.map((tx) => {
                const cat = catMap.get(tx.categoryId);
                const acc = accMap.get(tx.accountId);
                const toAcc = tx.toAccountId ? accMap.get(tx.toAccountId) : undefined;
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 p-3.5 hover:bg-zinc-900/40 transition"
                  >
                    <div
                      onClick={() => onEditTx(tx)}
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-zinc-900 flex items-center justify-center text-lg shrink-0">
                        {cat?.icon || '💳'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-white truncate">{tx.title}</span>
                          {tx.source === 'scanner' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800/80 text-zinc-200 shrink-0">
                              Scanned
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 truncate mt-0.5">
                          {tx.merchant ? `${tx.merchant} • ` : ''}
                          {acc?.name}
                          {toAcc ? ` → ${toAcc.name}` : ''}
                          {tx.time ? ` • ${tx.time}` : ''}
                        </div>
                        {tx.notes && (
                          <div className="text-[11px] text-zinc-500 truncate mt-0.5">{tx.notes}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div
                        className={`text-sm font-bold ${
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
                      <button
                        onClick={() => deleteTransaction(tx.id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
