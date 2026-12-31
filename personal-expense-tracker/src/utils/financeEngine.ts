import type {
  Account,
  Category,
  FinanceState,
  RecurringFrequency,
  RecurringRule,
  ScenarioConfig,
  Transaction,
} from '../types/finance';
import { addDaysISO, formatCurrency, formatMonthLabel, getCurrentMonthKey, toISODate } from './formatters';

export interface MonthlySummary {
  monthKey: string;
  label: string;
  credit: number;
  debit: number;
  transfer: number;
  netSavings: number;
  endingBalance: number;
  isProjected?: boolean;
}

export interface CategoryBreakdown {
  category: Category;
  spent: number;
  budget: number;
  pctOfBudget: number;
  pctOfTotalSpend: number;
  txCount: number;
  status: 'ok' | 'warning' | 'over';
}

export interface RunwayMetrics {
  liquidCash: number;
  totalBalance: number;
  avgMonthlyTotalBurn: number;
  avgMonthlyEssentialBurn: number;
  avgMonthlyIncome: number;
  liquidRunwayMonths: number;
  essentialRunwayMonths: number;
  totalBalanceRunwayMonths: number;
  netMonthlySurplus: number;
  status: 'critical' | 'watch' | 'healthy' | 'fortress';
}

export interface ForecastPoint {
  monthIndex: number;
  monthKey: string;
  label: string;
  baseBalance: number;
  optimisticBalance: number;
  stressBalance: number;
  scenarioBalance: number;
  totalBalanceProjected: number;
}

export interface HealthScoreBreakdown {
  total: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D';
  savingsScore: number;
  runwayScore: number;
  budgetScore: number;
  investmentScore: number;
  label: string;
}

export interface CfoInsight {
  id: string;
  severity: 'good' | 'info' | 'warning' | 'alert';
  title: string;
  detail: string;
  metric?: string;
}

export interface CfoRecommendation {
  id: string;
  priority: 'High' | 'Medium' | 'Quick Win';
  category: string;
  title: string;
  rationale: string;
  monthlyImpact: number;
  actionSteps: string[];
}

export interface CfoFinancialPlan {
  monthlyIncomeEstimate: number;
  recommendedEssentials: number;
  recommendedDiscretionary: number;
  recommendedSavingsInvest: number;
  emergencyTarget6M: number;
  emergencyGap: number;
  monthsToEmergencyTarget: number;
  milestones2026to2030: Array<{
    year: number;
    projectedLiquid: number;
    projectedInvestments: number;
    projectedTotalBalance: number;
    focus: string;
  }>;
}

export function computeBalances(accounts: Account[]) {
  const totalBalance = accounts.reduce((sum, a) => sum + a.balance, 0);
  const liquidCash = accounts
    .filter((a) => a.isLiquid)
    .reduce((sum, a) => sum + a.balance, 0);
  const investments = accounts
    .filter((a) => a.type === 'investment')
    .reduce((sum, a) => sum + a.balance, 0);
  const totalDebt = accounts
    .filter((a) => a.balance < 0)
    .reduce((sum, a) => sum + Math.abs(a.balance), 0);

  return { totalBalance, liquidCash, investments, totalDebt };
}

/**
 * Reconstructs account balances as of a target YYYY-MM-DD date (supports 2020-2030).
 * - Past/current dates: reverses transactions strictly after `asOfDate`.
 * - Future dates: applies future-dated transactions up to `asOfDate` plus monthly surplus projection.
 */
export function computeBalancesAsOf(
  state: FinanceState,
  asOfDate: string,
  includeProjection = false
): {
  accounts: Account[];
  totalBalance: number;
  liquidCash: number;
  investments: number;
  totalDebt: number;
  isProjected: boolean;
} {
  const today = toISODate(new Date());
  const clone = state.accounts.map((a) => ({ ...a }));
  const accMap = new Map(clone.map((a) => [a.id, a]));

  if (asOfDate <= today) {
    // Reverse any transactions dated after asOfDate
    for (const tx of state.transactions) {
      if (tx.date > asOfDate) {
        const src = accMap.get(tx.accountId);
        if (tx.type === 'credit' && src) src.balance -= tx.amount;
        if (tx.type === 'debit' && src) src.balance += tx.amount;
        if (tx.type === 'transfer') {
          if (src) src.balance += tx.amount;
          const dst = tx.toAccountId ? accMap.get(tx.toAccountId) : undefined;
          if (dst) dst.balance -= tx.amount;
        }
      }
    }
    const totals = computeBalances(clone);
    return { accounts: clone, ...totals, isProjected: false };
  }

  // Future date (> today): project monthly surplus from today's month to asOfDate's month
  const todayYear = Number(today.slice(0, 4));
  const todayMonth = Number(today.slice(5, 7));
  const targetYear = Number(asOfDate.slice(0, 4));
  const targetMonth = Number(asOfDate.slice(5, 7));
  const monthsAhead = Math.max(0, (targetYear - todayYear) * 12 + (targetMonth - todayMonth));

  // Apply any logged future transactions between today and asOfDate
  for (const tx of state.transactions) {
    if (tx.date > today && tx.date <= asOfDate) {
      const src = accMap.get(tx.accountId);
      if (tx.type === 'credit' && src) src.balance += tx.amount;
      if (tx.type === 'debit' && src) src.balance -= tx.amount;
      if (tx.type === 'transfer') {
        if (src) src.balance -= tx.amount;
        const dst = tx.toAccountId ? accMap.get(tx.toAccountId) : undefined;
        if (dst) dst.balance += tx.amount;
      }
    }
  }

  if (includeProjection && monthsAhead > 0) {
    const runway = computeRunway(state);
    const primaryLiquid = clone.find((a) => a.isLiquid) || clone[0];
    if (primaryLiquid) {
      primaryLiquid.balance += runway.netMonthlySurplus * monthsAhead;
    }
  }

  const totals = computeBalances(clone);
  return { accounts: clone, ...totals, isProjected: includeProjection && monthsAhead > 0 };
}

export interface YearlyRunwayPoint {
  year: number;
  liquidCash: number;
  monthlyBurn: number;
  essentialBurn: number;
  totalRunwayMonths: number;
  essentialRunwayMonths: number;
  isProjected: boolean;
}

