import * as XLSX from 'xlsx';
import type { FinanceState, Transaction, TransactionType } from '../types/finance';
import { generateId, toISODate } from './formatters';

export function exportFinanceWorkbook(state: FinanceState, format: 'xlsx' | 'csv') {
  const catMap = new Map(state.categories.map((c) => [c.id, c.name]));
  const accMap = new Map(state.accounts.map((a) => [a.id, a.name]));

  const txRows = state.transactions.map((t) => ({
    Date: t.date,
    Time: t.time || '',
    Type: t.type.toUpperCase(),
    Title: t.title,
    Merchant: t.merchant || '',
    Category: catMap.get(t.categoryId) || t.categoryId,
    Account: accMap.get(t.accountId) || t.accountId,
    ToAccount: t.toAccountId ? accMap.get(t.toAccountId) || t.toAccountId : '',
    Amount: t.amount,
    Notes: t.notes || '',
    Tags: (t.tags || []).join(', '),
  }));

  if (format === 'csv') {
    const ws = XLSX.utils.json_to_sheet(txRows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `finpulse-transactions-${toISODate(new Date())}.csv`);
    return;
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows), 'Transactions');

  const accRows = state.accounts.map((a) => ({
    Account: a.name,
    Type: a.type.toUpperCase(),
    Institution: a.institution || '',
    Balance: a.balance,
    Liquid: a.isLiquid ? 'Yes' : 'No',
    Updated: a.updatedAt,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(accRows), 'Accounts');

  const catRows = state.categories.map((c) => ({
    Category: c.name,
    Type: c.type,
    MonthlyBudget: c.monthlyBudget,
    Essential: c.isEssential ? 'Yes' : 'No',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catRows), 'Budgets');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `finpulse-ledger-${toISODate(new Date())}.xlsx`);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function parseImportedSpreadsheet(
  file: File,
  state: FinanceState
): Promise<{ imported: Transaction[]; skippedDuplicates: number }> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

  const existingKeys = new Set(
    state.transactions.map((t) => `${t.date}|${t.amount}|${t.title.trim().toLowerCase()}`)
  );

  const defaultAccountId = state.accounts[0]?.id || 'acc_card';
  const defaultDebitCat = state.categories.find((c) => c.type === 'debit')?.id || 'cat_shopping';
  const defaultCreditCat = state.categories.find((c) => c.type === 'credit')?.id || 'cat_salary';

  const imported: Transaction[] = [];
  let skippedDuplicates = 0;

  for (const row of rows) {
    const normalized: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      normalized[k.trim().toLowerCase()] = String(v ?? '').trim();
    }

    const rawAmount =
      normalized.amount ||
      normalized.debit ||
      normalized.credit ||
      normalized.value ||
      normalized.total ||
      '0';
    const amount = Math.abs(parseFloat(rawAmount.replace(/[^0-9.-]/g, '')));
    if (!amount || Number.isNaN(amount)) continue;

    const rawType = (normalized.type || '').toLowerCase();
    let type: TransactionType = 'debit';
    if (rawType.includes('cred') || rawType.includes('inc') || (!normalized.debit && normalized.credit)) {
      type = 'credit';
    } else if (rawType.includes('trans')) {
      type = 'transfer';
    }

    const rawDate = normalized.date || toISODate(new Date());
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : toISODate(new Date());
    const title =
      normalized.title || normalized.description || normalized.narration || normalized.merchant || 'Imported Entry';
    const merchant = normalized.merchant || title;

    const dedupKey = `${date}|${amount}|${title.trim().toLowerCase()}`;
    if (existingKeys.has(dedupKey)) {
      skippedDuplicates++;
      continue;
    }
    existingKeys.add(dedupKey);

    const catName = (normalized.category || '').toLowerCase();
    const matchedCat =
      state.categories.find((c) => c.name.toLowerCase() === catName || c.name.toLowerCase().includes(catName && catName.length > 2 ? catName : '___'))?.id ||
      (type === 'credit' ? defaultCreditCat : type === 'transfer' ? 'cat_transfer' : defaultDebitCat);

    const accName = (normalized.account || '').toLowerCase();
    const matchedAcc =
      state.accounts.find((a) => a.name.toLowerCase() === accName || (accName && a.name.toLowerCase().includes(accName)))?.id ||
      defaultAccountId;

    imported.push({
      id: generateId('tx'),
      type,
      amount,
      date,
      time: normalized.time || '12:00',
      title,
      merchant,
      categoryId: matchedCat,
      accountId: matchedAcc,
      notes: normalized.notes || 'Imported from spreadsheet',
      source: 'spreadsheet',
      status: 'completed',
      createdAt: new Date().toISOString(),
    });
  }

  return { imported, skippedDuplicates };
}
