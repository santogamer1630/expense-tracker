import { useState } from 'react';
import type { CurrencyCode } from '../types/finance';
import type { CategoryBreakdown, ForecastPoint, MonthlySummary, RunwayMetrics, YearlyRunwayPoint } from '../utils/financeEngine';
import { formatCurrency } from '../utils/formatters';

function getNearestIndexFromClientX(
  clientX: number,
  svgEl: SVGSVGElement,
  count: number,
  w: number,
  padX: number
): number | null {
  if (count <= 0) return null;
  if (count === 1) return 0;
  const rect = svgEl.getBoundingClientRect();
  if (rect.width <= 0) return 0;
  const svgX = ((clientX - rect.left) / rect.width) * w;
  const usable = w - padX * 2;
  const ratio = Math.max(0, Math.min(1, (svgX - padX) / Math.max(1, usable)));
  return Math.round(ratio * (count - 1));
}

function getNearestIndex(
  e: React.MouseEvent<SVGSVGElement>,
  count: number,
  w: number,
  padX: number
): number | null {
  return getNearestIndexFromClientX(e.clientX, e.currentTarget, count, w, padX);
}

function getNearestTouchIndex(
  e: React.TouchEvent<SVGSVGElement>,
  count: number,
  w: number,
  padX: number
): number | null {
  const touch = e.touches[0];
  if (!touch) return null;
  return getNearestIndexFromClientX(touch.clientX, e.currentTarget, count, w, padX);
}

/**
 * Dual-ridge Mountain Spike chart for Credit vs Debit inflows/outflows (supports 2020-2030 timelines)
 */