export function computeYearlyRunwaySeries(
  state: FinanceState,
  scenario?: ScenarioConfig
): YearlyRunwayPoint[] {
  const currentYear = new Date().getFullYear();
  const baseRunway = computeRunway(state);
  const years = Array.from({ length: 11 }, (_, i) => 2020 + i);

  return years.map((yr) => {
    const asOfDate = yr === currentYear ? toISODate(new Date()) : `${yr}-12-31`;
    const snap = computeBalancesAsOf(state, asOfDate, true);

    // Calculate year-specific burn if that year has debit transactions, else use baseline burn
    const yrDebits = state.transactions.filter(
      (t) => t.type === 'debit' && t.date.startsWith(`${yr}-`)
    );
    const activeMonthsInYr = new Set(yrDebits.map((t) => t.date.slice(0, 7))).size;
    const catMap = new Map(state.categories.map((c) => [c.id, c]));

    let monthlyBurn = baseRunway.avgMonthlyTotalBurn;
    let essentialBurn = baseRunway.avgMonthlyEssentialBurn;

    if (activeMonthsInYr > 0 && yr <= currentYear) {
      const yrTotalDebit = yrDebits.reduce((s, t) => s + t.amount, 0);
      const yrEssDebit = yrDebits
        .filter((t) => catMap.get(t.categoryId)?.isEssential)
        .reduce((s, t) => s + t.amount, 0);
      monthlyBurn = Math.round(yrTotalDebit / activeMonthsInYr) || baseRunway.avgMonthlyTotalBurn;
      essentialBurn = Math.round(yrEssDebit / activeMonthsInYr) || Math.round(monthlyBurn * 0.65);
    } else if (yr > currentYear && scenario) {
      const disc = Math.max(0, baseRunway.avgMonthlyTotalBurn - baseRunway.avgMonthlyEssentialBurn);
      essentialBurn = Math.max(0, baseRunway.avgMonthlyEssentialBurn + scenario.fixedCostDelta);
      monthlyBurn = Math.round(
        essentialBurn + disc * (1 - scenario.discretionaryCutPct / 100) + scenario.newEmiMonthly
      );
    }

    const totalRunwayMonths =
      monthlyBurn > 0 ? Number((Math.max(0, snap.liquidCash) / monthlyBurn).toFixed(1)) : 0;
    const essentialRunwayMonths =
      essentialBurn > 0 ? Number((Math.max(0, snap.liquidCash) / essentialBurn).toFixed(1)) : 0;

    return {
      year: yr,
      liquidCash: Math.round(snap.liquidCash),
      monthlyBurn,
      essentialBurn,
      totalRunwayMonths,
      essentialRunwayMonths,
      isProjected: yr > currentYear,
    };
  });
}

export function getMonthlyMultiplier(freq: RecurringFrequency): number {
  switch (freq) {
    case 'weekly':
      return 4.33;
    case 'monthly':
      return 1;
    case 'quarterly':
      return 1 / 3;
    case 'yearly':
      return 1 / 12;
  }
}

