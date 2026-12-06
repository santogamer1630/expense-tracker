import { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Edit2, Plus, Trash2, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { computeCategoryBreakdown } from '../utils/financeEngine';
import { formatCurrency } from '../utils/formatters';

export function BudgetsView() {
  const { state, addCategory, updateCategory, deleteCategory } = useFinance();
  const { currency, privacyMode } = state.settings;
  const breakdown = computeCategoryBreakdown(state);
  const spentMap = new Map(breakdown.map((b) => [b.category.id, b]));

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🧾');
  const [color, setColor] = useState('#71717a');
  const [budget, setBudget] = useState('5000');
  const [isEssential, setIsEssential] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editIcon, setEditIcon] = useState('');

  const debitCats = state.categories.filter((c) => c.type === 'debit' || c.id === 'cat_invest');
  const totalBudget = debitCats.reduce((s, c) => s + c.monthlyBudget, 0);
  const totalSpent = debitCats.reduce((s, c) => s + (spentMap.get(c.id)?.spent || 0), 0);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    addCategory({
      name: name.trim(),
      icon: icon || '🧾',
      color,
      type: 'debit',
      monthlyBudget: parseFloat(budget) || 0,
      isEssential,
    });
    setName('');
    setBudget('5000');
    setShowAdd(false);
  };

  const startRename = (id: string, curName: string, curIcon: string) => {
    setEditingId(id);
    setEditName(curName);
    setEditIcon(curIcon);
  };

  const saveRename = (id: string) => {
    if (editName.trim()) {
      updateCategory(id, {
        name: editName.trim(),
        icon: editIcon.trim() || '🧾',
      });
    }
    setEditingId(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Categories & Monthly Budgets</h2>
          <p className="text-xs text-zinc-400">
            Rename categories, adjust monthly limits, delete unused items, and tag Essential vs Discretionary
          </p>
        </div>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black text-xs font-bold"
        >
          <Plus className="w-4 h-4" /> New Category
        </button>
      </div>

      {/* Overall Budget Progress */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div>
            <div className="text-xs text-zinc-400">Total Monthly Budget Utilization</div>
            <div className="text-xl font-bold text-white">
              {formatCurrency(totalSpent, currency, privacyMode)}{' '}
              <span className="text-sm font-normal text-zinc-400">
                / {formatCurrency(totalBudget, currency, privacyMode)}
              </span>
            </div>
          </div>
          <div className="text-sm font-semibold text-zinc-200">
            {totalBudget > 0 ? `${((totalSpent / totalBudget) * 100).toFixed(0)}% used` : '—'}
          </div>
        </div>
        <div className="h-2.5 rounded-full bg-zinc-900 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              totalSpent > totalBudget ? 'bg-rose-500' : 'bg-zinc-200'
            }`}
            style={{ width: `${Math.min(100, totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0)}%` }}
          />
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="rounded-2xl bg-zinc-950 border border-zinc-700 p-4 space-y-3"
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <input
              type="text"
              required
              placeholder="Category name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="col-span-2 sm:col-span-1 px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            />
            <input
              type="text"
              placeholder="Emoji icon"
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            />
            <input
              type="number"
              placeholder="Monthly Budget"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
            />
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-10 w-full rounded-xl bg-black border border-zinc-800 p-1"
            />
          </div>
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={isEssential}
                onChange={(e) => setIsEssential(e.target.checked)}
                className="accent-zinc-300"
              />
              Essential expense (included in Essential-only Cash Runway)
            </label>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black text-xs font-bold"
            >
              Add Category
            </button>
          </div>
        </form>
      )}

      {/* Category Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {debitCats.map((cat) => {
          const info = spentMap.get(cat.id);
          const spent = info?.spent || 0;
          const pct = cat.monthlyBudget > 0 ? (spent / cat.monthlyBudget) * 100 : 0;
          const over = cat.monthlyBudget > 0 && spent > cat.monthlyBudget;
          const confirming = confirmDeleteId === cat.id;
          const isEditing = editingId === cat.id;

          return (
            <div
              key={cat.id}
              className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  {isEditing ? (
                    <div className="flex items-center gap-1.5 flex-1">
                      <input
                        type="text"
                        value={editIcon}
                        onChange={(e) => setEditIcon(e.target.value)}
                        className="w-10 px-1.5 py-1.5 text-center text-sm rounded-lg bg-black border border-zinc-700 text-white"
                      />
                      <input
                        type="text"
                        autoFocus
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveRename(cat.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-sm rounded-lg bg-black border border-zinc-700 text-white"
                      />
                      <button
                        onClick={() => saveRename(cat.id)}
                        className="p-1.5 rounded-lg bg-zinc-200 text-black"
                        title="Save name"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="p-1.5 rounded-lg bg-zinc-900 text-zinc-400"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="w-9 h-9 rounded-xl bg-zinc-900 flex items-center justify-center text-lg shrink-0">
                        {cat.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white flex items-center gap-1.5 truncate">
                          <span className="truncate">{cat.name}</span>
                          {over ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                        </div>
                        <button
                          onClick={() => updateCategory(cat.id, { isEssential: !cat.isEssential })}
                          className={`text-[10px] px-2 py-0.5 rounded-full mt-0.5 ${
                            cat.isEssential
                              ? 'bg-zinc-800 text-zinc-200'
                              : 'bg-zinc-900 text-zinc-400'
                          }`}
                        >
                          {cat.isEssential ? 'Essential' : 'Discretionary'} (click to toggle)
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {!isEditing && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="text-right mr-1">
                      <div className="text-sm font-bold text-white">
                        {formatCurrency(spent, currency, privacyMode)}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        of {formatCurrency(cat.monthlyBudget, currency, privacyMode)}
                      </div>
                    </div>
                    <button
                      onClick={() => startRename(cat.id, cat.name, cat.icon)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-900"
                      title="Rename category"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {debitCats.length > 1 && (
                      <button
                        onClick={() => setConfirmDeleteId(confirming ? null : cat.id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                        title="Delete category"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {confirming && (
                <div className="flex items-center justify-between gap-2 bg-rose-950/40 border border-rose-500/30 rounded-xl px-3 py-2 text-xs">
                  <span className="text-rose-200">Delete "{cat.name}"?</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 text-zinc-300"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        deleteCategory(cat.id);
                        setConfirmDeleteId(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}

              <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, pct)}%`,
                    backgroundColor: over ? '#f43f5e' : '#e4e4e7',
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>{pct.toFixed(0)}% used</span>
                <div className="flex items-center gap-1.5">
                  <span>Limit:</span>
                  <input
                    type="number"
                    value={cat.monthlyBudget}
                    onChange={(e) =>
                      updateCategory(cat.id, { monthlyBudget: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-24 px-2 py-1 text-right rounded-lg bg-black border border-zinc-800 text-white text-xs"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
