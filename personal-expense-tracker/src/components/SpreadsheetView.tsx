import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Trash2, Upload } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { TransactionType } from '../types/finance';
import { toISODate } from '../utils/formatters';
import { exportFinanceWorkbook, parseImportedSpreadsheet } from '../utils/spreadsheet';

export function SpreadsheetView() {
  const {
    state,
    addTransaction,
    addTransactionsBulk,
    updateTransaction,
    deleteTransactionsBulk,
    bulkUpdateCategory,
  } = useFinance();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCat, setBulkCat] = useState('cat_food');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAll = () => {
    if (selectedIds.length === state.transactions.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(state.transactions.map((t) => t.id));
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { imported, skippedDuplicates } = await parseImportedSpreadsheet(file, state);
      addTransactionsBulk(imported);
      setStatusMsg(
        `Imported ${imported.length} rows from ${file.name} (${skippedDuplicates} duplicates skipped).`
      );
    } catch {
      setStatusMsg('Could not parse file. Ensure it is a valid .csv or .xlsx sheet.');
    }
    e.target.value = '';
  };

  const handleQuickAddRow = () => {
    addTransaction({
      type: 'debit',
      amount: 100,
      date: toISODate(new Date()),
      time: new Date().toTimeString().slice(0, 5),
      title: 'New Spreadsheet Entry',
      merchant: '',
      categoryId: 'cat_food',
      accountId: state.accounts[0]?.id || 'acc_card',
      notes: '',
      source: 'spreadsheet',
      status: 'completed',
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" /> Interactive Spreadsheet Ledger
          </h2>
          <p className="text-xs text-zinc-400">
            Edit any cell inline • Bulk tag categories • Import/Export Excel (.xlsx) & CSV
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleQuickAddRow}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" /> Add Row
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold"
          >
            <Upload className="w-3.5 h-3.5" /> Import CSV/XLSX
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={handleImport}
            className="hidden"
          />
          <button
            onClick={() => exportFinanceWorkbook(state, 'xlsx')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> Export Excel (.xlsx)
          </button>
          <button
            onClick={() => exportFinanceWorkbook(state, 'csv')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs flex items-center justify-between">
          <span>{statusMsg}</span>
          <button onClick={() => setStatusMsg(null)} className="underline ml-3">
            Dismiss
          </button>
        </div>
      )}

      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-zinc-950/70 border border-zinc-600 text-xs">
          <span className="text-zinc-200 font-semibold">{selectedIds.length} rows selected</span>
          <div className="flex items-center gap-2">
            <select
              value={bulkCat}
              onChange={(e) => setBulkCat(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-black border border-zinc-800 text-white"
            >
              {state.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                bulkUpdateCategory(selectedIds, bulkCat);
                setSelectedIds([]);
              }}
              className="px-3 py-1.5 rounded-lg bg-zinc-200 text-black font-bold font-semibold"
            >
              Apply Category
            </button>
            <button
              onClick={() => {
                deleteTransactionsBulk(selectedIds);
                setSelectedIds([]);
              }}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600/20 text-rose-300 border border-rose-500/30"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          </div>
        </div>
      )}

      <div className="sm:hidden text-[11px] text-zinc-400 px-1">
        Tip: Swipe the table horizontally to edit all columns on mobile.
      </div>

      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[880px]">
          <thead>
            <tr className="border-b border-zinc-800 bg-black/70 text-[11px] uppercase tracking-wider text-zinc-400">
              <th className="p-3 w-9">
                <input
                  type="checkbox"
                  checked={state.transactions.length > 0 && selectedIds.length === state.transactions.length}
                  onChange={toggleAll}
                  className="accent-zinc-300"
                />
              </th>
              <th className="p-2.5">Date</th>
              <th className="p-2.5">Type</th>
              <th className="p-2.5">Title</th>
              <th className="p-2.5">Merchant</th>
              <th className="p-2.5">Category</th>
              <th className="p-2.5">Account</th>
              <th className="p-2.5 text-right">Amount</th>
              <th className="p-2.5">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-xs">
            {state.transactions.map((tx) => (
              <tr key={tx.id} className="hover:bg-zinc-900/30">
                <td className="p-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(tx.id)}
                    onChange={() => toggleSelect(tx.id)}
                    className="accent-zinc-300"
                  />
                </td>
                <td className="p-1.5">
                  <input
                    type="date"
                    value={tx.date}
                    onChange={(e) => updateTransaction(tx.id, { date: e.target.value })}
                    className="bg-transparent border border-transparent focus:border-zinc-500 rounded px-1.5 py-1 text-zinc-200 focus:bg-black outline-none"
                  />
                </td>
                <td className="p-1.5">
                  <select
                    value={tx.type}
                    onChange={(e) => updateTransaction(tx.id, { type: e.target.value as TransactionType })}
                    className={`rounded px-2 py-1 font-semibold bg-black border border-zinc-800 outline-none ${
                      tx.type === 'credit'
                        ? 'text-emerald-400'
                        : tx.type === 'transfer'
                          ? 'text-zinc-200'
                          : 'text-rose-400'
                    }`}
                  >
                    <option value="debit">DEBIT</option>
                    <option value="credit">CREDIT</option>
                    <option value="transfer">TRANSFER</option>
                  </select>
                </td>
                <td className="p-1.5">
                  <input
                    type="text"
                    value={tx.title}
                    onChange={(e) => updateTransaction(tx.id, { title: e.target.value })}
                    className="w-full min-w-[140px] bg-transparent border border-transparent focus:border-zinc-500 rounded px-2 py-1 text-white focus:bg-black outline-none"
                  />
                </td>
                <td className="p-1.5">
                  <input
                    type="text"
                    value={tx.merchant || ''}
                    placeholder="—"
                    onChange={(e) => updateTransaction(tx.id, { merchant: e.target.value })}
                    className="w-full min-w-[110px] bg-transparent border border-transparent focus:border-zinc-500 rounded px-2 py-1 text-zinc-300 focus:bg-black outline-none"
                  />
                </td>
                <td className="p-1.5">
                  <select
                    value={tx.categoryId}
                    onChange={(e) => updateTransaction(tx.id, { categoryId: e.target.value })}
                    className="bg-black border border-zinc-800 rounded px-2 py-1 text-zinc-200 outline-none"
                  >
                    {state.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-1.5">
                  <select
                    value={tx.accountId}
                    onChange={(e) => updateTransaction(tx.id, { accountId: e.target.value })}
                    className="bg-black border border-zinc-800 rounded px-2 py-1 text-zinc-200 outline-none"
                  >
                    {state.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-1.5 text-right">
                  <input
                    type="number"
                    step="0.01"
                    value={tx.amount}
                    onChange={(e) =>
                      updateTransaction(tx.id, { amount: Math.max(0, parseFloat(e.target.value) || 0) })
                    }
                    className="w-24 text-right bg-transparent border border-transparent focus:border-zinc-500 rounded px-2 py-1 font-bold text-white focus:bg-black outline-none"
                  />
                </td>
                <td className="p-1.5">
                  <input
                    type="text"
                    value={tx.notes || ''}
                    placeholder="Add note..."
                    onChange={(e) => updateTransaction(tx.id, { notes: e.target.value })}
                    className="w-full min-w-[130px] bg-transparent border border-transparent focus:border-zinc-500 rounded px-2 py-1 text-zinc-400 focus:bg-black outline-none"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