export function clampDayInMonth(year: number, monthIndex0: number, targetDay: number): string {
  const monthStart = new Date(year, monthIndex0, 1);
  const y = monthStart.getFullYear();
  const m0 = monthStart.getMonth();
  const maxDay = new Date(y, m0 + 1, 0).getDate();
  const clampedDay = Math.max(1, Math.min(Math.round(targetDay) || 1, maxDay));
  return `${y}-${String(m0 + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function extractDayOfMonth(dateStr: string): number {
  const part = Number((dateStr || '').split('-')[2]);
  if (!Number.isFinite(part) || part < 1) return 1;
  return Math.min(31, Math.round(part));
}

export function computeNextDueDateForDay(
  billingDay: number,
  referenceDate = toISODate(new Date())
): string {
  const [yStr, mStr] = referenceDate.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const candidateThisMonth = clampDayInMonth(y, m - 1, billingDay);
  if (candidateThisMonth >= referenceDate) {
    return candidateThisMonth;
  }
  return clampDayInMonth(y, m, billingDay);
}

export function getNextDueDate(
  currentDate: string,
  freq: RecurringFrequency,
  billingDay?: number
): string {
  const [yStr, mStr] = currentDate.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const day = billingDay ?? extractDayOfMonth(currentDate);

  switch (freq) {
    case 'weekly':
      return addDaysISO(currentDate, 7);
    case 'monthly':
      return clampDayInMonth(y, m - 1 + 1, day);
    case 'quarterly':
      return clampDayInMonth(y, m - 1 + 3, day);
    case 'yearly':
      return clampDayInMonth(y, m - 1 + 12, day);
  }
}

export function advanceRecurringPastDate(
  currentDueDate: string,
  freq: RecurringFrequency,
  cutoffDate: string,
  billingDay?: number
): string {
  let next = getNextDueDate(currentDueDate, freq, billingDay);
  let guard = 0;
  while (next <= cutoffDate && guard < 120) {
    next = getNextDueDate(next, freq, billingDay);
    guard += 1;
  }
  return next;
}

export function computeSafeToSpend(state: FinanceState): {
  liquidCash: number;
  upcomingBillsThisMonth: number;
  safeToSpend: number;
  upcomingItems: RecurringRule[];
} {
  const { liquidCash } = computeBalances(state.accounts);
  const today = toISODate(new Date());
  const in30Days = addDaysISO(today, 30);
  const currentMonth = getCurrentMonthKey();

  const upcomingItems = state.recurring
    .filter((r) => r.active && r.type === 'debit' && r.nextDueDate >= today && r.nextDueDate <= in30Days)
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));

  const upcomingBillsThisMonth = state.recurring
    .filter((r) => r.active && r.type === 'debit' && r.nextDueDate.startsWith(currentMonth) && r.nextDueDate >= today)
    .reduce((sum, r) => sum + r.amount, 0);

  return {
    liquidCash,
    upcomingBillsThisMonth,
    safeToSpend: liquidCash - upcomingBillsThisMonth,
    upcomingItems,
  };
}

export function computeMonthStats(transactions: Transaction[], monthKey = getCurrentMonthKey()) {
  const monthTx = transactions.filter((t) => t.date.startsWith(monthKey));
  const credit = monthTx.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount, 0);
  const debit = monthTx.filter((t) => t.type === 'debit').reduce((s, t) => s + t.amount, 0);
  const transfer = monthTx.filter((t) => t.type === 'transfer').reduce((s, t) => s + t.amount, 0);
  const netSavings = credit - debit;
  const savingsRate = credit > 0 ? (netSavings / credit) * 100 : 0;

  return { credit, debit, transfer, netSavings, savingsRate, count: monthTx.length };
}

export interface AccountPeriodMetrics {
  accountId: string;
  directCredit: number;
  transferIn: number;
  totalCredit: number;
  directDebit: number;
  transferOut: number;
  totalDebit: number;
  netChange: number;
  credits: Transaction[];
  debits: Transaction[];
  transfers: Transaction[];
  allTxs: Transaction[];
}

export function computeAccountPeriodMetrics(
  transactions: Transaction[],
  accountId: string,
  periodPrefix = ''
): AccountPeriodMetrics {
  const periodTxs = periodPrefix
    ? transactions.filter((t) => t.date.startsWith(periodPrefix))
    : transactions.filter((t) => t.date >= '2020-01-01' && t.date <= '2030-12-31');

  const credits = periodTxs.filter((t) => t.type === 'credit' && t.accountId === accountId);
  const debits = periodTxs.filter((t) => t.type === 'debit' && t.accountId === accountId);
  const transfers = periodTxs.filter(
    (t) => t.type === 'transfer' && (t.accountId === accountId || t.toAccountId === accountId)
  );
  const allTxs = periodTxs.filter(
    (t) => t.accountId === accountId || (t.type === 'transfer' && t.toAccountId === accountId)
  );

  const directCredit = credits.reduce((s, t) => s + t.amount, 0);
  const transferIn = transfers
    .filter((t) => t.toAccountId === accountId)
    .reduce((s, t) => s + t.amount, 0);
  const directDebit = debits.reduce((s, t) => s + t.amount, 0);
  const transferOut = transfers
    .filter((t) => t.accountId === accountId)
    .reduce((s, t) => s + t.amount, 0);

  return {
    accountId,
    directCredit,
    transferIn,
    totalCredit: directCredit + transferIn,
    directDebit,
    transferOut,
    totalDebit: directDebit + transferOut,
    netChange: directCredit + transferIn - (directDebit + transferOut),
    credits,
    debits,
    transfers,
    allTxs,
  };
}

export function computeAccountAllTimeDelta(transactions: Transaction[], accountId: string): number {
  let delta = 0;
  for (const tx of transactions) {
    if (tx.type === 'credit' && tx.accountId === accountId) {
      delta += tx.amount;
    } else if (tx.type === 'debit' && tx.accountId === accountId) {
      delta -= tx.amount;
    } else if (tx.type === 'transfer') {
      if (tx.accountId === accountId) delta -= tx.amount;
      if (tx.toAccountId === accountId) delta += tx.amount;
    }
  }
  return delta;
}

export function getAccountOpeningBalance(account: Account, transactions: Transaction[]): number {
  if (typeof account.openingBalance === 'number' && Number.isFinite(account.openingBalance)) {
    return account.openingBalance;
  }
  return account.balance - computeAccountAllTimeDelta(transactions, account.id);
}

export function computeMonthlySeries(state: FinanceState, monthCount = 6): MonthlySummary[] {
  const now = new Date();
  const keys: string[] = [];
  for (let i = monthCount - 1; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(toISODate(dt).slice(0, 7));
  }

  const { totalBalance } = computeBalances(state.accounts);

  const monthlyNets = keys.map((k) => {
    const txs = state.transactions.filter((t) => t.date.startsWith(k));
    const credit = txs.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount, 0);
    const debit = txs.filter((t) => t.type === 'debit').reduce((s, t) => s + t.amount, 0);
    const transfer = txs.filter((t) => t.type === 'transfer').reduce((s, t) => s + t.amount, 0);
    return { monthKey: k, credit, debit, transfer, netSavings: credit - debit };
  });

  const endingBalances: number[] = new Array(keys.length).fill(totalBalance);
  let running = totalBalance;
  for (let i = keys.length - 1; i >= 0; i--) {
    endingBalances[i] = running;
    running = running - monthlyNets[i].netSavings;
  }

  return monthlyNets.map((m, idx) => ({
    ...m,
    label: formatMonthLabel(m.monthKey),
    endingBalance: Math.max(0, Math.round(endingBalances[idx])),
  }));
}

/**
 * Multi-year series supporting 2020–2030:
 * - '6M' / '1Y': trailing 6 or 12 months
 * - '2020-2030': yearly mountain peaks from 2020 to 2030 (actuals for past/current years + projected trajectory through 2030)
 * - Specific year (2020..2030): 12 months (Jan–Dec) of that year
 */
export function computeTimelineSeries(
  state: FinanceState,
  range: '6M' | '1Y' | '2020-2030' | number
): MonthlySummary[] {
  if (range === '6M') return computeMonthlySeries(state, 6);
  if (range === '1Y') return computeMonthlySeries(state, 12);

  const currentYear = new Date().getFullYear();
  const currentMonthKey = getCurrentMonthKey();
  const { totalBalance } = computeBalances(state.accounts);
  const runway = computeRunway(state);

  if (range === '2020-2030') {
    const years = Array.from({ length: 11 }, (_, idx) => 2020 + idx);
    let projectedBal = totalBalance;

    return years.map((yr) => {
      const prefix = `${yr}-`;
      const txs = state.transactions.filter((t) => t.date.startsWith(prefix));
      const actualCredit = txs.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount, 0);
      const actualDebit = txs.filter((t) => t.type === 'debit').reduce((s, t) => s + t.amount, 0);
      const actualTransfer = txs.filter((t) => t.type === 'transfer').reduce((s, t) => s + t.amount, 0);

      if (yr <= currentYear) {
        return {
          monthKey: String(yr),
          label: String(yr),
          credit: actualCredit,
          debit: actualDebit,
          transfer: actualTransfer,
          netSavings: actualCredit - actualDebit,
          endingBalance: yr === currentYear ? Math.round(totalBalance) : Math.max(0, Math.round(actualCredit - actualDebit)),
          isProjected: false,
        };
      }

      const projCredit = Math.round(runway.avgMonthlyIncome * 12);
      const projDebit = Math.round(runway.avgMonthlyTotalBurn * 12);
      projectedBal += projCredit - projDebit;

      return {
        monthKey: String(yr),
        label: String(yr),
        credit: actualCredit > 0 ? actualCredit : projCredit,
        debit: actualDebit > 0 ? actualDebit : projDebit,
        transfer: actualTransfer,
        netSavings: (actualCredit || projCredit) - (actualDebit || projDebit),
        endingBalance: Math.max(0, Math.round(projectedBal)),
        isProjected: actualCredit === 0 && actualDebit === 0,
      };
    });
  }

  // Specific year 2020..2030
  const yearNum = Number(range);
  let projBalance = totalBalance;

  return Array.from({ length: 12 }, (_, mIdx) => {
    const mStr = String(mIdx + 1).padStart(2, '0');
    const mk = `${yearNum}-${mStr}`;
    const txs = state.transactions.filter((t) => t.date.startsWith(mk));
    const credit = txs.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount, 0);
    const debit = txs.filter((t) => t.type === 'debit').reduce((s, t) => s + t.amount, 0);
    const transfer = txs.filter((t) => t.type === 'transfer').reduce((s, t) => s + t.amount, 0);
    const isFuture = mk > currentMonthKey;

    if (isFuture && credit === 0 && debit === 0) {
      projBalance += runway.netMonthlySurplus;
      return {
        monthKey: mk,
        label: formatMonthLabel(mk),
        credit: runway.avgMonthlyIncome,
        debit: runway.avgMonthlyTotalBurn,
        transfer: 0,
        netSavings: runway.netMonthlySurplus,
        endingBalance: Math.max(0, Math.round(projBalance)),
        isProjected: true,
      };
    }

    return {
      monthKey: mk,
      label: formatMonthLabel(mk),
      credit,
      debit,
      transfer,
      netSavings: credit - debit,
      endingBalance: Math.max(0, Math.round(mk === currentMonthKey ? totalBalance : credit - debit)),
      isProjected: false,
    };
  });
}

export function computeCategoryBreakdown(
  state: FinanceState,
  monthKey = getCurrentMonthKey()
): CategoryBreakdown[] {
  const debitTxs = state.transactions.filter(
    (t) => t.type === 'debit' && t.date.startsWith(monthKey)
  );
  const totalSpend = debitTxs.reduce((s, t) => s + t.amount, 0);

  return state.categories
    .filter((c) => c.type === 'debit' || c.type === 'both')
    .filter((c) => c.id !== 'cat_transfer')
    .map((category) => {
      const catTxs = debitTxs.filter((t) => t.categoryId === category.id);
      const spent = catTxs.reduce((s, t) => s + t.amount, 0);
      const budget = category.monthlyBudget;
      const pctOfBudget = budget > 0 ? (spent / budget) * 100 : 0;
      const pctOfTotalSpend = totalSpend > 0 ? (spent / totalSpend) * 100 : 0;
      const status: 'ok' | 'warning' | 'over' =
        budget > 0 && spent > budget
          ? 'over'
          : budget > 0 && pctOfBudget >= 80
            ? 'warning'
            : 'ok';

      return {
        category,
        spent,
        budget,
        pctOfBudget,
        pctOfTotalSpend,
        txCount: catTxs.length,
        status,
      };
    })
    .filter((b) => b.spent > 0 || b.budget > 0)
    .sort((a, b) => b.spent - a.spent);
}

export function computeRunway(state: FinanceState): RunwayMetrics {
  const { liquidCash, totalBalance } = computeBalances(state.accounts);
  const categoryMap = new Map(state.categories.map((c) => [c.id, c]));

  const monthKeys = Array.from(new Set(state.transactions.map((t) => t.date.slice(0, 7))))
    .sort()
    .slice(-3);

  let avgMonthlyTotalBurn = 0;
  let avgMonthlyEssentialBurn = 0;
  let avgMonthlyIncome = 0;

  if (monthKeys.length > 0) {
    let totalDebit = 0;
    let totalEssential = 0;
    let totalCredit = 0;

    for (const mk of monthKeys) {
      const txs = state.transactions.filter((t) => t.date.startsWith(mk));
      for (const tx of txs) {
        if (tx.type === 'debit') {
          totalDebit += tx.amount;
          const cat = categoryMap.get(tx.categoryId);
          if (cat?.isEssential) totalEssential += tx.amount;
        } else if (tx.type === 'credit') {
          totalCredit += tx.amount;
        }
      }
    }

    avgMonthlyTotalBurn = totalDebit / monthKeys.length;
    avgMonthlyEssentialBurn = totalEssential / monthKeys.length;
    avgMonthlyIncome = totalCredit / monthKeys.length;
  }

  const recurringBurn = state.recurring
    .filter((r) => r.active && r.type === 'debit')
    .reduce((s, r) => s + r.amount * getMonthlyMultiplier(r.frequency), 0);
  const recurringIncome = state.recurring
    .filter((r) => r.active && r.type === 'credit')
    .reduce((s, r) => s + r.amount * getMonthlyMultiplier(r.frequency), 0);

  if (avgMonthlyTotalBurn === 0) avgMonthlyTotalBurn = recurringBurn || 25000;
  if (avgMonthlyEssentialBurn === 0) avgMonthlyEssentialBurn = avgMonthlyTotalBurn * 0.65;
  if (avgMonthlyIncome === 0) avgMonthlyIncome = recurringIncome;

  const liquidRunwayMonths = avgMonthlyTotalBurn > 0 ? Math.max(0, liquidCash) / avgMonthlyTotalBurn : 99;
  const essentialRunwayMonths =
    avgMonthlyEssentialBurn > 0 ? Math.max(0, liquidCash) / avgMonthlyEssentialBurn : 99;
  const totalBalanceRunwayMonths =
    avgMonthlyTotalBurn > 0 ? Math.max(0, totalBalance) / avgMonthlyTotalBurn : 99;

  const status: RunwayMetrics['status'] =
    liquidRunwayMonths < 3
      ? 'critical'
      : liquidRunwayMonths < 6
        ? 'watch'
        : liquidRunwayMonths < 12
          ? 'healthy'
          : 'fortress';

  return {
    liquidCash,
    totalBalance,
    avgMonthlyTotalBurn: Math.round(avgMonthlyTotalBurn),
    avgMonthlyEssentialBurn: Math.round(avgMonthlyEssentialBurn),
    avgMonthlyIncome: Math.round(avgMonthlyIncome),
    liquidRunwayMonths: Number(liquidRunwayMonths.toFixed(1)),
    essentialRunwayMonths: Number(essentialRunwayMonths.toFixed(1)),
    totalBalanceRunwayMonths: Number(totalBalanceRunwayMonths.toFixed(1)),
    netMonthlySurplus: Math.round(avgMonthlyIncome - avgMonthlyTotalBurn),
    status,
  };
}

export function computeForecast(state: FinanceState, scenario: ScenarioConfig): ForecastPoint[] {
  const runway = computeRunway(state);
  const { liquidCash, investments } = computeBalances(state.accounts);

  const baseIncome = runway.avgMonthlyIncome;
  const essentialBurn = runway.avgMonthlyEssentialBurn;
  const discretionaryBurn = Math.max(0, runway.avgMonthlyTotalBurn - essentialBurn);
  const monthlyInvReturn = scenario.investmentReturnPct / 100 / 12;

  let baseBal = liquidCash;
  let optBal = liquidCash;
  let stressBal = liquidCash;
  let scenBal = liquidCash;
  let invBal = investments;

  const now = new Date();
  const points: ForecastPoint[] = [];

  for (let i = 0; i <= scenario.months; i++) {
    const dt = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const monthKey = toISODate(dt).slice(0, 7);
    const label = i === 0 ? 'Now' : formatMonthLabel(monthKey);

    if (i > 0) {
      baseBal += baseIncome - (essentialBurn + discretionaryBurn);
      optBal += baseIncome * 1.08 - (essentialBurn + discretionaryBurn * 0.85);
      stressBal += baseIncome * 0.85 - (essentialBurn * 1.05 + discretionaryBurn * 1.15);

      const scenIncome = baseIncome * (1 + scenario.monthlyIncomeDeltaPct / 100);
      const scenDiscretionary = discretionaryBurn * (1 - scenario.discretionaryCutPct / 100);
      const scenFixed = essentialBurn + scenario.fixedCostDelta;
      const emi = i <= scenario.newEmiMonths ? scenario.newEmiMonthly : 0;
      const oneTime = i === scenario.oneTimeMonth ? scenario.oneTimeExpense : 0;

      scenBal += scenIncome - scenDiscretionary - scenFixed - emi - oneTime;
      invBal = invBal * (1 + monthlyInvReturn);
    }

    points.push({
      monthIndex: i,
      monthKey,
      label,
      baseBalance: Math.round(baseBal),
      optimisticBalance: Math.round(optBal),
      stressBalance: Math.round(stressBal),
      scenarioBalance: Math.round(scenBal),
      totalBalanceProjected: Math.round(scenBal + invBal),
    });
  }

  return points;
}

export function computeHealthScore(state: FinanceState): HealthScoreBreakdown {
  const monthStats = computeMonthStats(state.transactions);
  const runway = computeRunway(state);
  const budgets = computeCategoryBreakdown(state);
  const { totalBalance, investments } = computeBalances(state.accounts);

  const sr =
    monthStats.credit > 0
      ? monthStats.savingsRate
      : runway.avgMonthlyIncome > 0
        ? (runway.netMonthlySurplus / runway.avgMonthlyIncome) * 100
        : 0;
  const savingsScore = Math.max(0, Math.min(30, Math.round((sr / 35) * 30)));
  const runwayScore = Math.max(0, Math.min(30, Math.round((runway.liquidRunwayMonths / 6) * 30)));

  const budgeted = budgets.filter((b) => b.budget > 0);
  const withinBudget = budgeted.filter((b) => b.spent <= b.budget).length;
  const budgetScore =
    budgeted.length > 0 ? Math.round((withinBudget / budgeted.length) * 20) : 14;

  const invRatio = totalBalance > 0 ? (investments / totalBalance) * 100 : 0;
  const investmentScore = Math.max(0, Math.min(20, Math.round((invRatio / 45) * 20)));

  const total = savingsScore + runwayScore + budgetScore + investmentScore;
  const grade: HealthScoreBreakdown['grade'] =
    total >= 88 ? 'A+' : total >= 76 ? 'A' : total >= 62 ? 'B' : total >= 45 ? 'C' : 'D';
  const label =
    total >= 85
      ? 'CFO Grade: Strong Personal Reserves'
      : total >= 70
        ? 'Healthy Cashflow & Strong Buffers'
        : total >= 55
          ? 'Stable — Trim Variable Leaks'
          : 'Needs Burn-Rate Tightening';

  return {
    total,
    grade,
    savingsScore,
    runwayScore,
    budgetScore,
    investmentScore,
    label,
  };
}

export function generateCfoInsights(state: FinanceState): CfoInsight[] {
  const insights: CfoInsight[] = [];
  const { currency } = state.settings;
  const runway = computeRunway(state);
  const monthStats = computeMonthStats(state.transactions);
  const budgets = computeCategoryBreakdown(state);
  const safe = computeSafeToSpend(state);

  if (monthStats.credit > 0) {
    if (monthStats.savingsRate >= 30) {
      insights.push({
        id: 'ins_sr_good',
        severity: 'good',
        title: `Strong ${monthStats.savingsRate.toFixed(0)}% savings rate this month`,
        detail: `You retained ${formatCurrency(monthStats.netSavings, currency)} after expenses. Route surplus above your emergency buffer into investments.`,
        metric: `${monthStats.savingsRate.toFixed(1)}%`,
      });
    } else if (monthStats.savingsRate < 15) {
      insights.push({
        id: 'ins_sr_warn',
        severity: 'warning',
        title: `Savings rate dipped to ${monthStats.savingsRate.toFixed(0)}%`,
        detail: `Expenses are consuming most inflows. Review discretionary categories like Dining & Shopping.`,
        metric: formatCurrency(monthStats.netSavings, currency),
      });
    }
  }

  const runwayThreshold = state.settings.lowRunwayAlertMonths || 3;
  if (runway.liquidRunwayMonths < runwayThreshold) {
    insights.push({
      id: 'ins_runway_crit',
      severity: 'alert',
      title: `Liquid cash runway is ${runway.liquidRunwayMonths} months (below ${runwayThreshold}m alert)`,
      detail: `Your liquid cash covers ${runway.liquidRunwayMonths} months at current burn (${formatCurrency(runway.avgMonthlyTotalBurn, currency)}/mo). Target ${runwayThreshold}–6 months (${formatCurrency(runway.avgMonthlyTotalBurn * runwayThreshold, currency)}).`,
      metric: `${runway.liquidRunwayMonths} mo`,
    });
  } else {
    insights.push({
      id: 'ins_runway_ok',
      severity: 'info',
      title: `Cash runway: ${runway.liquidRunwayMonths} mo total (${runway.essentialRunwayMonths} mo essential-only)`,
      detail: `Cutting discretionary spend stretches your liquid reserves to ${runway.essentialRunwayMonths} months.`,
      metric: `${runway.essentialRunwayMonths} mo`,
    });
  }

  const overBudgets = budgets.filter((b) => b.status === 'over');
  const nearBudgets = budgets.filter((b) => b.status === 'warning');
  if (overBudgets.length > 0) {
    const top = overBudgets[0];
    insights.push({
      id: 'ins_over_budget',
      severity: 'alert',
      title: `${top.category.name} exceeded monthly budget`,
      detail: `Spent ${formatCurrency(top.spent, currency)} vs ${formatCurrency(top.budget, currency)} (${top.pctOfBudget.toFixed(0)}%).`,
      metric: `+${formatCurrency(top.spent - top.budget, currency)}`,
    });
  } else if (nearBudgets.length > 0) {
    const top = nearBudgets[0];
    insights.push({
      id: 'ins_near_budget',
      severity: 'warning',
      title: `${top.category.name} is at ${top.pctOfBudget.toFixed(0)}% of budget`,
      detail: `${formatCurrency(top.budget - top.spent, currency)} left for the month.`,
      metric: `${top.pctOfBudget.toFixed(0)}%`,
    });
  }

  if (safe.upcomingItems.length > 0) {
    const next7 = safe.upcomingItems.filter((r) => r.nextDueDate <= addDaysISO(toISODate(new Date()), 7));
    if (next7.length > 0) {
      const total7 = next7.reduce((s, r) => s + r.amount, 0);
      insights.push({
        id: 'ins_upcoming',
        severity: 'info',
        title: `${next7.length} recurring bill(s) due in 7 days`,
        detail: `${next7.map((n) => n.title).join(', ')} (${formatCurrency(total7, currency)}). Already reserved in Safe-to-Spend.`,
        metric: formatCurrency(total7, currency),
      });
    }
  }

  return insights;
}

export function generateCfoRecommendations(state: FinanceState): CfoRecommendation[] {
  const recs: CfoRecommendation[] = [];
  const { currency } = state.settings;
  const balances = computeBalances(state.accounts);
  const runway = computeRunway(state);
  const budgets = computeCategoryBreakdown(state);
  const discretionaryBurn = Math.max(0, runway.avgMonthlyTotalBurn - runway.avgMonthlyEssentialBurn);

  if (balances.totalDebt > 0) {
    recs.push({
      id: 'rec_debt',
      priority: 'High',
      category: 'Debt & Card Hygiene',
      title: `Clear ${formatCurrency(balances.totalDebt, currency)} credit card balance before statement due date`,
      rationale: 'Credit card APR (30–42% p.a.) erodes wealth faster than any investment return. Clearing this immediately protects cashflow.',
      monthlyImpact: Math.round(balances.totalDebt * 0.03),
      actionSteps: [
        'Transfer due amount from Primary Bank/Card to Credit Card',
        'Set auto-pay for total amount due rather than minimum due',
      ],
    });
  }

  if (runway.liquidRunwayMonths < 6) {
    const target = runway.avgMonthlyEssentialBurn * 6;
    const gap = Math.max(0, target - balances.liquidCash);
    const monthlySave = Math.max(2000, Math.round(runway.netMonthlySurplus * 0.5));
    recs.push({
      id: 'rec_ef',
      priority: 'High',
      category: 'Emergency Buffer',
      title: `Build liquid reserve by ${formatCurrency(gap, currency)} to hit 6-month essential runway`,
      rationale: `At ${formatCurrency(runway.avgMonthlyEssentialBurn, currency)}/mo essential burn, a 6-month buffer locks in full career & health flexibility.`,
      monthlyImpact: monthlySave,
      actionSteps: [
        `Auto-transfer ${formatCurrency(monthlySave, currency)} on salary day to a high-yield liquid account`,
        'Avoid locking emergency money in illiquid instruments',
      ],
    });
  }

  const topDisc = budgets.find((b) => !b.category.isEssential && b.spent > 0);
  if (topDisc || discretionaryBurn > 0) {
    const cut = Math.round((topDisc?.spent || discretionaryBurn) * 0.2);
    recs.push({
      id: 'rec_disc',
      priority: 'Quick Win',
      category: 'Spend Optimization',
      title: `Trim 20% from ${topDisc ? topDisc.category.name : 'Discretionary Spend'}`,
      rationale: `Capping GPay/UPI impulse orders saves ${formatCurrency(cut, currency)}/mo (${formatCurrency(cut * 12, currency)}/yr) without affecting essentials.`,
      monthlyImpact: cut,
      actionSteps: [
        'Keep GPay wallet topped up only with your weekly discretionary cap',
        'Review recurring subscriptions older than 90 days',
      ],
    });
  }

  const idleCashAbove6M = balances.liquidCash - runway.avgMonthlyTotalBurn * 6;
  const investStep =
    idleCashAbove6M > 20000
      ? Math.round(idleCashAbove6M * 0.5)
      : Math.max(5000, Math.round(Math.max(0, runway.netMonthlySurplus) * 0.45));

  recs.push({
    id: 'rec_sip',
    priority: 'Medium',
    category: 'Wealth & SIP Planning',
    title:
      idleCashAbove6M > 20000
        ? `Deploy ${formatCurrency(investStep, currency)} excess cash into Index/Flexi-Cap SIPs`
        : `Automate ${formatCurrency(investStep, currency)}/mo SIP on the 3rd of each month`,
    rationale: 'Paying yourself first right after salary credit ensures consistent compounding through 2030.',
    monthlyImpact: investStep,
    actionSteps: [
      'Schedule recurring transfer from Bank/Card to Investment account',
      'Increase SIP by 10% every year (step-up SIP)',
    ],
  });

  return recs;
}

export function generateCfoFinancialPlan(
  state: FinanceState,
  stepUpPct = 10,
  targetReturnPct = 11
): CfoFinancialPlan {
  const balances = computeBalances(state.accounts);
  const runway = computeRunway(state);
  const income = Math.max(runway.avgMonthlyIncome, runway.avgMonthlyTotalBurn + 5000);

  // Ideal 50 / 25 / 25 personal cashflow blueprint
  const recommendedEssentials = Math.round(income * 0.5);
  const recommendedDiscretionary = Math.round(income * 0.25);
  const recommendedSavingsInvest = Math.max(0, income - recommendedEssentials - recommendedDiscretionary);

  const emergencyTarget6M = Math.round(runway.avgMonthlyEssentialBurn * 6);
  const emergencyGap = Math.max(0, emergencyTarget6M - balances.liquidCash);
  const monthlyContrib = Math.max(1000, recommendedSavingsInvest * 0.5);
  const monthsToEmergencyTarget = emergencyGap > 0 ? Math.ceil(emergencyGap / monthlyContrib) : 0;

  const currentYear = new Date().getFullYear();
  const years = [2026, 2027, 2028, 2029, 2030].filter((y) => y >= currentYear);
  let liq = balances.liquidCash;
  let inv = balances.investments;
  let annualSavings = Math.max(0, runway.netMonthlySurplus) * 12;

  const milestones2026to2030 = years.map((year, idx) => {
    if (idx > 0) {
      annualSavings = annualSavings * (1 + stepUpPct / 100);
      const toInv = annualSavings * 0.65;
      const toLiq = annualSavings * 0.35;
      liq += toLiq;
      inv = inv * (1 + targetReturnPct / 100) + toInv;
    }
    const focus =
      year === currentYear
        ? 'Lock 6M emergency reserve & clear card dues'
        : year === 2027
          ? 'Step-up SIP +10% & cap discretionary drift'
          : year === 2028
            ? 'Accelerate equity/index compounding'
            : year === 2029
              ? 'Rebalance liquid vs growth allocation'
              : '2030 Financial Independence milestone review';

    return {
      year,
      projectedLiquid: Math.round(liq),
      projectedInvestments: Math.round(inv),
      projectedTotalBalance: Math.round(liq + inv),
      focus,
    };
  });

  return {
    monthlyIncomeEstimate: Math.round(income),
    recommendedEssentials,
    recommendedDiscretionary,
    recommendedSavingsInvest,
    emergencyTarget6M,
    emergencyGap,
    monthsToEmergencyTarget,
    milestones2026to2030,
  };
}

export function answerCfoLocally(question: string, state: FinanceState): string {
  const q = question.toLowerCase();
  const { currency } = state.settings;
  const balances = computeBalances(state.accounts);
  const runway = computeRunway(state);
  const monthStats = computeMonthStats(state.transactions);
  const budgets = computeCategoryBreakdown(state);
  const safe = computeSafeToSpend(state);
  const health = computeHealthScore(state);
  const plan = generateCfoFinancialPlan(state);

  const numMatch = q.match(/(\d+(?:\.\d+)?)\s*(k|l|lakh|lakhs)?/i);
  if ((q.includes('afford') || q.includes('buy') || q.includes('purchase')) && numMatch) {
    let val = parseFloat(numMatch[1]);
    const unit = (numMatch[2] || '').toLowerCase();
    if (unit === 'k') val *= 1000;
    if (unit.startsWith('l')) val *= 100000;

    const afterSafe = safe.safeToSpend - val;
    const newRunway = runway.avgMonthlyTotalBurn > 0 ? (balances.liquidCash - val) / runway.avgMonthlyTotalBurn : 99;
    const verdict =
      afterSafe > runway.avgMonthlyTotalBurn * 2
        ? '✅ Yes, comfortably affordable from liquid cash without hurting your 2-month buffer.'
        : afterSafe > 0
          ? '⚠️ Affordable on paper, but it will tighten your liquid buffer. Consider splitting or deferring 1 month.'
          : '🛑 Not recommended out of liquid cash right now—it exceeds your Safe-to-Spend balance.';

    return [
      `**Affordability Check for ${formatCurrency(val, currency)}**`,
      ``,
      `${verdict}`,
      `• **Current Safe-to-Spend:** ${formatCurrency(safe.safeToSpend, currency)}`,
      `• **Safe-to-Spend After Purchase:** ${formatCurrency(afterSafe, currency)}`,
      `• **Runway Impact:** ${runway.liquidRunwayMonths} mo → ${Math.max(0, newRunway).toFixed(1)} mo`,
    ].join('\n');
  }

  if (q.includes('plan') || q.includes('2030') || q.includes('recommend') || q.includes('roadmap')) {
    const y2030 = plan.milestones2026to2030[plan.milestones2026to2030.length - 1];
    return [
      `**Personal AI CFO Plan (2026–2030)**`,
      `• **Recommended Monthly Split:** Essentials ${formatCurrency(plan.recommendedEssentials, currency)} | Lifestyle ${formatCurrency(plan.recommendedDiscretionary, currency)} | Save & Invest ${formatCurrency(plan.recommendedSavingsInvest, currency)}`,
      `• **6-Month Emergency Target:** ${formatCurrency(plan.emergencyTarget6M, currency)} (${plan.emergencyGap === 0 ? 'Already funded ✅' : `Gap: ${formatCurrency(plan.emergencyGap, currency)}`})`,
      y2030
        ? `• **Projected 2030 Total Balance:** ${formatCurrency(y2030.projectedTotalBalance, currency)} (Liquid: ${formatCurrency(y2030.projectedLiquid, currency)} + Investments: ${formatCurrency(y2030.projectedInvestments, currency)})`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (q.includes('runway') || q.includes('survive') || q.includes('emergency')) {
    return [
      `**Cash Runway Analysis**`,
      `• **Liquid Cash:** ${formatCurrency(balances.liquidCash, currency)} (Cash + Bank/Card + GPay)`,
      `• **Avg Monthly Total Burn:** ${formatCurrency(runway.avgMonthlyTotalBurn, currency)}/mo → **${runway.liquidRunwayMonths} months** runway`,
      `• **Essential-Only Burn:** ${formatCurrency(runway.avgMonthlyEssentialBurn, currency)}/mo → **${runway.essentialRunwayMonths} months** runway`,
      `• **Including Investments (${formatCurrency(balances.investments, currency)}):** **${runway.totalBalanceRunwayMonths} months** total runway.`,
    ].join('\n');
  }

  if (q.includes('overspend') || q.includes('budget') || q.includes('where') || q.includes('top') || q.includes('spend')) {
    const top3 = budgets.slice(0, 4);
    return [
      `**This Month's Spending Breakdown** (Total Debit: ${formatCurrency(monthStats.debit, currency)})`,
      ...top3.map(
        (b) =>
          `• **${b.category.icon} ${b.category.name}:** ${formatCurrency(b.spent, currency)}` +
          (b.budget > 0 ? ` / ${formatCurrency(b.budget, currency)} (${b.pctOfBudget.toFixed(0)}%)` : '')
      ),
      ``,
      `Your overall Financial Health Score is **${health.total}/100 (${health.grade})**.`,
    ].join('\n');
  }

  if (q.includes('gpay') || q.includes('cash') || q.includes('account') || q.includes('balance')) {
    return [
      `**Account Balances & Safe-to-Spend**`,
      ...state.accounts.map((a) => `• **${a.name} (${a.type.toUpperCase()}):** ${formatCurrency(a.balance, currency)}`),
      ``,
      `• **Total Combined Balance:** ${formatCurrency(balances.totalBalance, currency)}`,
      `• **Safe-to-Spend:** ${formatCurrency(safe.safeToSpend, currency)} (after reserving ${formatCurrency(safe.upcomingBillsThisMonth, currency)} in upcoming monthly bills)`,
    ].join('\n');
  }

  return [
    `**AI CFO Executive Summary for ${state.settings.userName}**`,
    `• **Health Score:** ${health.total}/100 (${health.grade}) — ${health.label}`,
    `• **Total Balance:** ${formatCurrency(balances.totalBalance, currency)} (Liquid: ${formatCurrency(balances.liquidCash, currency)}, Invested: ${formatCurrency(balances.investments, currency)})`,
    `• **This Month:** Credit ${formatCurrency(monthStats.credit, currency)} | Debit ${formatCurrency(monthStats.debit, currency)} | Net ${formatCurrency(monthStats.netSavings, currency)}`,
    `• **Cash Runway:** ${runway.liquidRunwayMonths} months total burn (${runway.essentialRunwayMonths} months essentials-only)`,
    `• **Recommended Monthly Save/Invest:** ${formatCurrency(plan.recommendedSavingsInvest, currency)}/mo`,
  ].join('\n');
}

