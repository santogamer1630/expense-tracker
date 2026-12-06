import { useState } from 'react';
import { Check, CheckCircle2, Plus, Target, Trash2, Users } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatCurrency } from '../utils/formatters';

export function GoalsAndIousView() {
  const { state, addGoal, contributeGoal, deleteGoal, addIOU, settleIOU, deleteIOU } = useFinance();
  const { currency, privacyMode } = state.settings;

  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('');
  const [goalDeadline, setGoalDeadline] = useState('2027-12-31');
  const [goalMsg, setGoalMsg] = useState<string | null>(null);

  const [person, setPerson] = useState('');
  const [iouAmount, setIouAmount] = useState('');
  const [direction, setDirection] = useState<'owed_to_me' | 'i_owe'>('owed_to_me');
  const [iouDesc, setIouDesc] = useState('');
  const [iouMsg, setIouMsg] = useState<string | null>(null);

  const [customContrib, setCustomContrib] = useState<Record<string, string>>({});

  const owedToMe = state.ious
    .filter((i) => !i.settled && i.direction === 'owed_to_me')
    .reduce((s, i) => s + i.amount, 0);
  const iOwe = state.ious
    .filter((i) => !i.settled && i.direction === 'i_owe')
    .reduce((s, i) => s + i.amount, 0);

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const targetVal = parseFloat(goalTarget);
    if (!goalName.trim()) {
      setGoalMsg('Please enter a goal name.');
      return;
    }
    if (!targetVal || targetVal <= 0) {
      setGoalMsg('Please enter a valid target amount greater than 0.');
      return;
    }
    addGoal({
      name: goalName.trim(),
      targetAmount: targetVal,
      currentAmount: Math.max(0, parseFloat(goalCurrent) || 0),
      deadline: goalDeadline || '2027-12-31',
      category: 'Savings',
      color: '#e4e4e7',
    });
    setGoalName('');
    setGoalTarget('');
    setGoalCurrent('');
    setGoalMsg('Goal added and saved!');
  };

  const handleAddIOU = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(iouAmount);
    if (!person.trim()) {
      setIouMsg('Please enter a person name.');
      return;
    }
    if (!amt || amt <= 0) {
      setIouMsg('Please enter a valid amount greater than 0.');
      return;
    }
    addIOU({
      person: person.trim(),
      amount: amt,
      direction,
      description: iouDesc.trim() || 'Shared expense',
      accountId: state.accounts.find((a) => a.type === 'gpay')?.id || state.accounts[0]?.id,
    });
    setPerson('');
    setIouAmount('');
    setIouDesc('');
    setIouMsg('IOU added and saved!');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Savings Goals & Split Expenses (IOUs)</h2>
        <p className="text-xs text-zinc-400">
          Track milestone savings buckets and settle shared bills with friends cleanly
        </p>
      </div>

      {/* Savings Goals */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-400" /> Savings & Wealth Goals
          </h3>
          {goalMsg && (
            <span className="text-xs text-emerald-300 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> {goalMsg}
            </span>
          )}
        </div>

        <form onSubmit={handleAddGoal} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          <input
            type="text"
            required
            placeholder="Goal name (e.g. Emergency Fund)"
            value={goalName}
            onChange={(e) => {
              setGoalName(e.target.value);
              setGoalMsg(null);
            }}
            className="px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white"
          />
          <input
            type="number"
            required
            min="1"
            step="any"
            placeholder="Target amount"
            value={goalTarget}
            onChange={(e) => {
              setGoalTarget(e.target.value);
              setGoalMsg(null);
            }}
            className="px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white"
          />
          <input
            type="number"
            min="0"
            step="any"
            placeholder="Saved so far (optional)"
            value={goalCurrent}
            onChange={(e) => setGoalCurrent(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white"
          />
          <input
            type="date"
            value={goalDeadline}
            onChange={(e) => setGoalDeadline(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white"
          />
          <button
            type="submit"
            className="px-3 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-xs flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Goal
          </button>
        </form>

        {state.goals.length === 0 ? (
          <div className="p-6 rounded-xl bg-black/60 border border-zinc-800/80 text-center text-xs text-zinc-500">
            No savings goals yet. Enter a goal name and target amount above to create one.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {state.goals.map((g) => {
              const pct = g.targetAmount > 0 ? Math.min(100, (g.currentAmount / g.targetAmount) * 100) : 0;
              const customVal = customContrib[g.id] || '';
              return (
                <div key={g.id} className="p-4 rounded-xl bg-black border border-zinc-800 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-white">{g.name}</div>
                      <div className="text-[11px] text-zinc-400">Target {g.deadline}</div>
                    </div>
                    <button
                      onClick={() => deleteGoal(g.id)}
                      className="text-zinc-500 hover:text-rose-400"
                      title="Delete Goal"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="text-sm font-bold text-white">
                    {formatCurrency(g.currentAmount, currency, privacyMode)}{' '}
                    <span className="text-xs font-normal text-zinc-400">
                      / {formatCurrency(g.targetAmount, currency, privacyMode)}
                    </span>
                  </div>

                  <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: '#e4e4e7' }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1 gap-2">
                    <span className="text-zinc-400 shrink-0">{pct.toFixed(0)}%</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="1"
                        placeholder="Amount"
                        value={customVal}
                        onChange={(e) =>
                          setCustomContrib((prev) => ({ ...prev, [g.id]: e.target.value }))
                        }
                        className="w-20 px-2 py-1 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const addAmt = parseFloat(customVal) || 1000;
                          contributeGoal(g.id, addAmt);
                          setCustomContrib((prev) => ({ ...prev, [g.id]: '' }));
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-medium whitespace-nowrap"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Split Expenses / IOUs */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-zinc-300" /> Split Expenses & IOUs
          </h3>
          <div className="flex items-center gap-4 text-xs">
            {iouMsg && (
              <span className="text-emerald-300 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {iouMsg}
              </span>
            )}
            <span className="text-emerald-400">
              Owed to you: {formatCurrency(owedToMe, currency, privacyMode)}
            </span>
            <span className="text-rose-400">
              You owe: {formatCurrency(iOwe, currency, privacyMode)}
            </span>
          </div>
        </div>

        <form onSubmit={handleAddIOU} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          <input
            type="text"
            required
            placeholder="Person name"
            value={person}
            onChange={(e) => {
              setPerson(e.target.value);
              setIouMsg(null);
            }}
            className="px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white"
          />
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as 'owed_to_me' | 'i_owe')}
            className="px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white"
          >
            <option value="owed_to_me">They owe me</option>
            <option value="i_owe">I owe them</option>
          </select>
          <input
            type="number"
            required
            min="1"
            step="any"
            placeholder="Amount"
            value={iouAmount}
            onChange={(e) => {
              setIouAmount(e.target.value);
              setIouMsg(null);
            }}
            className="px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white"
          />
          <input
            type="text"
            placeholder="Note (e.g. Dinner split)"
            value={iouDesc}
            onChange={(e) => setIouDesc(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white"
          />
          <button
            type="submit"
            className="px-3 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-xs"
          >
            Add IOU
          </button>
        </form>

        {state.ious.length === 0 ? (
          <div className="p-6 rounded-xl bg-black/60 border border-zinc-800/80 text-center text-xs text-zinc-500">
            No IOUs yet. Enter a person name and amount above to track who owes whom.
          </div>
        ) : (
          <div className="space-y-2">
            {state.ious.map((iou) => (
              <div
                key={iou.id}
                className={`p-3.5 rounded-xl bg-black border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  iou.settled ? 'opacity-50' : ''
                }`}
              >
                <div>
                  <div className="text-sm font-semibold text-white">
                    {iou.person}{' '}
                    <span
                      className={`text-xs font-normal ${
                        iou.direction === 'owed_to_me' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      ({iou.direction === 'owed_to_me' ? 'owes you' : 'you owe'})
                    </span>
                  </div>
                  <div className="text-xs text-zinc-400">{iou.description}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-white">
                    {formatCurrency(iou.amount, currency, privacyMode)}
                  </span>
                  {!iou.settled ? (
                    <button
                      onClick={() => settleIOU(iou.id, true)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 text-xs font-medium"
                    >
                      <Check className="w-3.5 h-3.5" /> Settle & Log
                    </button>
                  ) : (
                    <span className="text-xs text-emerald-400">Settled</span>
                  )}
                  <button
                    onClick={() => deleteIOU(iou.id)}
                    className="text-zinc-500 hover:text-rose-400"
                    title="Delete IOU"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
