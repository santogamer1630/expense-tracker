import { useState } from 'react';
import { Bot, CheckCircle2, Compass, Lightbulb, Send, Sparkles } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { ChatMessage } from '../types/finance';
import {
  computeHealthScore,
  generateCfoFinancialPlan,
  generateCfoInsights,
  generateCfoRecommendations,
  streamGeminiCfo,
} from '../utils/financeEngine';
import { formatCurrency } from '../utils/formatters';

const QUICK_PROMPTS = [
  'Give me an executive CFO briefing',
  'Build my 2026–2030 financial plan',
  'How long is my cash runway?',
  'Where am I overspending this month?',
  'Can I afford a 60k laptop right now?',
];

export function AiCfoView({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { state, authEnv } = useFinance();
  const geminiEnabled = Boolean(authEnv?.geminiConfigured);
  const { currency, privacyMode } = state.settings;
  const [stepUpPct, setStepUpPct] = useState(10);
  const [returnPct, setReturnPct] = useState(11);

  const health = computeHealthScore(state);
  const insights = generateCfoInsights(state);
  const recommendations = generateCfoRecommendations(state);
  const plan = generateCfoFinancialPlan(state, stepUpPct, returnPct);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'cfo_welcome',
      role: 'assistant',
      content: `Hello ${state.settings.userName}! I'm your **Personal AI CFO** (${
        geminiEnabled ? 'Gemini Live Mode' : 'Local Intelligence Mode'
      }). Your Financial Health Score is **${health.total}/100 (${health.grade})**. Review your personalized recommendations and 2026–2030 plan below, or ask me anything.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      mode: geminiEnabled ? 'gemini' : 'local',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendQuestion = async (text: string) => {
    const q = text.trim();
    if (!q || loading) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: nowTime,
    };
    const botId = `a_${Date.now() + 1}`;
    const placeholderBot: ChatMessage = {
      id: botId,
      role: 'assistant',
      content: 'Analyzing...',
      timestamp: nowTime,
      mode: geminiEnabled ? 'gemini' : 'local',
    };
    setMessages((prev) => [...prev, userMsg, placeholderBot]);
    setInput('');
    setLoading(true);

    const final = await streamGeminiCfo(q, state, (partial, mode) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === botId ? { ...m, content: partial, mode } : m))
      );
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === botId ? { ...m, content: final.text, mode: final.mode } : m))
    );
    setLoading(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Bot className="w-5 h-5 text-zinc-300" /> AI CFO — Recommendations & Planning
          </h2>
          <p className="text-xs text-zinc-400">
            Actionable personal finance recommendations, 2026–2030 wealth roadmap, and live advisory chat
          </p>
        </div>
        <button
          onClick={onOpenSettings}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-500 text-xs text-zinc-200"
        >
          <Sparkles className="w-3.5 h-3.5 text-zinc-300" />
          {geminiEnabled ? 'Gemini Live AI Active' : 'AI Settings'}
        </button>
      </div>

      {/* Health Score + Automated Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-gradient-to-br from-zinc-950/80 to-slate-900 border border-zinc-700 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-zinc-200 font-semibold uppercase tracking-wider">
                CFO Health Score
              </div>
              <div className="text-3xl font-extrabold text-white mt-1">
                {health.total}
                <span className="text-base font-normal text-zinc-400">/100</span>
              </div>
            </div>
            <div className="w-14 h-14 rounded-2xl bg-zinc-800/80 border border-zinc-600 flex items-center justify-center text-2xl font-black text-zinc-200">
              {health.grade}
            </div>
          </div>

          <div className="space-y-2 text-xs">
            {[
              { label: 'Savings Rate', val: health.savingsScore, max: 30, color: 'bg-emerald-500' },
              { label: 'Cash Runway', val: health.runwayScore, max: 30, color: 'bg-zinc-200' },
              { label: 'Budget Discipline', val: health.budgetScore, max: 20, color: 'bg-zinc-400' },
              { label: 'Investments Share', val: health.investmentScore, max: 20, color: 'bg-zinc-500' },
            ].map((item) => (
              <div key={item.label}>
                <div className="flex justify-between text-zinc-300 mb-1">
                  <span>{item.label}</span>
                  <span>
                    {item.val}/{item.max}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${item.color}`}
                    style={{ width: `${(item.val / item.max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 rounded-2xl bg-zinc-950 border border-zinc-800 p-5">
          <h3 className="text-sm font-semibold text-white mb-3">Live Diagnostics & Alerts</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {insights.map((ins) => {
              const border =
                ins.severity === 'good'
                  ? 'border-emerald-500/30'
                  : ins.severity === 'alert'
                    ? 'border-rose-500/35'
                    : ins.severity === 'warning'
                      ? 'border-zinc-700'
                      : 'border-zinc-800';
              return (
                <div key={ins.id} className={`p-3.5 rounded-xl bg-black/80 border ${border}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-white">{ins.title}</div>
                    {ins.metric && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-zinc-900 text-zinc-200 shrink-0">
                        {ins.metric}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">{ins.detail}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* AI CFO Recommendations Engine */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-zinc-300" /> AI CFO Prioritized Recommendations
          </h3>
          <span className="text-xs text-zinc-400">Tailored from your live accounts & spend</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recommendations.map((rec) => (
            <div
              key={rec.id}
              className="rounded-xl bg-black/90 border border-zinc-800 p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                    rec.priority === 'High'
                      ? 'bg-rose-500/20 text-rose-300'
                      : rec.priority === 'Quick Win'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-zinc-800/80 text-zinc-200'
                  }`}
                >
                  {rec.priority} • {rec.category}
                </span>
                <span className="text-xs font-bold text-emerald-400">
                  Impact: {formatCurrency(rec.monthlyImpact, currency, privacyMode)}/mo
                </span>
              </div>
              <div className="text-sm font-semibold text-white">{rec.title}</div>
              <p className="text-xs text-zinc-400 leading-relaxed">{rec.rationale}</p>
              <ul className="space-y-1 pt-1">
                {rec.actionSteps.map((step, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-xs text-zinc-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-zinc-300 shrink-0 mt-0.5" />
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* AI CFO Multi-Year Financial Planner (Through 2030) */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Compass className="w-4 h-4 text-zinc-300" /> AI Financial Planner (Monthly Split & 2026–2030 Roadmap)
            </h3>
            <p className="text-xs text-zinc-400">
              Auto-calculated 50/25/25 monthly blueprint + multi-year compounding milestones through 2030
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-2 text-zinc-300">
              <span>Annual Step-up:</span>
              <select
                value={stepUpPct}
                onChange={(e) => setStepUpPct(Number(e.target.value))}
                className="px-2 py-1 rounded-lg bg-black border border-zinc-800 text-white"
              >
                <option value={0}>0%</option>
                <option value={5}>5%</option>
                <option value={10}>10%</option>
                <option value={15}>15%</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-zinc-300">
              <span>Expected Return:</span>
              <select
                value={returnPct}
                onChange={(e) => setReturnPct(Number(e.target.value))}
                className="px-2 py-1 rounded-lg bg-black border border-zinc-800 text-white"
              >
                <option value={8}>8%</option>
                <option value={11}>11%</option>
                <option value={13}>13%</option>
                <option value={15}>15%</option>
              </select>
            </label>
          </div>
        </div>

        {/* Monthly Allocation Plan */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-black border border-zinc-800">
            <div className="text-[11px] text-zinc-400">Essentials Cap (50%)</div>
            <div className="text-base font-bold text-zinc-200 mt-0.5">
              {formatCurrency(plan.recommendedEssentials, currency, privacyMode)}/mo
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-black border border-zinc-800">
            <div className="text-[11px] text-zinc-400">Lifestyle / GPay Cap (25%)</div>
            <div className="text-base font-bold text-zinc-200 mt-0.5">
              {formatCurrency(plan.recommendedDiscretionary, currency, privacyMode)}/mo
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-black border border-zinc-800">
            <div className="text-[11px] text-zinc-400">Save & Invest Target (25%)</div>
            <div className="text-base font-bold text-emerald-400 mt-0.5">
              {formatCurrency(plan.recommendedSavingsInvest, currency, privacyMode)}/mo
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-black border border-zinc-800">
            <div className="text-[11px] text-zinc-400">6M Emergency Buffer Goal</div>
            <div className="text-base font-bold text-white mt-0.5">
              {formatCurrency(plan.emergencyTarget6M, currency, privacyMode)}
            </div>
            <div className="text-[11px] text-zinc-400">
              {plan.emergencyGap === 0
                ? 'Fully funded ✅'
                : `${plan.monthsToEmergencyTarget} mo to fill gap`}
            </div>
          </div>
        </div>

        {/* Year-by-year table through 2030 */}
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-black text-zinc-400 uppercase text-[11px]">
              <tr>
                <th className="p-3">Year</th>
                <th className="p-3">Projected Liquid</th>
                <th className="p-3">Projected Investments</th>
                <th className="p-3">Combined Balance</th>
                <th className="p-3">CFO Strategic Focus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {plan.milestones2026to2030.map((m) => (
                <tr key={m.year} className="hover:bg-zinc-900/30">
                  <td className="p-3 font-bold text-zinc-200">{m.year}</td>
                  <td className="p-3 text-zinc-200 font-medium">
                    {formatCurrency(m.projectedLiquid, currency, privacyMode)}
                  </td>
                  <td className="p-3 text-zinc-300 font-medium">
                    {formatCurrency(m.projectedInvestments, currency, privacyMode)}
                  </td>
                  <td className="p-3 text-emerald-400 font-bold">
                    {formatCurrency(m.projectedTotalBalance, currency, privacyMode)}
                  </td>
                  <td className="p-3 text-zinc-300">{m.focus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive AI CFO Chat */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 flex flex-col overflow-hidden">
        <div className="p-3 border-b border-zinc-800 flex flex-wrap gap-1.5 bg-black/50">
          {QUICK_PROMPTS.map((p) => (
            <button
              key={p}
              onClick={() => sendQuestion(p)}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-600 text-xs text-zinc-200 transition"
            >
              {p}
            </button>
          ))}
        </div>

        <div className="p-4 space-y-3 max-h-[360px] overflow-y-auto">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs sm:text-sm whitespace-pre-line leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-zinc-200 text-black font-bold'
                    : 'bg-black border border-zinc-800 text-zinc-200'
                }`}
              >
                {m.content}
                <div className="text-[10px] opacity-60 mt-1.5 flex items-center justify-between gap-3">
                  <span>{m.timestamp}</span>
                  {m.mode && <span>{m.mode === 'gemini' ? 'Gemini 2.5 Flash' : 'Local CFO'}</span>}
                </div>
              </div>
            </div>
          ))}
          {loading && (
            <div className="text-xs text-zinc-200 animate-pulse px-2">AI CFO is analyzing your ledger...</div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="p-3 border-t border-zinc-800 flex gap-2 bg-black/60"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask your CFO: e.g. Build my 2030 savings plan or Can I afford ₹45k?"
            className="flex-1 px-3.5 py-2.5 text-sm rounded-xl bg-zinc-950 border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="px-4 py-2.5 rounded-xl bg-zinc-200 hover:bg-white disabled:opacity-50 text-black font-bold text-sm font-semibold flex items-center gap-1.5"
          >
            <Send className="w-4 h-4" /> Ask
          </button>
        </form>
      </div>
    </div>
  );
}