export function CashflowMountainChart({
  data,
  currency,
  privacyMode,
}: {
  data: MonthlySummary[];
  currency: CurrencyCode;
  privacyMode: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 560;
  const h = 210;
  const padX = 20;
  const padTop = 22;
  const padBottom = 26;
  const baseLine = h - padBottom;

  const maxVal = Math.max(100, ...data.flatMap((d) => [d.credit, d.debit])) * 1.1;

  const pts = data.map((d, i) => {
    const x = padX + (i / Math.max(1, data.length - 1)) * (w - padX * 2);
    const creditY = baseLine - (d.credit / maxVal) * (baseLine - padTop);
    const debitY = baseLine - (d.debit / maxVal) * (baseLine - padTop);
    return { x, creditY, debitY, item: d };
  });

  const buildMountain = (getY: (p: (typeof pts)[number]) => number) => {
    if (pts.length === 0) return { line: '', area: '' };
    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${getY(p).toFixed(1)}`).join(' ');
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${baseLine} L ${pts[0].x.toFixed(1)} ${baseLine} Z`;
    return { line, area };
  };

  const creditMtn = buildMountain((p) => p.creditY);
  const debitMtn = buildMountain((p) => p.debitY);
  const activePt = hoverIdx !== null ? pts[hoverIdx] : null;

  return (
    <div className="w-full relative">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs text-zinc-400">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-zinc-200">
            <span className="w-2.5 h-2.5 rotate-45 bg-emerald-400 inline-block" /> Credit Peaks
          </span>
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="w-2.5 h-2.5 rotate-45 bg-rose-400 inline-block" /> Debit Peaks
          </span>
        </div>
        <span className="text-[11px] text-zinc-500">Hover anywhere on chart</span>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-52 overflow-visible cursor-crosshair select-none touch-pan-y"
          onMouseMove={(e) => setHoverIdx(getNearestIndex(e, pts.length, w, padX))}
          onMouseLeave={() => setHoverIdx(null)}
          onTouchStart={(e) => setHoverIdx(getNearestTouchIndex(e, pts.length, w, padX))}
          onTouchMove={(e) => setHoverIdx(getNearestTouchIndex(e, pts.length, w, padX))}
        >
          <defs>
            <linearGradient id="creditPeakGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="debitPeakGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75, 1].map((g) => {
            const y = baseLine - g * (baseLine - padTop);
            return (
              <line
                key={g}
                x1={padX}
                y1={y}
                x2={w - padX}
                y2={y}
                stroke="rgba(161,161,170,0.12)"
                strokeDasharray="3 3"
              />
            );
          })}

          <line x1={padX} y1={baseLine} x2={w - padX} y2={baseLine} stroke="rgba(161,161,170,0.28)" />

          <path d={creditMtn.area} fill="url(#creditPeakGrad)" />
          <path d={debitMtn.area} fill="url(#debitPeakGrad)" />

          <path d={creditMtn.line} fill="none" stroke="#34d399" strokeWidth="2.1" strokeLinejoin="miter" />
          <path d={debitMtn.line} fill="none" stroke="#fb7185" strokeWidth="2.1" strokeLinejoin="miter" />

          {activePt && (
            <line
              x1={activePt.x}
              y1={padTop - 8}
              x2={activePt.x}
              y2={baseLine}
              stroke="rgba(255,255,255,0.65)"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          )}

          {pts.map((p, i) => {
            const active = hoverIdx === i;
            return (
              <g key={p.item.monthKey}>
                <line
                  x1={p.x}
                  y1={Math.min(p.creditY, p.debitY)}
                  x2={p.x}
                  y2={baseLine}
                  stroke={active ? 'rgba(255,255,255,0.75)' : 'rgba(161,161,170,0.16)'}
                  strokeWidth={active ? '1.8' : '1'}
                />
                {active && (
                  <>
                    <circle cx={p.x} cy={p.creditY} r="9" fill="rgba(52,211,153,0.22)" />
                    <circle cx={p.x} cy={p.debitY} r="9" fill="rgba(251,113,133,0.22)" />
                  </>
                )}
                <polygon
                  points={`${p.x},${p.creditY - (active ? 6.5 : 4)} ${p.x + (active ? 5.5 : 3.5)},${p.creditY + (active ? 4 : 2.5)} ${p.x - (active ? 5.5 : 3.5)},${p.creditY + (active ? 4 : 2.5)}`}
                  fill="#34d399"
                />
                <polygon
                  points={`${p.x},${p.debitY - (active ? 6.5 : 4)} ${p.x + (active ? 5.5 : 3.5)},${p.debitY + (active ? 4 : 2.5)} ${p.x - (active ? 5.5 : 3.5)},${p.debitY + (active ? 4 : 2.5)}`}
                  fill="#fb7185"
                />
                <text
                  x={p.x}
                  y={h - 6}
                  textAnchor="middle"
                  className={`text-[9.5px] ${active ? 'fill-white font-bold' : 'fill-zinc-400'}`}
                >
                  {p.item.label}
                </text>
              </g>
            );
          })}
        </svg>

        {activePt && (
          <div
            className="pointer-events-none absolute top-1 z-20 rounded-xl bg-black/95 border border-zinc-700 px-3 py-2 text-xs shadow-2xl min-w-[165px]"
            style={{
              left: `${Math.min(72, Math.max(4, (activePt.x / w) * 100 - 12))}%`,
            }}
          >
            <div className="font-bold text-white mb-1">
              {activePt.item.label} {activePt.item.isProjected ? '(Projected)' : ''}
            </div>
            <div className="flex justify-between gap-3 text-emerald-400">
              <span>Credit:</span>
              <span className="font-semibold">+{formatCurrency(activePt.item.credit, currency, privacyMode)}</span>
            </div>
            <div className="flex justify-between gap-3 text-rose-400">
              <span>Debit:</span>
              <span className="font-semibold">-{formatCurrency(activePt.item.debit, currency, privacyMode)}</span>
            </div>
            <div className="flex justify-between gap-3 text-zinc-200 border-t border-zinc-800 mt-1 pt-1">
              <span>Net:</span>
              <span className="font-bold">
                {formatCurrency(activePt.item.netSavings, currency, privacyMode, { showSign: true })}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Sharp Monochrome Mountain-Spike Chart for Total Balance Over Time (2020–2030)
 */
export function BalanceTrendChart({
  data,
  currency,
  privacyMode,
}: {
  data: MonthlySummary[];
  currency: CurrencyCode;
  privacyMode: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 560;
  const h = 210;
  const padX = 20;
  const padTop = 22;
  const padBottom = 26;
  const baseLine = h - padBottom;

  const vals = data.map((d) => d.endingBalance);
  const min = Math.min(0, ...vals) * 0.9;
  const max = Math.max(100, ...vals) * 1.08;
  const range = Math.max(1, max - min);

  const pts = data.map((d, i) => {
    const x = padX + (i / Math.max(1, data.length - 1)) * (w - padX * 2);
    const y = baseLine - ((d.endingBalance - min) / range) * (baseLine - padTop);
    return { x, y, item: d };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    pts.length > 0
      ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${baseLine} L ${pts[0].x.toFixed(1)} ${baseLine} Z`
      : '';
  const activePt = hoverIdx !== null ? pts[hoverIdx] : null;

  return (
    <div className="w-full relative">
      <div className="flex items-center justify-between mb-2 text-xs">
        <span className="text-zinc-400">Balance Mountain Peaks</span>
        <span className="text-zinc-100 font-semibold">
          {activePt
            ? `${activePt.item.label}: ${formatCurrency(activePt.item.endingBalance, currency, privacyMode)}`
            : pts.length > 0
              ? `Latest: ${formatCurrency(pts[pts.length - 1].item.endingBalance, currency, privacyMode)}`
              : ''}
        </span>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-52 overflow-visible cursor-crosshair select-none touch-pan-y"
          onMouseMove={(e) => setHoverIdx(getNearestIndex(e, pts.length, w, padX))}
          onMouseLeave={() => setHoverIdx(null)}
          onTouchStart={(e) => setHoverIdx(getNearestTouchIndex(e, pts.length, w, padX))}
          onTouchMove={(e) => setHoverIdx(getNearestTouchIndex(e, pts.length, w, padX))}
        >
          <defs>
            <linearGradient id="balMountainGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e4e4e7" stopOpacity="0.48" />
              <stop offset="60%" stopColor="#71717a" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75, 1].map((g) => {
            const y = baseLine - g * (baseLine - padTop);
            return (
              <line
                key={g}
                x1={padX}
                y1={y}
                x2={w - padX}
                y2={y}
                stroke="rgba(161,161,170,0.12)"
                strokeDasharray="3 3"
              />
            );
          })}

          <path d={areaPath} fill="url(#balMountainGrad)" />
          <path d={linePath} fill="none" stroke="#e4e4e7" strokeWidth="2.4" strokeLinejoin="miter" />

          {activePt && (
            <line
              x1={activePt.x}
              y1={padTop - 8}
              x2={activePt.x}
              y2={baseLine}
              stroke="rgba(255,255,255,0.65)"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          )}

          {pts.map((p, i) => {
            const active = hoverIdx === i;
            return (
              <g key={p.item.monthKey}>
                <line
                  x1={p.x}
                  y1={p.y}
                  x2={p.x}
                  y2={baseLine}
                  stroke={active ? 'rgba(255,255,255,0.85)' : 'rgba(161,161,170,0.24)'}
                  strokeWidth={active ? '1.8' : '1'}
                />
                {active && <circle cx={p.x} cy={p.y} r="10" fill="rgba(255,255,255,0.2)" />}
                <polygon
                  points={`${p.x},${p.y - (active ? 6.5 : 4.5)} ${p.x + (active ? 5.5 : 4)},${p.y + (active ? 4 : 3)} ${p.x - (active ? 5.5 : 4)},${p.y + (active ? 4 : 3)}`}
                  fill={p.item.isProjected ? '#a1a1aa' : active ? '#ffffff' : '#d4d4d8'}
                />
                <text
                  x={p.x}
                  y={h - 6}
                  textAnchor="middle"
                  className={`text-[9.5px] ${active ? 'fill-white font-bold' : 'fill-zinc-400'}`}
                >
                  {p.item.label}
                </text>
              </g>
            );
          })}
        </svg>

        {activePt && (
          <div
            className="pointer-events-none absolute top-1 z-20 rounded-xl bg-black/95 border border-zinc-700 px-3 py-2 text-xs shadow-2xl min-w-[165px]"
            style={{
              left: `${Math.min(72, Math.max(4, (activePt.x / w) * 100 - 12))}%`,
            }}
          >
            <div className="font-bold text-white mb-1">
              {activePt.item.label} {activePt.item.isProjected ? '(Projected)' : ''}
            </div>
            <div className="flex justify-between gap-3 text-zinc-100">
              <span>Balance:</span>
              <span className="font-bold">{formatCurrency(activePt.item.endingBalance, currency, privacyMode)}</span>
            </div>
            <div className="flex justify-between gap-3 text-zinc-400 mt-0.5">
              <span>Period Net:</span>
              <span>{formatCurrency(activePt.item.netSavings, currency, privacyMode, { showSign: true })}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function CategoryDonutChart({
  breakdown,
  currency,
  privacyMode,
}: {
  breakdown: CategoryBreakdown[];
  currency: CurrencyCode;
  privacyMode: boolean;
}) {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const top = breakdown.filter((b) => b.spent > 0).slice(0, 6);
  const total = top.reduce((s, b) => s + b.spent, 0);
  const size = 160;
  const stroke = 20;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  const slices = top.reduce<Array<{ item: CategoryBreakdown; dash: number; offset: number }>>(
    (acc, b) => {
      const dash = total > 0 ? (b.spent / total) * circ : 0;
      const prev = acc[acc.length - 1];
      const offset = prev ? prev.offset + prev.dash : 0;
      acc.push({ item: b, dash, offset });
      return acc;
    },
    []
  );

  const hovered = top.find((b) => b.category.id === hoverId) || null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(161,161,170,0.14)"
            strokeWidth={stroke}
          />
          {total > 0 &&
            slices.map(({ item: b, dash, offset }) => {
              const isHover = hoverId === b.category.id;
              return (
                <circle
                  key={b.category.id}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={b.category.color}
                  strokeWidth={isHover ? stroke + 4 : stroke}
                  strokeDasharray={`${dash} ${circ - dash}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                  className="cursor-pointer transition-all"
                  onMouseEnter={() => setHoverId(b.category.id)}
                  onMouseLeave={() => setHoverId(null)}
                />
              );
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
          <span className="text-[10px] uppercase tracking-wider text-zinc-400 truncate max-w-[90px]">
            {hovered ? hovered.category.name : 'Total Spent'}
          </span>
          <span className="text-sm font-bold text-white">
            {formatCurrency(hovered ? hovered.spent : total, currency, privacyMode, { compact: true })}
          </span>
          {hovered && (
            <span className="text-[10px] text-zinc-300">{hovered.pctOfTotalSpend.toFixed(1)}%</span>
          )}
        </div>
      </div>

      <div className="flex-1 w-full space-y-1.5">
        {top.length === 0 && <p className="text-xs text-zinc-400">No spending recorded this month yet.</p>}
        {top.map((b) => {
          const isHover = hoverId === b.category.id;
          return (
            <div
              key={b.category.id}
              onMouseEnter={() => setHoverId(b.category.id)}
              onMouseLeave={() => setHoverId(null)}
              className={`flex items-center justify-between text-xs gap-2 px-2 py-1 rounded-lg cursor-pointer transition ${
                isHover ? 'bg-zinc-900 text-white' : ''
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: b.category.color }} />
                <span className="truncate text-zinc-200">
                  {b.category.icon} {b.category.name}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-medium text-zinc-100">
                  {formatCurrency(b.spent, currency, privacyMode, { compact: true })}
                </span>
                <span className="text-zinc-400 w-9 text-right">{b.pctOfTotalSpend.toFixed(0)}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Sharp Black & Grey Mountain Spike Chart for Runway & Multi-Scenario Projections
 */
export function ForecastScenarioChart({
  points,
  currency,
  privacyMode,
}: {
  points: ForecastPoint[];
  currency: CurrencyCode;
  privacyMode: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 680;
  const h = 255;
  const padX = 28;
  const padY = 28;
  const baseLine = h - padY;

  const allVals = points.flatMap((p) => [
    p.baseBalance,
    p.optimisticBalance,
    p.stressBalance,
    p.scenarioBalance,
  ]);
  const minVal = Math.min(0, ...allVals);
  const maxVal = Math.max(1000, ...allVals) * 1.08;
  const range = Math.max(1, maxVal - minVal);

  const getCoords = (selector: (p: ForecastPoint) => number) =>
    points.map((p, i) => {
      const x = padX + (i / Math.max(1, points.length - 1)) * (w - padX * 2);
      const y = baseLine - ((selector(p) - minVal) / range) * (baseLine - padY);
      return { x, y, val: selector(p), p };
    });

  const buildSpikeMountain = (coords: Array<{ x: number; y: number }>) => {
    if (coords.length === 0) return { line: '', area: '' };
    const line = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${baseLine} L ${coords[0].x.toFixed(1)} ${baseLine} Z`;
    return { line, area };
  };

  const optCoords = getCoords((p) => p.optimisticBalance);
  const baseCoords = getCoords((p) => p.baseBalance);
  const stressCoords = getCoords((p) => p.stressBalance);
  const scenCoords = getCoords((p) => p.scenarioBalance);

  const optMtn = buildSpikeMountain(optCoords);
  const baseMtn = buildSpikeMountain(baseCoords);
  const stressMtn = buildSpikeMountain(stressCoords);
  const scenMtn = buildSpikeMountain(scenCoords);

  const zeroY = baseLine - ((0 - minVal) / range) * (baseLine - padY);
  const activeScen = hoverIdx !== null ? scenCoords[hoverIdx] : null;
  const activeOpt = hoverIdx !== null ? optCoords[hoverIdx] : null;
  const activeStress = hoverIdx !== null ? stressCoords[hoverIdx] : null;

  return (
    <div className="w-full relative">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-zinc-300">
          <span className="flex items-center gap-1.5 text-white font-semibold">
            <span className="w-2.5 h-2.5 rotate-45 bg-zinc-100 inline-block" /> Your Scenario
          </span>
          <span className="flex items-center gap-1.5 text-zinc-300">
            <span className="w-2.5 h-2.5 rotate-45 bg-zinc-400 inline-block" /> Optimistic
          </span>
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="w-2.5 h-2.5 rotate-45 bg-zinc-600 inline-block" /> Base
          </span>
          <span className="flex items-center gap-1.5 text-rose-400">
            <span className="w-2.5 h-2.5 rotate-45 bg-rose-500 inline-block" /> Stress
          </span>
        </div>
        <span className="text-[11px] text-zinc-500">Move pointer across chart for exact values</span>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-64 overflow-visible cursor-crosshair select-none touch-pan-y"
          onMouseMove={(e) => setHoverIdx(getNearestIndex(e, scenCoords.length, w, padX))}
          onMouseLeave={() => setHoverIdx(null)}
          onTouchStart={(e) => setHoverIdx(getNearestTouchIndex(e, scenCoords.length, w, padX))}
          onTouchMove={(e) => setHoverIdx(getNearestTouchIndex(e, scenCoords.length, w, padX))}
        >
          <defs>
            <linearGradient id="batScenGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f4f4f5" stopOpacity="0.45" />
              <stop offset="65%" stopColor="#71717a" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="batOptGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a1a1aa" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="batStressGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75, 1].map((g) => {
            const y = baseLine - g * (baseLine - padY);
            return (
              <line
                key={g}
                x1={padX}
                y1={y}
                x2={w - padX}
                y2={y}
                stroke="rgba(161,161,170,0.1)"
                strokeDasharray="3 3"
              />
            );
          })}

          <line
            x1={padX}
            y1={zeroY}
            x2={w - padX}
            y2={zeroY}
            stroke="rgba(244,63,94,0.45)"
            strokeDasharray="4 4"
          />

          <path d={optMtn.area} fill="url(#batOptGrad)" />
          <path d={stressMtn.area} fill="url(#batStressGrad)" />
          <path d={scenMtn.area} fill="url(#batScenGrad)" />

          <path d={optMtn.line} fill="none" stroke="#a1a1aa" strokeWidth="1.6" strokeDasharray="4 3" />
          <path d={baseMtn.line} fill="none" stroke="#52525b" strokeWidth="1.6" />
          <path d={stressMtn.line} fill="none" stroke="#fb7185" strokeWidth="1.6" strokeDasharray="3 3" />
          <path d={scenMtn.line} fill="none" stroke="#f4f4f5" strokeWidth="2.8" strokeLinejoin="miter" />

          {activeScen && (
            <>
              <line
                x1={activeScen.x}
                y1={padY - 8}
                x2={activeScen.x}
                y2={baseLine}
                stroke="rgba(255,255,255,0.7)"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
              {activeOpt && <circle cx={activeOpt.x} cy={activeOpt.y} r="5" fill="#d4d4d8" />}
              {activeStress && <circle cx={activeStress.x} cy={activeStress.y} r="5" fill="#fb7185" />}
            </>
          )}

          {scenCoords.map((c, i) => {
            const step = points.length > 24 ? 6 : points.length > 13 ? 3 : 1;
            const showLabel = i % step === 0 || i === points.length - 1;
            const active = hoverIdx === i;
            return (
              <g key={c.p.monthKey}>
                <line
                  x1={c.x}
                  y1={c.y}
                  x2={c.x}
                  y2={baseLine}
                  stroke={active ? 'rgba(255,255,255,0.85)' : 'rgba(161,161,170,0.2)'}
                  strokeWidth={active ? '1.8' : '1'}
                />
                {active && <circle cx={c.x} cy={c.y} r="10" fill="rgba(255,255,255,0.22)" />}
                <polygon
                  points={`${c.x},${c.y - (active ? 6.5 : 4.5)} ${c.x + (active ? 5.5 : 3.8)},${c.y + (active ? 4 : 3)} ${c.x - (active ? 5.5 : 3.8)},${c.y + (active ? 4 : 3)}`}
                  fill={active ? '#ffffff' : '#d4d4d8'}
                />
                {showLabel && (
                  <text
                    x={c.x}
                    y={h - 4}
                    textAnchor="middle"
                    className={`text-[10px] ${active ? 'fill-white font-bold' : 'fill-zinc-400'}`}
                  >
                    {c.p.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {activeScen && (
          <div
            className="pointer-events-none absolute top-1 z-20 rounded-xl bg-black/95 border border-zinc-700 px-3 py-2 text-xs shadow-2xl min-w-[190px]"
            style={{
              left: `${Math.min(70, Math.max(4, (activeScen.x / w) * 100 - 12))}%`,
            }}
          >
            <div className="font-bold text-white mb-1">{activeScen.p.label}</div>
            <div className="flex justify-between gap-3 text-white font-semibold">
              <span>Scenario:</span>
              <span>{formatCurrency(activeScen.p.scenarioBalance, currency, privacyMode)}</span>
            </div>
            <div className="flex justify-between gap-3 text-zinc-300">
              <span>Optimistic:</span>
              <span>{formatCurrency(activeScen.p.optimisticBalance, currency, privacyMode)}</span>
            </div>
            <div className="flex justify-between gap-3 text-zinc-400">
              <span>Base:</span>
              <span>{formatCurrency(activeScen.p.baseBalance, currency, privacyMode)}</span>
            </div>
            <div className="flex justify-between gap-3 text-rose-400">
              <span>Stress:</span>
              <span>{formatCurrency(activeScen.p.stressBalance, currency, privacyMode)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Cash Runway Mountain Spike Decay Chart (Total Burn vs Essential-Only Burn)
 */
export function RunwayMountainSpikeChart({
  runway,
  currency,
  privacyMode,
}: {
  runway: RunwayMetrics;
  currency: CurrencyCode;
  privacyMode: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const horizonMonths = Math.max(6, Math.min(24, Math.ceil(Math.max(runway.essentialRunwayMonths, 6)) + 2));

  const data = Array.from({ length: horizonMonths + 1 }, (_, m) => {
    const totalRem = Math.max(0, runway.liquidCash - runway.avgMonthlyTotalBurn * m);
    const essRem = Math.max(0, runway.liquidCash - runway.avgMonthlyEssentialBurn * m);
    return {
      month: m,
      label: m === 0 ? 'Now' : `M${m}`,
      totalRem,
      essRem,
    };
  });

  const w = 680;
  const h = 205;
  const padX = 28;
  const padTop = 22;
  const padBottom = 26;
  const baseLine = h - padBottom;
  const maxVal = Math.max(1000, runway.liquidCash) * 1.08;

  const pts = data.map((d, i) => {
    const x = padX + (i / Math.max(1, data.length - 1)) * (w - padX * 2);
    const totalY = baseLine - (d.totalRem / maxVal) * (baseLine - padTop);
    const essY = baseLine - (d.essRem / maxVal) * (baseLine - padTop);
    return { x, totalY, essY, item: d };
  });

  const buildMtn = (getY: (p: (typeof pts)[number]) => number) => {
    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${getY(p).toFixed(1)}`).join(' ');
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${baseLine} L ${pts[0].x.toFixed(1)} ${baseLine} Z`;
    return { line, area };
  };

  const essMtn = buildMtn((p) => p.essY);
  const totalMtn = buildMtn((p) => p.totalY);
  const activePt = hoverIdx !== null ? pts[hoverIdx] : null;

  return (
    <div className="w-full relative">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-zinc-200">
            <span className="w-2.5 h-2.5 rotate-45 bg-zinc-200 inline-block" /> Essential-Only Runway ({runway.essentialRunwayMonths} mo)
          </span>
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="w-2.5 h-2.5 rotate-45 bg-zinc-500 inline-block" /> Total-Burn Runway ({runway.liquidRunwayMonths} mo)
          </span>
        </div>
        <span className="text-[11px] text-zinc-500">Move pointer across chart</span>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-52 overflow-visible cursor-crosshair select-none touch-pan-y"
          onMouseMove={(e) => setHoverIdx(getNearestIndex(e, pts.length, w, padX))}
          onMouseLeave={() => setHoverIdx(null)}
          onTouchStart={(e) => setHoverIdx(getNearestTouchIndex(e, pts.length, w, padX))}
          onTouchMove={(e) => setHoverIdx(getNearestTouchIndex(e, pts.length, w, padX))}
        >
          <defs>
            <linearGradient id="batEssRunwayGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e4e4e7" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="batTotRunwayGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#71717a" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          <line x1={padX} y1={baseLine} x2={w - padX} y2={baseLine} stroke="rgba(161,161,170,0.28)" />
          <path d={essMtn.area} fill="url(#batEssRunwayGrad)" />
          <path d={totalMtn.area} fill="url(#batTotRunwayGrad)" />
          <path d={essMtn.line} fill="none" stroke="#e4e4e7" strokeWidth="2.1" />
          <path d={totalMtn.line} fill="none" stroke="#a1a1aa" strokeWidth="2.2" />

          {activePt && (
            <line
              x1={activePt.x}
              y1={padTop - 8}
              x2={activePt.x}
              y2={baseLine}
              stroke="rgba(255,255,255,0.7)"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          )}

          {pts.map((p, i) => {
            const active = hoverIdx === i;
            const step = pts.length > 16 ? 2 : 1;
            return (
              <g key={p.item.month}>
                <line
                  x1={p.x}
                  y1={p.essY}
                  x2={p.x}
                  y2={baseLine}
                  stroke={active ? 'rgba(255,255,255,0.85)' : 'rgba(161,161,170,0.18)'}
                />
                {active && (
                  <>
                    <circle cx={p.x} cy={p.essY} r="9" fill="rgba(255,255,255,0.2)" />
                    <circle cx={p.x} cy={p.totalY} r="8" fill="rgba(161,161,170,0.25)" />
                  </>
                )}
                <polygon
                  points={`${p.x},${p.totalY - (active ? 6 : 4)} ${p.x + (active ? 5 : 3.5)},${p.totalY + (active ? 3.5 : 2.5)} ${p.x - (active ? 5 : 3.5)},${p.totalY + (active ? 3.5 : 2.5)}`}
                  fill="#a1a1aa"
                />
                <polygon
                  points={`${p.x},${p.essY - (active ? 6 : 3.5)} ${p.x + (active ? 5 : 3)},${p.essY + (active ? 3.5 : 2)} ${p.x - (active ? 5 : 3)},${p.essY + (active ? 3.5 : 2)}`}
                  fill="#f4f4f5"
                />
                {(i % step === 0 || i === pts.length - 1) && (
                  <text
                    x={p.x}
                    y={h - 6}
                    textAnchor="middle"
                    className={`text-[9.5px] ${active ? 'fill-white font-bold' : 'fill-zinc-400'}`}
                  >
                    {p.item.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {activePt && (
          <div
            className="pointer-events-none absolute top-1 z-20 rounded-xl bg-black/95 border border-zinc-700 px-3 py-2 text-xs shadow-2xl min-w-[185px]"
            style={{
              left: `${Math.min(70, Math.max(4, (activePt.x / w) * 100 - 12))}%`,
            }}
          >
            <div className="font-bold text-white mb-1">Month {activePt.item.month} ({activePt.item.label})</div>
            <div className="flex justify-between gap-3 text-zinc-100">
              <span>Essential Left:</span>
              <span className="font-semibold">{formatCurrency(activePt.item.essRem, currency, privacyMode)}</span>
            </div>
            <div className="flex justify-between gap-3 text-zinc-400">
              <span>Total Burn Left:</span>
              <span className="font-semibold">{formatCurrency(activePt.item.totalRem, currency, privacyMode)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Every-Year Cash Runway Mountain Spike Chart (2020–2030)
 */
export function YearlyRunwayMountainChart({
  yearlyRunways,
  currency,
  privacyMode,
}: {
  yearlyRunways: YearlyRunwayPoint[];
  currency: CurrencyCode;
  privacyMode: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 680;
  const h = 215;
  const padX = 28;
  const padTop = 22;
  const padBottom = 26;
  const baseLine = h - padBottom;

  const maxMonths = Math.max(
    6,
    ...yearlyRunways.flatMap((y) => [y.totalRunwayMonths, y.essentialRunwayMonths])
  ) * 1.12;

  const pts = yearlyRunways.map((d, i) => {
    const x = padX + (i / Math.max(1, yearlyRunways.length - 1)) * (w - padX * 2);
    const totalY = baseLine - (d.totalRunwayMonths / maxMonths) * (baseLine - padTop);
    const essY = baseLine - (d.essentialRunwayMonths / maxMonths) * (baseLine - padTop);
    return { x, totalY, essY, item: d };
  });

  const buildMtn = (getY: (p: (typeof pts)[number]) => number) => {
    if (pts.length === 0) return { line: '', area: '' };
    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${getY(p).toFixed(1)}`).join(' ');
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${baseLine} L ${pts[0].x.toFixed(1)} ${baseLine} Z`;
    return { line, area };
  };

  const essMtn = buildMtn((p) => p.essY);
  const totalMtn = buildMtn((p) => p.totalY);
  const activePt = hoverIdx !== null ? pts[hoverIdx] : null;

  return (
    <div className="w-full relative">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-zinc-100 font-semibold">
            <span className="w-2.5 h-2.5 rotate-45 bg-zinc-100 inline-block" /> Essential-Only Runway (Months)
          </span>
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="w-2.5 h-2.5 rotate-45 bg-zinc-500 inline-block" /> Total-Burn Runway (Months)
          </span>
        </div>
        <span className="text-[11px] text-zinc-500">Hover anywhere across 2020–2030</span>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-52 overflow-visible cursor-crosshair select-none touch-pan-y"
          onMouseMove={(e) => setHoverIdx(getNearestIndex(e, pts.length, w, padX))}
          onMouseLeave={() => setHoverIdx(null)}
          onTouchStart={(e) => setHoverIdx(getNearestTouchIndex(e, pts.length, w, padX))}
          onTouchMove={(e) => setHoverIdx(getNearestTouchIndex(e, pts.length, w, padX))}
        >
          <defs>
            <linearGradient id="yrEssGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f4f4f5" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="yrTotGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#71717a" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75, 1].map((g) => {
            const y = baseLine - g * (baseLine - padTop);
            return (
              <line
                key={g}
                x1={padX}
                y1={y}
                x2={w - padX}
                y2={y}
                stroke="rgba(161,161,170,0.1)"
                strokeDasharray="3 3"
              />
            );
          })}

          <line x1={padX} y1={baseLine} x2={w - padX} y2={baseLine} stroke="rgba(161,161,170,0.28)" />
          <path d={essMtn.area} fill="url(#yrEssGrad)" />
          <path d={totalMtn.area} fill="url(#yrTotGrad)" />
          <path d={essMtn.line} fill="none" stroke="#f4f4f5" strokeWidth="2.2" />
          <path d={totalMtn.line} fill="none" stroke="#a1a1aa" strokeWidth="2.2" />

          {activePt && (
            <line
              x1={activePt.x}
              y1={padTop - 8}
              x2={activePt.x}
              y2={baseLine}
              stroke="rgba(255,255,255,0.75)"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          )}

          {pts.map((p, i) => {
            const active = hoverIdx === i;
            return (
              <g key={p.item.year}>
                <line
                  x1={p.x}
                  y1={p.essY}
                  x2={p.x}
                  y2={baseLine}
                  stroke={active ? 'rgba(255,255,255,0.85)' : 'rgba(161,161,170,0.2)'}
                />
                {active && (
                  <>
                    <circle cx={p.x} cy={p.essY} r="9" fill="rgba(255,255,255,0.22)" />
                    <circle cx={p.x} cy={p.totalY} r="8" fill="rgba(161,161,170,0.25)" />
                  </>
                )}
                <polygon
                  points={`${p.x},${p.totalY - (active ? 6 : 4)} ${p.x + (active ? 5 : 3.5)},${p.totalY + (active ? 3.5 : 2.5)} ${p.x - (active ? 5 : 3.5)},${p.totalY + (active ? 3.5 : 2.5)}`}
                  fill="#a1a1aa"
                />
                <polygon
                  points={`${p.x},${p.essY - (active ? 6 : 4)} ${p.x + (active ? 5 : 3.5)},${p.essY + (active ? 3.5 : 2.5)} ${p.x - (active ? 5 : 3.5)},${p.essY + (active ? 3.5 : 2.5)}`}
                  fill="#ffffff"
                />
                <text
                  x={p.x}
                  y={h - 6}
                  textAnchor="middle"
                  className={`text-[9.5px] ${active ? 'fill-white font-bold' : 'fill-zinc-400'}`}
                >
                  {p.item.year}
                </text>
              </g>
            );
          })}
        </svg>

        {activePt && (
          <div
            className="pointer-events-none absolute top-1 z-20 rounded-xl bg-black/95 border border-zinc-700 px-3 py-2 text-xs shadow-2xl min-w-[205px]"
            style={{
              left: `${Math.min(68, Math.max(4, (activePt.x / w) * 100 - 12))}%`,
            }}
          >
            <div className="font-bold text-white mb-1">
              Year {activePt.item.year} {activePt.item.isProjected ? '(Projected)' : ''}
            </div>
            <div className="flex justify-between gap-3 text-white">
              <span>Essential Runway:</span>
              <span className="font-bold">{activePt.item.essentialRunwayMonths} mo</span>
            </div>
            <div className="flex justify-between gap-3 text-zinc-300">
              <span>Total Burn Runway:</span>
              <span className="font-semibold">{activePt.item.totalRunwayMonths} mo</span>
            </div>
            <div className="flex justify-between gap-3 text-zinc-400 border-t border-zinc-800 mt-1 pt-1">
              <span>Liquid Cash:</span>
              <span>{formatCurrency(activePt.item.liquidCash, currency, privacyMode, { compact: true })}</span>
            </div>
            <div className="flex justify-between gap-3 text-zinc-400">
              <span>Monthly Burn:</span>
              <span>{formatCurrency(activePt.item.monthlyBurn, currency, privacyMode, { compact: true })}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