function buildCfoContextSnapshot(state: FinanceState) {
  const balances = computeBalances(state.accounts);
  const runway = computeRunway(state);
  const monthStats = computeMonthStats(state.transactions);
  const budgets = computeCategoryBreakdown(state);
  const safe = computeSafeToSpend(state);
  const recs = generateCfoRecommendations(state);
  const plan = generateCfoFinancialPlan(state);

  return {
    userName: state.settings.userName,
    referredBy: state.settings.referredBy || null,
    currency: state.settings.currency,
    totalBalance: balances.totalBalance,
    liquidCash: balances.liquidCash,
    investments: balances.investments,
    safeToSpend: safe.safeToSpend,
    thisMonth: monthStats,
    runway,
    recommendations: recs,
    plan2026to2030: plan,
    accounts: state.accounts.map((a) => ({ name: a.name, type: a.type, balance: a.balance })),
    topCategories: budgets.slice(0, 6).map((b) => ({
      name: b.category.name,
      spent: b.spent,
      budget: b.budget,
    })),
    recentTransactions: state.transactions.slice(0, 12).map((t) => ({
      date: t.date,
      type: t.type,
      amount: t.amount,
      title: t.title,
      merchant: t.merchant,
    })),
  };
}

export async function askGeminiCfo(
  question: string,
  state: FinanceState
): Promise<{ text: string; mode: 'gemini' | 'local' }> {
  try {
    const res = await fetch('/api/ai?action=cfo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        question,
        userName: state.settings.userName,
        contextSnapshot: buildCfoContextSnapshot(state),
      }),
    });

    if (!res.ok) {
      return { text: answerCfoLocally(question, state), mode: 'local' };
    }

    const data = (await res.json()) as { available?: boolean; text?: string };
    if (data?.available && data.text) {
      return { text: data.text, mode: 'gemini' };
    }
    return { text: answerCfoLocally(question, state), mode: 'local' };
  } catch {
    return {
      text: `${answerCfoLocally(question, state)}\n\n*(Offline or network blocked; used local CFO engine.)*`,
      mode: 'local',
    };
  }
}

export async function streamGeminiCfo(
  question: string,
  state: FinanceState,
  onPartial: (partialText: string, mode: 'gemini' | 'local') => void
): Promise<{ text: string; mode: 'gemini' | 'local' }> {
  const streamText = async (text: string, mode: 'gemini' | 'local') => {
    const words = text.split(/(\s+)/);
    let acc = '';
    for (let i = 0; i < words.length; i += 3) {
      acc += words.slice(i, i + 3).join('');
      onPartial(acc, mode);
      await new Promise((r) => setTimeout(r, 14));
    }
    return { text, mode };
  };

  try {
    const res = await fetch('/api/ai?action=cfo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        question,
        userName: state.settings.userName,
        contextSnapshot: buildCfoContextSnapshot(state),
      }),
    });

    if (!res.ok) {
      return streamText(answerCfoLocally(question, state), 'local');
    }

    const data = (await res.json()) as { available?: boolean; text?: string };
    if (data?.available && data.text) {
      return streamText(data.text, 'gemini');
    }
    return streamText(answerCfoLocally(question, state), 'local');
  } catch {
    return streamText(answerCfoLocally(question, state), 'local');
  }
}
