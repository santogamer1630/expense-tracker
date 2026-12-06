import { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

export function LockScreen() {
  const { state, security, remoteLocked, unlockWithPasscode } = useFinance();
  const [passcode, setPasscode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [syncIdInput, setSyncIdInput] = useState(state.settings.syncId || 'santo-ledger');
  const [editSync, setEditSync] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) {
      setError('Enter your PIN or password.');
      return;
    }
    setError(null);
    setUnlocking(true);
    const res = await unlockWithPasscode(passcode, editSync ? syncIdInput : undefined);
    setUnlocking(false);
    if (!res.ok) {
      setError(res.error || 'Incorrect PIN / password.');
    }
  };

  return (
    <div className="min-h-dvh bg-black text-zinc-100 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-zinc-950 border border-zinc-800 shadow-2xl p-6 sm:p-7 space-y-5">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-700 flex items-center justify-center">
            <Lock className="w-6 h-6 text-zinc-100" />
          </div>
          <h1 className="text-lg font-bold text-white">Personal Expense Tracker</h1>
          <p className="text-xs text-zinc-400">
            {remoteLocked
              ? `Cloud ledger "${state.settings.syncId || 'santo-ledger'}" is passcode-protected.`
              : `Protected for ${state.settings.userName}. Enter your PIN or password to unlock.`}
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3.5">
          {editSync && (
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Sync ID</label>
              <input
                type="text"
                value={syncIdInput}
                onChange={(e) => setSyncIdInput(e.target.value)}
                placeholder="santo-ledger"
                className="w-full px-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">PIN / Password</label>
            <div className="relative">
              <input
                type={showCode ? 'text' : 'password'}
                autoFocus
                required
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  setError(null);
                }}
                placeholder="Enter PIN or password..."
                className="w-full pl-3.5 pr-10 py-3 rounded-xl bg-black border border-zinc-800 text-white text-sm focus:outline-none focus:border-zinc-500"
              />
              <button
                type="button"
                onClick={() => setShowCode(!showCode)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {security.hint && (
              <div className="text-[11px] text-zinc-500 mt-1.5 flex items-center gap-1">
                <KeyRound className="w-3 h-3" /> Hint: {security.hint}
              </div>
            )}
          </div>

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={unlocking}
            className="w-full py-3 rounded-xl bg-zinc-200 hover:bg-white disabled:opacity-50 text-black font-bold text-sm flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            {unlocking ? 'Verifying...' : 'Unlock Website'}
          </button>
        </form>

        <div className="pt-2 border-t border-zinc-800/80 text-center">
          <button
            type="button"
            onClick={() => setEditSync(!editSync)}
            className="text-[11px] text-zinc-400 hover:text-white underline"
          >
            {editSync ? 'Use current Sync ID' : 'Connect to a different Sync ID'}
          </button>
        </div>
      </div>
    </div>
  );
}
