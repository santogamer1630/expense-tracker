import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  LogOut,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { CurrencyCode, FinanceState } from '../types/finance';
import { testServerGeminiConnection } from '../utils/authClient';
import { toISODate } from '../utils/formatters';
import { exportFinanceWorkbook, parseImportedSpreadsheet } from '../utils/spreadsheet';

export function SettingsModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const {
    state,
    authUser,
    authEnv,
    storageMode,
    browserPersistent,
    changePassword,
    logout,
    logoutAll,
    updateSettings,
    addTransactionsBulk,
    resetAccountLedger,
    clearAllData,
    importFullJson,
    forceSaveNow,
    pullFromCloud,
  } = useFinance();

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);

  const [testingKey, setTestingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetAccId, setResetAccId] = useState(() => state.accounts[0]?.id || '');
  const [confirmAccReset, setConfirmAccReset] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);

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
    setTestingKey(true);
    setKeyStatus(null);
    const result = await testServerGeminiConnection();
    if (!result.available) {
      setKeyStatus('Server Gemini AI is not configured yet (using Local Intelligence Engine).');
    } else if (result.ok) {
      setKeyStatus('Connected ✓ Server Gemini 2.5 Flash proxy is ready.');
    } else {
      setKeyStatus(`Gemini proxy returned HTTP ${result.upstreamStatus ?? 'error'}. Check server configuration.`);
    }
    setTestingKey(false);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    const res = await changePassword(currentPassword, newPassword);
    if (!res.ok) {
      setPwMsg(res.error || 'Could not update password.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setPwMsg(res.message || 'Password updated and other sessions revoked ✓');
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
                <label className="block text-zinc-400 mb-1">Display Name</label>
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

          {/* Data Safety & Cross-Device Sync */}
          <div className="pt-4 border-t border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                Authenticated Cloud Sync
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

            <div className="grid grid-cols-2 gap-2">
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
          </div>

          {/* Account & Session Security */}
          <div className="pt-4 border-t border-zinc-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" /> Account & Session Security
              </div>
              {authUser && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-semibold">
                  {authUser.email} • Verified ✓
                </span>
              )}
            </div>

            {authUser && (
              <div className="text-[11px] text-zinc-400">
                Session expires at{' '}
                <strong className="text-zinc-200">
                  {new Date(authUser.sessionExpiresAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </strong>{' '}
                (HttpOnly HMAC-signed cookie)
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-xs"
                />
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (10+ chars, upper/lower/digit)"
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-xs"
                >
                  Change Password
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    onClose();
                    await logout();
                  }}
                  className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    onClose();
                    await logoutAll();
                  }}
                  className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-semibold"
                >
                  Revoke All Devices
                </button>
              </div>
            </form>

            {pwMsg && (
              <div className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs">
                {pwMsg}
              </div>
            )}
          </div>

          {/* Server-Managed Gemini AI Status */}
          <div className="pt-4 border-t border-zinc-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-zinc-300 font-semibold">
                <KeyRound className="w-3.5 h-3.5 text-zinc-300" /> AI Engine (Server-Managed)
              </label>
              <button
                type="button"
                onClick={handleTestGeminiKey}
                disabled={testingKey}
                className="px-3 py-1.5 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold flex items-center gap-1 shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {testingKey ? 'Testing...' : 'Test AI Connection'}
              </button>
            </div>
            <div className="p-3 rounded-xl bg-black border border-zinc-800 text-[11px] text-zinc-400">
              {authEnv?.geminiConfigured
                ? 'Gemini Live AI is enabled securely on the server (API key is never stored in or sent to the browser).'
                : 'Running Local CFO & Receipt Intelligence Engine. Optional server-side Gemini AI can be enabled in server environment variables.'}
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
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium"
              >
                <Download className="w-3.5 h-3.5" /> Backup JSON
              </button>

              <button
                onClick={() => jsonInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium"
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

            {/* Per-Account Ledger Reset */}
            <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-2">
              <div className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5 text-amber-300" /> Reset Individual Account Ledger
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="Choose account to reset"
                  value={resetAccId || state.accounts[0]?.id || ''}
                  onChange={(e) => {
                    setResetAccId(e.target.value);
                    setConfirmAccReset(false);
                  }}
                  className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                >
                  {state.accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
                {!confirmAccReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmAccReset(true)}
                    className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 font-semibold text-xs shrink-0"
                  >
                    Reset Account Ledger
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmAccReset(false)}
                      className="px-2.5 py-2 rounded-xl bg-zinc-900 text-zinc-300 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = resetAccId || state.accounts[0]?.id;
                        if (targetId) {
                          const targetName = state.accounts.find((a) => a.id === targetId)?.name || 'Account';
                          resetAccountLedger(targetId);
                          setImportStatus(`${targetName} ledger reset to ₹0.`);
                        }
                        setConfirmAccReset(false);
                      }}
                      className="px-3 py-2 rounded-xl bg-amber-500 text-black font-bold text-xs"
                    >
                      Confirm
                    </button>
                  </div>
                )}
              </div>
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
