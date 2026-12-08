import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Heart,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { WishlistItem, WishlistPriority } from '../types/finance';
import { computeRunway } from '../utils/financeEngine';
import { formatCurrency, formatDateLabel, toISODate } from '../utils/formatters';

const WISHLIST_CATEGORIES = [
  'Tech & Electronics',
  'Travel & Trips',
  'Home & Appliances',
  'Vehicle & Gear',
  'Fashion & Lifestyle',
  'Education & Courses',
  'Gifts & Events',
  'Health & Fitness',
  'Other',
];

function sanitizeSafeUrl(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return undefined;
}

export function WishlistView() {
  const {
    state,
    addWishlistItem,
    updateWishlistItem,
    contributeWishlist,
    purchaseWishlistItem,
    deleteWishlistItem,
  } = useFinance();
  const { currency, privacyMode } = state.settings;

  const items = state.wishlist || [];
  const runway = computeRunway(state);
  const accMap = new Map(state.accounts.map((a) => [a.id, a]));

  const [filterMode, setFilterMode] = useState<'active' | 'high' | 'ready' | 'purchased'>('active');
  const [search, setSearch] = useState('');
  const [customAddId, setCustomAddId] = useState<string | null>(null);
  const [customAddAmt, setCustomAddAmt] = useState('');

  // Form state for adding new wishlist plan
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Tech & Electronics');
  const [estimatedPrice, setEstimatedPrice] = useState('');
  const [savedAmount, setSavedAmount] = useState('');
  const [targetDate, setTargetDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 2);
    return toISODate(d);
  });
  const [priority, setPriority] = useState<WishlistPriority>('high');
  const [accountId, setAccountId] = useState(
    () => state.accounts.find((a) => a.isLiquid)?.id || state.accounts[0]?.id || ''
  );
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = name.trim();
    const priceNum = parseFloat(estimatedPrice);
    const savedNum = savedAmount ? parseFloat(savedAmount) : 0;

    if (!cleanName) {
      setFormError('Enter an item name.');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setFormError('Estimated price must be greater than 0.');
      return;
    }
    if (!Number.isFinite(savedNum) || savedNum < 0) {
      setFormError('Saved amount cannot be negative.');
      return;
    }
    if (url.trim() && !sanitizeSafeUrl(url)) {
      setFormError('Link URL must start with https:// or http://.');
      return;
    }

    addWishlistItem({
      name: cleanName,
      category,
      estimatedPrice: priceNum,
      savedAmount: savedNum,
      targetDate,
      priority,
      accountId: accountId || state.accounts[0]?.id || '',
      status: savedNum >= priceNum ? 'ready' : savedNum > 0 ? 'saving' : 'planning',
      url: sanitizeSafeUrl(url),
      notes: notes.trim().slice(0, 240) || undefined,
    });

    setName('');
    setEstimatedPrice('');
    setSavedAmount('');
    setUrl('');
    setNotes('');
  };

  const activeItems = items.filter((w) => w.status !== 'purchased');
  const readyItems = activeItems.filter(
    (w) => w.status === 'ready' || w.savedAmount >= w.estimatedPrice
  );
  const totalTarget = activeItems.reduce((s, w) => s + w.estimatedPrice, 0);
  const totalSaved = activeItems.reduce((s, w) => s + w.savedAmount, 0);
  const totalRemaining = activeItems.reduce(
    (s, w) => s + Math.max(0, w.estimatedPrice - w.savedAmount),
    0
  );

  const filtered = items.filter((item) => {
    if (filterMode === 'active' && item.status === 'purchased') return false;
    if (filterMode === 'high' && (item.status === 'purchased' || item.priority !== 'high')) return false;
    if (
      filterMode === 'ready' &&
      (item.status === 'purchased' ||
        (item.status !== 'ready' && item.savedAmount < item.estimatedPrice))
    ) {
      return false;
    }
    if (filterMode === 'purchased' && item.status !== 'purchased') return false;

    const q = search.trim().toLowerCase();
    if (
      q &&
      !item.name.toLowerCase().includes(q) &&
      !item.category.toLowerCase().includes(q) &&
      !(item.notes || '').toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Heart className="w-5 h-5 text-pink-400" /> Wishlist & Future Buying Planner
          </h2>
          <p className="text-xs text-zinc-400">
            Plan upcoming purchases, allocate savings per item, check affordability against individual accounts, and convert to debits when bought
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Active Wishlist Items</div>
          <div className="text-2xl font-bold text-white mt-1">{activeItems.length}</div>
          <div className="text-[11px] text-zinc-400 mt-1">{readyItems.length} ready to purchase</div>
        </div>
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Total Planned Cost</div>
          <div className="text-2xl font-bold text-white mt-1">
            {formatCurrency(totalTarget, currency, privacyMode)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">Across future buyings</div>
        </div>
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Saved Toward Wishlist</div>
          <div className="text-2xl font-bold text-emerald-400 mt-1">
            {formatCurrency(totalSaved, currency, privacyMode)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {totalTarget > 0 ? `${Math.min(100, Math.round((totalSaved / totalTarget) * 100))}% funded` : '0% funded'}
          </div>
        </div>
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Remaining Needed</div>
          <div className="text-2xl font-bold text-pink-300 mt-1">
            {formatCurrency(totalRemaining, currency, privacyMode)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {runway.netMonthlySurplus > 0
              ? `~${(totalRemaining / runway.netMonthlySurplus).toFixed(1)} mo surplus`
              : 'Track surplus in AI CFO'}
          </div>
        </div>
      </div>

      {/* Add Future Buying Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-pink-400" /> Plan a Future Purchase
          </h3>
        </div>

        {formError && (
          <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Item name (e.g. MacBook Pro, Trip)"
            className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-sm text-white"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-sm text-white"
          >
            {WISHLIST_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="1"
            step="1"
            required
            value={estimatedPrice}
            onChange={(e) => setEstimatedPrice(e.target.value)}
            placeholder="Estimated price (₹)"
            className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-sm text-white"
          />
          <input
            type="number"
            min="0"
            step="1"
            value={savedAmount}
            onChange={(e) => setSavedAmount(e.target.value)}
            placeholder="Already saved (optional ₹)"
            className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-sm text-white"
          />
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-sm text-white"
          />
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as WishlistPriority)}
            className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-sm text-white"
          >
            <option value="high">High Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="low">Low Priority</option>
          </select>
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-sm text-white"
          >
            {state.accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                Pay via: {acc.name} ({formatCurrency(acc.balance, currency, privacyMode, { compact: true })})
              </option>
            ))}
          </select>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Product URL (https://...)"
            className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-sm text-white"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            maxLength={240}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes, specs, or discount timing..."
            className="flex-1 px-3 py-2 rounded-xl bg-black border border-zinc-800 text-sm text-white"
          />
          <button
            type="submit"
            className="px-5 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-xs flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" /> Add to Wishlist
          </button>
        </div>
      </form>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'active', label: `Active (${activeItems.length})` },
              { id: 'high', label: 'High Priority' },
              { id: 'ready', label: `Ready to Buy (${readyItems.length})` },
              { id: 'purchased', label: `Purchased (${items.length - activeItems.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                filterMode === tab.id
                  ? 'bg-zinc-200 text-black font-bold'
                  : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:border-zinc-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search wishlist items..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
          />
        </div>
      </div>

      {/* Wishlist Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-10 text-center text-xs text-zinc-400">
          No wishlist items match this filter yet. Add a future purchase above to start planning!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item: WishlistItem) => {
            const pct =
              item.estimatedPrice > 0
                ? Math.min(100, (item.savedAmount / item.estimatedPrice) * 100)
                : 0;
            const remaining = Math.max(0, item.estimatedPrice - item.savedAmount);
            const linkedAccount = accMap.get(item.accountId);
            const accountBal = linkedAccount?.balance ?? 0;
            const canBuyWithAccount = accountBal >= item.estimatedPrice;
            const isPurchased = item.status === 'purchased';

            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
                  isPurchased
                    ? 'bg-zinc-950/60 border-zinc-800/70 opacity-85'
                    : 'bg-zinc-950/90 border-zinc-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-white truncate">{item.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          item.priority === 'high'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : item.priority === 'medium'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : 'bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        {item.priority}
                      </span>
                      {isPurchased ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                          Purchased {item.purchasedAt ? formatDateLabel(item.purchasedAt) : ''}
                        </span>
                      ) : pct >= 100 ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                          Goal Funded ✓
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>{item.category}</span>
                      <span>•</span>
                      <span>Target {formatDateLabel(item.targetDate)}</span>
                      {item.url && (
                        <>
                          <span>•</span>
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-zinc-300 hover:text-white underline"
                          >
                            Link <ExternalLink className="w-3 h-3" />
                          </a>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => deleteWishlistItem(item.id)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 shrink-0"
                    title="Delete wishlist item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {item.notes && <p className="text-xs text-zinc-400 leading-relaxed">{item.notes}</p>}

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-zinc-300 font-semibold">
                      Saved: {formatCurrency(item.savedAmount, currency, privacyMode)}
                    </span>
                    <span className="text-zinc-400">
                      Price: {formatCurrency(item.estimatedPrice, currency, privacyMode)} ({pct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-black border border-zinc-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        isPurchased || pct >= 100 ? 'bg-emerald-500' : 'bg-pink-400'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {!isPurchased && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black border border-zinc-800 text-[11px]">
                      <span className="text-zinc-400 flex items-center gap-1.5">
                        <Wallet className="w-3.5 h-3.5 text-zinc-300" />
                        {linkedAccount?.name || 'Account'} ({formatCurrency(accountBal, currency, privacyMode)})
                      </span>
                      <span className={canBuyWithAccount ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                        {canBuyWithAccount
                          ? 'Affordable right now'
                          : `Need ${formatCurrency(item.estimatedPrice - accountBal, currency, privacyMode)} more in account`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[500, 2000, 5000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => contributeWishlist(item.id, amt)}
                            className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-semibold text-zinc-200"
                          >
                            +{formatCurrency(amt, currency, false, { compact: true })}
                          </button>
                        ))}
                        {customAddId === item.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const val = parseFloat(customAddAmt);
                              if (val > 0) contributeWishlist(item.id, val);
                              setCustomAddAmt('');
                              setCustomAddId(null);
                            }}
                            className="flex items-center gap-1"
                          >
                            <input
                              type="number"
                              min="1"
                              value={customAddAmt}
                              onChange={(e) => setCustomAddAmt(e.target.value)}
                              placeholder="Amount"
                              className="w-20 px-2 py-1 rounded-lg bg-black border border-zinc-700 text-xs text-white"
                              autoFocus
                            />
                            <button
                              type="submit"
                              className="px-2 py-1 rounded-lg bg-zinc-200 text-black text-[11px] font-bold"
                            >
                              Add
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setCustomAddId(item.id)}
                            className="px-2.5 py-1.5 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300"
                          >
                            Custom +
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {remaining > 0 && (
                          <select
                            aria-label="Priority"
                            value={item.priority}
                            onChange={(e) =>
                              updateWishlistItem(item.id, {
                                priority: e.target.value as WishlistPriority,
                              })
                            }
                            className="px-2 py-1.5 rounded-xl bg-black border border-zinc-800 text-[11px] text-zinc-300"
                          >
                            <option value="high">High</option>
                            <option value="medium">Medium</option>
                            <option value="low">Low</option>
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => purchaseWishlistItem(item.id, item.estimatedPrice, item.accountId)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold flex items-center gap-1.5"
                          title="Mark as purchased and record a debit transaction on the selected account"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>Buy & Log Debit</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {isPurchased && (
                  <div className="flex items-center justify-between text-xs text-emerald-400 pt-1">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> Logged to {linkedAccount?.name || 'account'} ledger
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
