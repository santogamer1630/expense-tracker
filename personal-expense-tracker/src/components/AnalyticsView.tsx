import { useState } from 'react';
import { BarChart3, CalendarRange, Mountain } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  computeCategoryBreakdown,
  computeTimelineSeries,
} from '../utils/financeEngine';
import { formatCurrency } from '../utils/formatters';
import { BalanceTrendChart, CashflowMountainChart, CategoryDonutChart } from './Charts';

const YEARS_2020_2030 = [2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];

export function AnalyticsView() {
  const { state } = useFinance();
  const { currency, privacyMode } = state.settings;
  const [timelineRange, setTimelineRange] = useState<'6M' | '1Y' | '2020-2030' | number>('6M');

  const timelineSeries = computeTimelineSeries(state, timelineRange);
  const breakdown = computeCategoryBreakdown(state);

  const totalCredit = timelineSeries.reduce((s, r) => s + r.credit, 0);
  const totalDebit = timelineSeries.reduce((s, r) => s + r.debit, 0);
  const netPeriod = totalCredit - totalDebit;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-zinc-300" /> Data Representation & Visual Analytics
          </h2>
          <p className="text-xs text-zinc-400">
            Mountain-spike visual summaries of your spending, income, and balance over 2020–2030
          </p>
        </div>
      </div>

      {/* Timeline Control for 2020–2030 Mountain Charts */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-zinc-950 border border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
          <CalendarRange className="w-4 h-4 text-zinc-300" />
          <span>Timeline Range (2020 – 2030)</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['6M', '1Y', '2020-2030'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setTimelineRange(r)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                timelineRange === r
                  ? 'bg-zinc-200 text-black font-bold'
                  : 'bg-black border border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              {r === '2020-2030' ? '2020–2030 Full Span' : r}
            </button>
          ))}
          <select
            value={typeof timelineRange === 'number' ? timelineRange : ''}
            onChange={(e) => {
              if (e.target.value) setTimelineRange(Number(e.target.value));
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs bg-black border border-zinc-800 text-zinc-200"
          >
            <option value="">Pick Year (2020–2030)</option>
            {YEARS_2020_2030.map((yr) => (
              <option key={yr} value={yr}>
                Year {yr}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Period Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Period Total Credit ({timelineRange})</div>
          <div className="text-xl font-bold text-emerald-400 mt-1">
            +{formatCurrency(totalCredit, currency, privacyMode)}
          </div>
        </div>
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Period Total Debit ({timelineRange})</div>
          <div className="text-xl font-bold text-rose-400 mt-1">
            -{formatCurrency(totalDebit, currency, privacyMode)}
          </div>
        </div>
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Period Net Flow</div>
          <div className={`text-xl font-bold mt-1 ${netPeriod >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {formatCurrency(netPeriod, currency, privacyMode, { showSign: true })}
          </div>
        </div>
      </div>

      {/* Large Spacious Mountain Spike Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Mountain className="w-4 h-4 text-zinc-300" /> Credit vs Debit Mountain ({timelineRange})
          </h3>
          <CashflowMountainChart data={timelineSeries} currency={currency} privacyMode={privacyMode} />
        </div>

        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Mountain className="w-4 h-4 text-zinc-300" /> Balance Over Time ({timelineRange})
          </h3>
          <BalanceTrendChart data={timelineSeries} currency={currency} privacyMode={privacyMode} />
        </div>
      </div>

      {/* Category Breakdown + Period Breakdown Table */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="lg:col-span-2 rounded-2xl bg-zinc-950 border border-zinc-800 p-5">
          <h3 className="text-sm font-semibold text-white mb-4">This Month Spending by Category</h3>
          <CategoryDonutChart breakdown={breakdown} currency={currency} privacyMode={privacyMode} />
        </div>

        <div className="lg:col-span-3 rounded-2xl bg-zinc-950 border border-zinc-800 p-5 overflow-x-auto">
          <h3 className="text-sm font-semibold text-white mb-3">Period-by-Period Numbers</h3>
          <table className="w-full text-left text-xs">
            <thead className="bg-black text-zinc-400 uppercase text-[11px]">
              <tr>
                <th className="p-2.5">Period</th>
                <th className="p-2.5 text-right">Credit</th>
                <th className="p-2.5 text-right">Debit</th>
                <th className="p-2.5 text-right">Net</th>
                <th className="p-2.5 text-right">Ending Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {timelineSeries.map((row) => (
                <tr key={row.monthKey} className="hover:bg-zinc-900/50">
                  <td className="p-2.5 font-medium text-zinc-200">
                    {row.label} {row.isProjected ? <span className="text-[10px] text-zinc-500">(Proj)</span> : null}
                  </td>
                  <td className="p-2.5 text-right text-emerald-400">
                    +{formatCurrency(row.credit, currency, privacyMode)}
                  </td>
                  <td className="p-2.5 text-right text-rose-400">
                    -{formatCurrency(row.debit, currency, privacyMode)}
                  </td>
                  <td
                    className={`p-2.5 text-right font-semibold ${
                      row.netSavings >= 0 ? 'text-zinc-200' : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(row.netSavings, currency, privacyMode, { showSign: true })}
                  </td>
                  <td className="p-2.5 text-right font-bold text-white">
                    {formatCurrency(row.endingBalance, currency, privacyMode)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
