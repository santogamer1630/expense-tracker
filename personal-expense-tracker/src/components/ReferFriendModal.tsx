import { useState } from 'react';
import { Check, Copy, ExternalLink, Share2, UserPlus, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

export function ReferFriendModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { state } = useFinance();
  const [friendName, setFriendName] = useState('');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams();
  params.set('ref', state.settings.userName || 'Santo');
  if (friendName.trim()) {
    params.set('name', friendName.trim());
  }
  const shareUrl = `${baseUrl}?${params.toString()}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl overflow-hidden max-h-[92dvh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-black">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Share2 className="w-4 h-4 text-zinc-300" /> Refer to a Friend
          </h3>
          <button onClick={onClose} className="p-1 rounded-lg text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <p className="text-zinc-400 leading-relaxed">
            Share your Personal Expense Tracker link with friends. When they open your link, it greets them with{' '}
            <strong className="text-white">their own name</strong> and shows{' '}
            <strong className="text-zinc-200">Referred by {state.settings.userName}</strong>!
          </p>

          <div>
            <label className="block text-zinc-400 mb-1">Friend&apos;s Name (optional — or let them enter it)</label>
            <input
              type="text"
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              placeholder="e.g. Rohan, Ananya, Vikram"
              className="w-full px-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-sm focus:outline-none focus:border-zinc-500"
            />
          </div>

          <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-2">
            <div className="text-[11px] uppercase tracking-wider text-zinc-500">Preview on Friend&apos;s Screen</div>
            <div className="text-sm font-bold text-white flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-emerald-400" />
              Welcome, {friendName.trim() || 'Your Friend'}
            </div>
            <div className="text-[11px] text-zinc-400">
              Invited / Referred by <span className="text-zinc-200 font-semibold">{state.settings.userName}</span>
            </div>
          </div>

          <div>
            <label className="block text-zinc-400 mb-1">Personalized Referral Link</label>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 px-3 py-2 rounded-xl bg-black border border-zinc-800 text-zinc-300 text-xs"
              />
              <button
                onClick={handleCopy}
                className="px-3.5 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold flex items-center gap-1.5 shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="flex justify-between items-center pt-2 border-t border-zinc-800">
            <a
              href={shareUrl}
              target="_blank"
              rel="noreferrer"
              className="text-zinc-300 hover:text-white flex items-center gap-1 underline"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Test link in new tab
            </a>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 font-medium"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReferralWelcomeModal({
  referredBy,
  onAccept,
  onDismiss,
}: {
  referredBy: string;
  onAccept: (friendName: string, startFresh: boolean) => void;
  onDismiss: () => void;
}) {
  const [name, setName] = useState('');
  const [startFresh, setStartFresh] = useState(true);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onAccept(name.trim(), startFresh);
        }}
        className="w-full max-w-md rounded-2xl bg-zinc-950 border border-zinc-700 shadow-2xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wider px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-200">
            Referred by {referredBy}
          </span>
          <button type="button" onClick={onDismiss} className="text-zinc-500 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <h3 className="text-lg font-bold text-white">Welcome to Personal Expense Tracker</h3>
          <p className="text-xs text-zinc-400 mt-1">
            {referredBy} shared this tracker with you. Enter your name so your dashboard and AI assistant greet you personally.
          </p>
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">Your Name</label>
          <input
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your name..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-700 text-white text-sm focus:outline-none focus:border-zinc-400"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={startFresh}
            onChange={(e) => setStartFresh(e.target.checked)}
            className="accent-zinc-200"
          />
          Start with a clean ₹0 personal ledger (uncheck to explore sample data first)
        </label>

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-sm"
        >
          Continue as {name.trim() || 'Guest'}
        </button>
      </form>
    </div>
  );
}
