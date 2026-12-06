import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { CurrencyCode, FinanceState } from '../types/finance';
import { toISODate } from '../utils/formatters';
import { exportFinanceWorkbook, parseImportedSpreadsheet } from '../utils/spreadsheet';

export function SettingsModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const {
    state,
    storageMode,
    browserPersistent,
    security,
    enablePasscode,
    updateAutoLock,
    disablePasscode,
    lockNow,
    updateSettings,
    addTransactionsBulk,
    clearAllData,
    importFullJson,
    forceSaveNow,
    pullFromCloud,
  } = useFinance();

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);

  const [showKey, setShowKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [newPasscode, setNewPasscode] = useState('');
  const [passcodeHint, setPasscodeHint] = useState(security.hint || '');
  const [autoLockMins, setAutoLockMins] = useState(security.autoLockMinutes ?? 5);
  const [removeCodeInput, setRemoveCodeInput] = useState('');
  const [securityMsg, setSecurityMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `personal-expense-backup-${toISODate(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FinanceState;
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.transactions)) {
        importFullJson(parsed);
        setImportStatus(`Restored full backup (${parsed.transactions.length} entries).`);
      }
    } catch {
      setImportStatus('Invalid JSON backup file.');
    }
    e.target.value = '';
  };

  const handleImportSheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { imported, skippedDuplicates } = await parseImportedSpreadsheet(file, state);
      addTransactionsBulk(imported);
      setImportStatus(
        `Uploaded ${imported.length} transactions from ${file.name} (${skippedDuplicates} duplicates skipped).`
      );
    } catch {
      setImportStatus('Could not read file. Use .xlsx or .csv format.');
    }
    e.target.value = '';
  };

  const handleTestGeminiKey = async () => {
    const key = state.settings.geminiApiKey.trim();
    if (!key) {
      setKeyStatus('Enter an API key first.');
      return;
    }
    setTestingKey(true);
    setKeyStatus(null);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
            generationConfig: { maxOutputTokens: 10 },
          }),
        }
      );
      if (res.ok) {
        setKeyStatus('Connected ✓ Gemini 2.5 Flash is ready.');
      } else {
        setKeyStatus(`API returned HTTP ${res.status}. Check your key.`);
      }
    } catch {
      setKeyStatus('Network error while testing key.');
    } finally {
      setTestingKey(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-xl rounded-t-3xl sm:rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-black shrink-0">
          <h3 className="text-base font-semibold text-white">Personal Expense Tracker — Settings</h3>
          <button onClick={onClose} className="p-1 rounded-lg text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs overflow-y-auto">
          {/* Profile & Currency */}
          <div className="space-y-3">
            <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              Profile & Financial Targets
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-400 mb-1">Your Name</label>
                <input
                  type="text"
                  value={state.settings.userName}
                  onChange={(e) => updateSettings({ userName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Primary Currency</label>
                <select
                  value={state.settings.currency}
                  onChange={(e) => updateSettings({ currency: e.target.value as CurrencyCode })}
                  className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-sm"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Monthly Savings Goal</label>
                <input
                  type="number"
                  value={state.settings.monthlySavingsTarget}
                  onChange={(e) =>
                    updateSettings({ monthlySavingsTarget: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Low Cash Runway Alert (Months)</label>
                <select
                  value={state.settings.lowRunwayAlertMonths}
                  onChange={(e) =>
                    updateSettings({ lowRunwayAlertMonths: Number(e.target.value) || 3 })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-sm"
                >
                  <option value={2}>Alert below 2 months</option>
                  <option value={3}>Alert below 3 months</option>
                  <option value={6}>Alert below 6 months</option>
                  <option value={9}>Alert below 9 months</option>
                  <option value={12}>Alert below 12 months</option>
                </select>
              </div>
            </div>
          </div>

          {/* Defaults & Privacy */}
          <div className="pt-4 border-t border-zinc-800 space-y-3">
            <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" /> Defaults & Smart Automation
            </div>

            <div>
              <label className="block text-zinc-400 mb-1">Default Account for Quick Debit</label>
              <select
                value={state.settings.defaultDebitAccountId}
                onChange={(e) => updateSettings({ defaultDebitAccountId: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-sm"
              >
                {state.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.type.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-black border border-zinc-800 cursor-pointer">
              <span className="text-zinc-200">Auto-learn Merchant Memory from bill scans</span>
              <input
                type="checkbox"
                checked={state.settings.autoLearnMerchantRules}
                onChange={(e) => updateSettings({ autoLearnMerchantRules: e.target.checked })}
                className="w-4 h-4 accent-zinc-200"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-black border border-zinc-800 cursor-pointer">
              <span className="text-zinc-200">Privacy Blur (hide all balances on screen)</span>
              <input
                type="checkbox"
                checked={state.settings.privacyMode}
                onChange={(e) => updateSettings({ privacyMode: e.target.checked })}
                className="w-4 h-4 accent-zinc-200"
              />
            </label>
          </div>

          {/* Cloud & Persistent Storage Sync */}
          <div className="pt-4 border-t border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                Data Safety & Cross-Device Sync
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-semibold">
                {storageMode === 'cloud+browser'
                  ? 'Vercel Cloud + Browser'
                  : storageMode === 'disk+browser'
                    ? 'PC Disk + Browser'
                    : browserPersistent
                      ? 'Persistent Browser Storage'
                      : 'Browser Storage'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={state.settings.syncId || 'santo-ledger'}
                onChange={(e) => updateSettings({ syncId: e.target.value })}
                placeholder="Sync ID (e.g. santo-ledger)"
                className="sm:col-span-1 px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-xs"
              />
              <button
                type="button"
                onClick={async () => {
                  await forceSaveNow();
                  setImportStatus('Synced your data now ✓');
                }}
                className="py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold"
              >
                Push / Save Now
              </button>
              <button
                type="button"
                onClick={async () => {
                  const ok = await pullFromCloud();
                  setImportStatus(ok ? 'Loaded latest saved data ✓' : 'No newer remote data found.');
                }}
                className="py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold"
              >
                Pull Latest
              </button>
            </div>
            <p className="text-[11px] text-zinc-500">
              Your data always saves immediately in persistent browser storage. When deployed on Vercel with Upstash Redis / Vercel KV connected, using the same Sync ID syncs phone & desktop automatically.
            </p>
          </div>

          {/* Website Passcode Protection */}
          <div className="pt-4 border-t border-zinc-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" /> Website & Cloud Protection
              </div>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                  security.enabled
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                {security.enabled ? 'Protected ✓' : 'Unprotected'}
              </span>
            </div>

            {securityMsg && (
              <div className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs">
                {securityMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                value={newPasscode}
                onChange={(e) => setNewPasscode(e.target.value)}
                placeholder={security.enabled ? 'New PIN / Password (to change)' : 'Set PIN / Password (min 4 chars)'}
                className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-xs"
              />
              <input
                type="text"
                value={passcodeHint}
                onChange={(e) => setPasscodeHint(e.target.value)}
                placeholder="Optional hint (e.g. Birth year)"
                className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={autoLockMins}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setAutoLockMins(v);
                  if (security.enabled) updateAutoLock(v);
                }}
                className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-xs"
              >
                <option value={1}>Auto-lock: 1 min</option>
                <option value={5}>Auto-lock: 5 min</option>
                <option value={15}>Auto-lock: 15 min</option>
                <option value={0}>Auto-lock: On tab close only</option>
              </select>

              <button
                type="button"
                onClick={async () => {
                  if (newPasscode.trim().length < 4) {
                    setSecurityMsg('Passcode must be at least 4 characters.');
                    return;
                  }
                  await enablePasscode(newPasscode, passcodeHint, autoLockMins);
                  setNewPasscode('');
                  setSecurityMsg('Website & Cloud API locked with your passcode ✓');
                }}
                className="px-3.5 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                {security.enabled ? 'Update Passcode' : 'Enable Protection'}
              </button>

              {security.enabled && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    lockNow();
                  }}
                  className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold"
                >
                  Lock Screen Now
                </button>
              )}
            </div>

            {security.enabled && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="password"
                  value={removeCodeInput}
                  onChange={(e) => setRemoveCodeInput(e.target.value)}
                  placeholder="Current passcode to disable..."
                  className="flex-1 px-3 py-1.5 rounded-xl bg-black border border-zinc-800 text-white text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await disablePasscode(removeCodeInput);
                    setRemoveCodeInput('');
                    setSecurityMsg(ok ? 'Passcode protection turned off.' : 'Incorrect current passcode.');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-semibold flex items-center gap-1"
                >
                  <Unlock className="w-3.5 h-3.5" /> Disable
                </button>
              </div>
            )}
          </div>

          {/* Gemini AI Key */}
          <div className="pt-4 border-t border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-zinc-300 font-semibold">
                <KeyRound className="w-3.5 h-3.5 text-zinc-300" /> Gemini AI API Key
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-zinc-300 hover:text-white underline"
              >
                Get free key from Google AI Studio →
              </a>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={state.settings.geminiApiKey}
                  onChange={(e) => {
                    updateSettings({ geminiApiKey: e.target.value });
                    setKeyStatus(null);
                  }}
                  placeholder="Paste AIza... key here"
                  className="w-full pl-3 pr-9 py-2 rounded-xl bg-black border border-zinc-800 text-white text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await forceSaveNow();
                  setKeyStatus('API key saved to disk & browser ✓');
                }}
                className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 font-semibold shrink-0"
              >
                Save Key
              </button>
              <button
                type="button"
                onClick={handleTestGeminiKey}
                disabled={testingKey}
                className="px-3 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold flex items-center gap-1 shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {testingKey ? 'Testing...' : 'Test'}
              </button>
            </div>
            {keyStatus && (
              <div className="text-[11px] text-zinc-200 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> {keyStatus}
              </div>
            )}
          </div>

          {/* Upload, Export & Data Management */}
          <div className="pt-4 border-t border-zinc-800 space-y-2.5">
            <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              Upload My Data, Export & Reset
            </div>

            {importStatus && (
              <div className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200">
                {importStatus}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => sheetInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold"
              >
                <Upload className="w-3.5 h-3.5" /> Upload CSV / Excel
              </button>
              <input
                ref={sheetInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleImportSheet}
                className="hidden"
              />

              <button
                onClick={() => exportFinanceWorkbook(state, 'xlsx')}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel (.xlsx)
              </button>

              <button
                onClick={handleExportJson}
                className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium"
              >
                <Download className="w-3.5 h-3.5" /> Backup JSON
              </button>

              <button
                onClick={() => jsonInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium"
              >
                <Upload className="w-3.5 h-3.5" /> Restore JSON
              </button>
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json"
                onChange={handleImportJson}
                className="hidden"
              />
            </div>

            {!confirmReset ? (
              <button
                onClick={() => setConfirmReset(true)}
                className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear All Data (Start Fresh at ₹0)
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40">
                <span className="text-rose-200">Erase all entries & reset balances to ₹0?</span>
                <div className="flex gap-2">
                  <button
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-1 rounded-lg bg-zinc-900 text-zinc-300"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      clearAllData();
                      setConfirmReset(false);
                      onClose();
                    }}
                    className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold"
                  >
                    Confirm Reset
                  </button>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-zinc-800 flex justify-end">
              <button
                type="button"
                onClick={async () => {
                  await forceSaveNow();
                  onClose();
                }}
                className="px-5 py-2.5 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-xs"
              >
                Save Settings & Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
