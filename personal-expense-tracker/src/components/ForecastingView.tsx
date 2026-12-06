import { useState } from 'react';
import { CalendarRange, Flame, Mountain, RotateCcw, Sliders } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { ScenarioConfig } from '../types/finance';
import {
  computeForecast,
  computeRunway,
  computeYearlyRunwaySeries,
} from '../utils/financeEngine';
import { formatCurrency } from '../utils/formatters';
import {
  ForecastScenarioChart,
  RunwayMountainSpikeChart,
  YearlyRunwayMountainChart,
} from './Charts';

const DEFAULT_SCENARIO: ScenarioConfig = {
  months: 48,
  monthlyIncomeDeltaPct: 0,
  discretionaryCutPct: 0,
  fixedCostDelta: 0,
  newEmiMonthly: 0,
  newEmiMonths: 12,
  oneTimeExpense: 0,
  oneTimeMonth: 2,
  investmentReturnPct: 11,
};

export function ForecastingView() {
  const { state } = useFinance();
  const { currency, privacyMode } = state.settings;
  const [scenario, setScenario] = useState<ScenarioConfig>(DEFAULT_SCENARIO);

  const runway = computeRunway(state);
  const points = computeForecast(state, scenario);
  const yearlyRunways = computeYearlyRunwaySeries(state, scenario);
  const finalPt = points[points.length - 1];

  const applyPreset = (name: 'laptop' | 'hike' | 'sprint' | 'sabbatical') => {
    if (name === 'laptop') {
      setScenario({
        ...DEFAULT_SCENARIO,
        months: scenario.months,
        oneTimeExpense: 65000,
        oneTimeMonth: 1,
        discretionaryCutPct: 15,
      });
    } else if (name === 'hike') {
      setScenario({
        ...DEFAULT_SCENARIO,
        months: scenario.months,
        monthlyIncomeDeltaPct: 20,
      });
    } else if (name === 'sprint') {
      setScenario({
        ...DEFAULT_SCENARIO,
        months: scenario.months,
        discretionaryCutPct: 45,
      });
    } else {
      setScenario({
        ...DEFAULT_SCENARIO,
        months: scenario.months,
        monthlyIncomeDeltaPct: -100,
        discretionaryCutPct: 50,
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Flame className="w-5 h-5 text-zinc-300" /> Cash Runway & Scenario Forecasting (2020–2030)
          </h2>
          <p className="text-xs text-zinc-400">
            Year-by-year Cash Runway (every year 2020–2030) + interactive What-If mountain-spike simulator
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([
            { m: 6, label: '6M' },
            { m: 12, label: '1Y' },
            { m: 24, label: '2Y' },
            { m: 48, label: 'Through 2030' },
          ] as const).map((h) => (
            <button
              key={h.m}
              onClick={() => setScenario((s) => ({ ...s, months: h.m }))}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                scenario.months === h.m
                  ? 'bg-zinc-200 text-black font-bold'
                  : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              {h.label}
            </button>
          ))}
        </div>
      </div>

      {/* Cash Runway Breakdown Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-zinc-950 border border-zinc-700 p-4">
          <div className="text-xs text-zinc-400">Liquid Runway (Total Burn)</div>
          <div className="text-2xl font-bold text-white mt-1">{runway.liquidRunwayMonths} mo</div>
          <div className="text-[11px] text-zinc-400 mt-1">
            Burn: {formatCurrency(runway.avgMonthlyTotalBurn, currency, privacyMode)}/mo
          </div>
        </div>
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Essential-Only Runway</div>
          <div className="text-2xl font-bold text-zinc-200 mt-1">{runway.essentialRunwayMonths} mo</div>
          <div className="text-[11px] text-zinc-400 mt-1">
            Essentials: {formatCurrency(runway.avgMonthlyEssentialBurn, currency, privacyMode)}/mo
          </div>
        </div>
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Total Balance Runway</div>
          <div className="text-2xl font-bold text-zinc-100 mt-1">{runway.totalBalanceRunwayMonths} mo</div>
          <div className="text-[11px] text-zinc-400 mt-1">Liquid + Investments</div>
        </div>
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4">
          <div className="text-xs text-zinc-400">Projected Liquid ({scenario.months}M)</div>
          <div
            className={`text-2xl font-bold mt-1 ${
              (finalPt?.scenarioBalance || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCurrency(finalPt?.scenarioBalance || 0, currency, privacyMode, { compact: true })}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            Combined Bal: {formatCurrency(finalPt?.totalBalanceProjected || 0, currency, privacyMode, { compact: true })}
          </div>
        </div>
      </div>

      {/* Every-Year Runway Mountain Spike Chart (2020–2030) */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-zinc-300" /> Every-Year Cash Runway (2020–2030 Mountain Spikes)
          </h3>
          <span className="text-[11px] text-zinc-400">Runway in months for each year</span>
        </div>

        <YearlyRunwayMountainChart
          yearlyRunways={yearlyRunways}
          currency={currency}
          privacyMode={privacyMode}
        />

        {/* Year-by-Year Runway Table */}
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-black text-zinc-400 uppercase text-[11px]">
              <tr>
                <th className="p-2.5">Year</th>
                <th className="p-2.5 text-right">Liquid Reserve</th>
                <th className="p-2.5 text-right">Monthly Burn</th>
                <th className="p-2.5 text-right">Total Runway</th>
                <th className="p-2.5 text-right">Essential-Only Runway</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {yearlyRunways.map((row) => (
                <tr key={row.year} className="hover:bg-zinc-900/50">
                  <td className="p-2.5 font-semibold text-white">
                    {row.year} {row.isProjected ? <span className="text-[10px] text-zinc-500">(Proj)</span> : null}
                  </td>
                  <td className="p-2.5 text-right text-zinc-200">
                    {formatCurrency(row.liquidCash, currency, privacyMode)}
                  </td>
                  <td className="p-2.5 text-right text-rose-400">
                    {formatCurrency(row.monthlyBurn, currency, privacyMode)}/mo
                  </td>
                  <td className="p-2.5 text-right font-bold text-zinc-100">
                    {row.totalRunwayMonths} mo
                  </td>
                  <td className="p-2.5 text-right font-semibold text-emerald-400">
                    {row.essentialRunwayMonths} mo
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Zero-Income Survival Runway Mountain Spike Chart */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Mountain className="w-4 h-4 text-zinc-300" /> Survival Cash Runway Mountain Spikes (Zero-Income Stress)
          </h3>
          <span className="text-[11px] text-zinc-400">
            Liquid Base: {formatCurrency(runway.liquidCash, currency, privacyMode)}
          </span>
        </div>
        <RunwayMountainSpikeChart runway={runway} currency={currency} privacyMode={privacyMode} />
      </div>

      {/* Multi-Scenario Mountain Chart */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Mountain className="w-4 h-4 text-zinc-300" /> {scenario.months}-Month Scenario Mountain Spikes
          </h3>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => applyPreset('laptop')}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-[11px] text-zinc-200"
            >
              💻 Big Purchase
            </button>
            <button
              onClick={() => applyPreset('hike')}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-[11px] text-zinc-200"
            >
              📈 +20% Income
            </button>
            <button
              onClick={() => applyPreset('sprint')}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-[11px] text-zinc-200"
            >
              ✂️ Lean Mode
            </button>
            <button
              onClick={() => applyPreset('sabbatical')}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-[11px] text-zinc-200"
            >
              🛑 Zero Income Stress
            </button>
          </div>
        </div>
        <ForecastScenarioChart points={points} currency={currency} privacyMode={privacyMode} />
      </div>

      {/* Interactive What-If Controls */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-zinc-300" /> What-If Scenario Controls
          </h3>
          <button
            onClick={() => setScenario((s) => ({ ...DEFAULT_SCENARIO, months: s.months }))}
            className="flex items-center gap-1 text-xs text-zinc-400 hover:text-white"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-zinc-300">Monthly Income Change</span>
              <span className="font-bold text-white">{scenario.monthlyIncomeDeltaPct}%</span>
            </div>
            <input
              type="range"
              min={-100}
              max={100}
              step={5}
              value={scenario.monthlyIncomeDeltaPct}
              onChange={(e) =>
                setScenario((s) => ({ ...s, monthlyIncomeDeltaPct: Number(e.target.value) }))
              }
              className="w-full accent-zinc-300"
            />
          </div>

          <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-zinc-300">Cut Discretionary Spending</span>
              <span className="font-bold text-emerald-300">{scenario.discretionaryCutPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={80}
              step={5}
              value={scenario.discretionaryCutPct}
              onChange={(e) =>
                setScenario((s) => ({ ...s, discretionaryCutPct: Number(e.target.value) }))
              }
              className="w-full accent-zinc-300"
            />
          </div>

          <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-zinc-300">Fixed Cost Change / mo</span>
              <span className="font-bold text-zinc-200">
                {formatCurrency(scenario.fixedCostDelta, currency, privacyMode, { showSign: true })}
              </span>
            </div>
            <input
              type="range"
              min={-10000}
              max={25000}
              step={1000}
              value={scenario.fixedCostDelta}
              onChange={(e) => setScenario((s) => ({ ...s, fixedCostDelta: Number(e.target.value) }))}
              className="w-full accent-zinc-300"
            />
          </div>

          <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-zinc-300">New Monthly EMI</span>
              <span className="font-bold text-rose-300">
                {formatCurrency(scenario.newEmiMonthly, currency, privacyMode)}/mo
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={50000}
              step={1000}
              value={scenario.newEmiMonthly}
              onChange={(e) => setScenario((s) => ({ ...s, newEmiMonthly: Number(e.target.value) }))}
              className="w-full accent-zinc-300"
            />
          </div>

          <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-zinc-300">One-Time Purchase (Month {scenario.oneTimeMonth})</span>
              <span className="font-bold text-rose-300">
                {formatCurrency(scenario.oneTimeExpense, currency, privacyMode)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={250000}
              step={5000}
              value={scenario.oneTimeExpense}
              onChange={(e) => setScenario((s) => ({ ...s, oneTimeExpense: Number(e.target.value) }))}
              className="w-full accent-zinc-300"
            />
          </div>

          <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-zinc-300">Expected Investment CAGR</span>
              <span className="font-bold text-zinc-200">{scenario.investmentReturnPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={20}
              step={1}
              value={scenario.investmentReturnPct}
              onChange={(e) =>
                setScenario((s) => ({ ...s, investmentReturnPct: Number(e.target.value) }))
              }
              className="w-full accent-zinc-300"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
