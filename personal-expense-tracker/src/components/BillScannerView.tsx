import { useRef, useState } from 'react';
import { Camera, CheckCircle2, FileImage, Sparkles, Upload } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { ScannedReceipt, TransactionType } from '../types/finance';
import {
  analyzeReceiptWithGeminiOrLocal,
  fileToBase64,
  SAMPLE_RECEIPTS,
} from '../utils/billScanner';

export function BillScannerView({ onSaved }: { onSaved: () => void }) {
  const { state, authEnv, addTransaction, learnMerchantRule } = useFinance();
  const fileRef = useRef<HTMLInputElement>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState<ScannedReceipt | null>(null);
  const [rememberRule, setRememberRule] = useState(() => state.settings.autoLearnMerchantRules ?? true);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setSavedBanner(null);
    setScanning(true);
    try {
      const { base64, mimeType, dataUrl } = await fileToBase64(file);
      if (file.type.startsWith('image/')) {
        setPreviewUrl(dataUrl);
      } else {
        setPreviewUrl(null);
      }
      const res = await analyzeReceiptWithGeminiOrLocal(
        { file, rawText, base64, mimeType, dataUrl },
        state
      );
      setScanned(res);
    } finally {
      setScanning(false);
    }
  };

  const handleAnalyzeText = async (overrideText?: string) => {
    const txt = overrideText ?? rawText;
    if (!txt.trim() && !selectedFile) return;
    setSavedBanner(null);
    setScanning(true);
    try {
      let base64: string | undefined;
      let mimeType: string | undefined;
      if (selectedFile) {
        const b = await fileToBase64(selectedFile);
        base64 = b.base64;
        mimeType = b.mimeType;
      }
      const res = await analyzeReceiptWithGeminiOrLocal(
        { file: selectedFile, rawText: txt, base64, mimeType },
        state
      );
      setScanned(res);
    } finally {
      setScanning(false);
    }
  };

  const handleConfirmSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanned) return;

    addTransaction({
      type: scanned.type,
      amount: Number(scanned.amount) || 0,
      date: scanned.date,
      time: scanned.time,
      title: scanned.title,
      merchant: scanned.merchant,
      categoryId: scanned.categoryId,
      accountId: scanned.accountId,
      notes: scanned.notes,
      receiptImage: previewUrl || undefined,
      source: 'scanner',
      status: 'completed',
    });

    if (rememberRule && scanned.merchant.trim()) {
      learnMerchantRule(scanned.merchant.trim(), scanned.categoryId, scanned.accountId);
    }

    setSavedBanner(`Saved "${scanned.title}" and updated your account balance!`);
    setScanned(null);
    setPreviewUrl(null);
    setRawText('');
    setSelectedFile(null);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <Camera className="w-5 h-5 text-zinc-300" /> Bill & Screenshot Auto-Categorizer
        </h2>
        <p className="text-xs text-zinc-400">
          Upload any GPay/UPI screenshot, paper bill, or paste SMS/receipt text — auto-extracts merchant, amount, account & category
        </p>
      </div>

      {savedBanner && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {savedBanner}
          </span>
          <button onClick={onSaved} className="underline font-semibold">
            View in History →
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Upload & Input Panel */}
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4">
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0] || null;
              handleFileChange(f);
            }}
            className="border-2 border-dashed border-zinc-800 hover:border-zinc-500 rounded-2xl p-6 text-center cursor-pointer bg-black/60 transition"
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*,.pdf,.txt"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
              className="hidden"
            />
            {previewUrl ? (
              <div className="space-y-2">
                <img
                  src={previewUrl}
                  alt="Uploaded bill preview"
                  className="max-h-48 mx-auto rounded-xl border border-zinc-800 object-contain"
                />
                <p className="text-xs text-zinc-200">{selectedFile?.name} — click to replace</p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-900 text-zinc-300 flex items-center justify-center">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-white">
                  Drop screenshot or bill photo here
                </div>
                <div className="text-xs text-zinc-400">
                  Supports PNG, JPG, WebP (GPay, PhonePe, POS receipts, invoices)
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Optional: Paste UPI / Bank SMS or Receipt Text
            </label>
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="e.g. Paid ₹485 to Third Wave Coffee via Google Pay HDFC UPI..."
              className="w-full px-3 py-2 text-xs rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
            />
            <button
              type="button"
              onClick={() => handleAnalyzeText()}
              disabled={scanning || (!rawText.trim() && !selectedFile)}
              className="mt-2 w-full py-2.5 rounded-xl bg-zinc-200 hover:bg-white disabled:opacity-50 text-black font-bold text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              {scanning
                ? 'Analyzing Bill...'
                : authEnv?.geminiConfigured
                  ? 'Analyze with Gemini Vision'
                  : 'Analyze & Auto-Categorize'}
            </button>
          </div>

          {/* 1-Click Samples */}
          <div className="pt-2 border-t border-zinc-800">
            <div className="text-[11px] uppercase tracking-wider text-zinc-400 mb-2">
              Try 1-Click Sample Bills & Screenshots
            </div>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_RECEIPTS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setPreviewUrl(null);
                    setSelectedFile(null);
                    setRawText(s.rawText);
                    handleAnalyzeText(s.rawText);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs text-zinc-200 flex items-center gap-1.5"
                >
                  <FileImage className="w-3.5 h-3.5 text-zinc-300" /> {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Extracted Result & 1-Tap Confirm */}
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5">
          {!scanned ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 text-zinc-400 space-y-2">
              <Sparkles className="w-8 h-8 text-zinc-300/60" />
              <div className="text-sm font-medium text-zinc-200">Waiting for a bill or screenshot</div>
              <p className="text-xs max-w-xs">
                Upload an image or click a sample receipt on the left. Personal Expense Tracker extracts details and learns your Merchant Memory rules.
              </p>
            </div>
          ) : (
            <form onSubmit={handleConfirmSave} className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">Extracted Details</span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-zinc-800/80 text-zinc-200 font-semibold">
                  {scanned.engine === 'gemini' ? 'Gemini Vision' : 'Local AI'} •{' '}
                  {Math.round(scanned.confidence * 100)}% confidence
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Type</label>
                  <select
                    value={scanned.type}
                    onChange={(e) =>
                      setScanned({ ...scanned, type: e.target.value as TransactionType })
                    }
                    className="w-full px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
                  >
                    <option value="debit">Debit (-)</option>
                    <option value="credit">Credit (+)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={scanned.amount}
                    onChange={(e) =>
                      setScanned({ ...scanned, amount: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-xl bg-black border border-zinc-800 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Title</label>
                  <input
                    type="text"
                    required
                    value={scanned.title}
                    onChange={(e) => setScanned({ ...scanned, title: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Merchant</label>
                  <input
                    type="text"
                    value={scanned.merchant}
                    onChange={(e) => setScanned({ ...scanned, merchant: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Auto-Matched Category</label>
                  <select
                    value={scanned.categoryId}
                    onChange={(e) => setScanned({ ...scanned, categoryId: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
                  >
                    {state.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Matched Account</label>
                  <select
                    value={scanned.accountId}
                    onChange={(e) => setScanned({ ...scanned, accountId: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
                  >
                    {state.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Date</label>
                <input
                  type="date"
                  value={scanned.date}
                  onChange={(e) => setScanned({ ...scanned, date: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl bg-black border border-zinc-800 text-white"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberRule}
                  onChange={(e) => setRememberRule(e.target.checked)}
                  className="accent-zinc-300"
                />
                Remember "{scanned.merchant}" → category rule for future scans
              </label>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
              >
                Confirm & Log Transaction
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Merchant Memory Table */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
        <div className="text-xs font-semibold text-zinc-300 mb-2">
          Learned Merchant Memory Rules ({state.merchantRules.length})
        </div>
        <div className="flex flex-wrap gap-2">
          {state.merchantRules.map((r) => {
            const cat = state.categories.find((c) => c.id === r.categoryId);
            return (
              <span
                key={r.id}
                className="px-2.5 py-1 rounded-lg bg-black border border-zinc-800 text-xs text-zinc-300"
              >
                <strong className="text-white">{r.pattern}</strong> → {cat?.icon} {cat?.name}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
