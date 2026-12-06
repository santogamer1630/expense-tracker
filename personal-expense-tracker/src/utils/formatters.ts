import type { CurrencyCode } from '../types/finance';

const LOCALE_MAP: Record<CurrencyCode, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'de-DE',
};

const SYMBOL_MAP: Record<CurrencyCode, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
};

export function getCurrencySymbol(currency: CurrencyCode): string {
  return SYMBOL_MAP[currency] ?? '₹';
}

export function formatCurrency(
  amount: number,
  currency: CurrencyCode = 'INR',
  privacyMode = false,
  options?: { compact?: boolean; showSign?: boolean }
): string {
  const symbol = getCurrencySymbol(currency);
  if (privacyMode) {
    return `${symbol}•••••`;
  }

  const abs = Math.abs(amount);
  const sign = options?.showSign ? (amount > 0 ? '+' : amount < 0 ? '-' : '') : amount < 0 ? '-' : '';

  if (options?.compact) {
    if (currency === 'INR') {
      if (abs >= 10000000) return `${sign}${symbol}${(abs / 10000000).toFixed(2)}Cr`;
      if (abs >= 100000) return `${sign}${symbol}${(abs / 100000).toFixed(2)}L`;
      if (abs >= 1000) return `${sign}${symbol}${(abs / 1000).toFixed(1)}k`;
    } else {
      if (abs >= 1000000) return `${sign}${symbol}${(abs / 1000000).toFixed(2)}M`;
      if (abs >= 1000) return `${sign}${symbol}${(abs / 1000).toFixed(1)}k`;
    }
  }

  const formatted = new Intl.NumberFormat(LOCALE_MAP[currency], {
    maximumFractionDigits: abs % 1 === 0 ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(abs);

  return `${sign}${symbol}${formatted}`;
}

export function formatDateLabel(dateStr: string): string {
  if (!dateStr) return '';
  const today = new Date();
  const todayIso = toISODate(today);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const yesterdayIso = toISODate(yesterday);

  if (dateStr === todayIso) return 'Today';
  if (dateStr === yesterdayIso) return 'Yesterday';

  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: parsed.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(date = new Date()): string {
  return toISODate(date).slice(0, 7);
}

export function addDaysISO(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00`);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

export function addMonthsISO(dateStr: string, months: number): string {
  const dt = new Date(`${dateStr}T00:00:00`);
  dt.setMonth(dt.getMonth() + months);
  return toISODate(dt);
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
