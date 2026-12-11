import { Activity, Radio, ShieldAlert } from 'lucide-react';
import type { ProbeLatency, TelemetryPoint, ThreatCategory } from '../types/network';

interface TelemetryGraphsProps {
  telemetry: TelemetryPoint[];
  threatCategories: ThreatCategory[];
  probeLatencies: ProbeLatency[];
}

const CHART_WIDTH = 640;
const CHART_HEIGHT = 180;
const PADDING = { top: 16, right: 12, bottom: 22, left: 34 };

function useChartGeometry(values: number[], minPadding = 6) {
  const innerWidth = CHART_WIDTH - PADDING.left - PADDING.right;
  const innerHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, minPadding);

  const points = values.map((value, index) => {
    const x =
      PADDING.left + (values.length === 1 ? innerWidth / 2 : (index / (values.length - 1)) * innerWidth);
    const y = PADDING.top + innerHeight - ((value - min) / span) * innerHeight;
    return { x, y, value };
  });

  const line = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  const area = points.length
    ? `M ${points[0].x.toFixed(1)} ${(PADDING.top + innerHeight).toFixed(1)} L ${line.replace(/ /g, ' L ')} L ${points[points.length - 1].x.toFixed(1)} ${(PADDING.top + innerHeight).toFixed(1)} Z`
    : '';

  return { points, line, area, min, max, innerHeight, innerWidth };
}

export default function TelemetryGraphs({
  telemetry,
  threatCategories,
  probeLatencies,
}: TelemetryGraphsProps) {
  const latencyValues = telemetry.map((point) => point.latencyMs);
  const hasTelemetry = latencyValues.length > 1;
  const geometry = useChartGeometry(hasTelemetry ? latencyValues : [0, 1]);
  const latest = telemetry[telemetry.length - 1] ?? null;
  const peak = hasTelemetry ? Math.max(...latencyValues) : 0;
  const lossAvg = telemetry.length
    ? telemetry.reduce((sum, point) => sum + point.packetLossPct, 0) / telemetry.length
    : 0;

  const measuredProbes = probeLatencies.filter(
    (probe): probe is ProbeLatency & { rttMs: number } => probe.rttMs !== null,
  );
  const slowestProbe = measuredProbes.reduce<ProbeLatency & { rttMs: number } | null>(
    (slowest, probe) => (!slowest || probe.rttMs > slowest.rttMs ? probe : slowest),
    null,
  );
  const maxProbeRtt = Math.max(1, ...measuredProbes.map((probe) => probe.rttMs));
  const totalThreats = threatCategories.reduce((sum, category) => sum + category.count, 0);
  const maxCategoryCount = Math.max(1, ...threatCategories.map((category) => category.count));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Live Telemetry &amp; Verified Risk
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Sampled every 3 seconds from our edge probes — not from your device.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-700 dark:text-cyan-300">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-cyan-400 animate-pingSlow" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-500" />
          </span>
          {hasTelemetry ? `${latencyValues.length} samples buffered` : 'Awaiting samples'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Latency chart */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400">
                <Activity className="h-3.5 w-3.5 text-cyan-500" />
                Round-trip latency
              </div>
              <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
                  {latest ? latest.latencyMs.toFixed(1) : '—'}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">ms current</span>
              </div>
            </div>
            <div className="text-right text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <div>peak {hasTelemetry ? peak.toFixed(1) : '—'} ms</div>
              <div>loss {lossAvg.toFixed(2)}%</div>
              <div>jitter {latest ? latest.jitterMs.toFixed(1) : '—'} ms</div>
            </div>
          </div>

          <svg
            className="mt-3 w-full"
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            role="img"
            aria-label="Round-trip latency over the last buffered samples"
          >
            <defs>
              <linearGradient id="latencyFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
              const y = PADDING.top + geometry.innerHeight * fraction;
              return (
                <g key={fraction}>
                  <line
                    x1={PADDING.left}
                    x2={CHART_WIDTH - PADDING.right}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                    strokeWidth="1"
                  />
                  <text
                    x={PADDING.left - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 text-[9px] font-mono"
                  >
                    {Math.round(geometry.max - (geometry.max - geometry.min) * fraction)}
                  </text>
                </g>
              );
            })}

            {hasTelemetry && (
              <>
                <path d={geometry.area} fill="url(#latencyFill)" />
                <polyline
                  points={geometry.line}
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {geometry.points.slice(-1).map((point) => (
                  <g key={`${point.x}-${point.y}`}>
                    <circle cx={point.x} cy={point.y} r="7" fill="#22d3ee" opacity="0.18" />
                    <circle cx={point.x} cy={point.y} r="3" fill="#22d3ee" />
                  </g>
                ))}
              </>
            )}

            {!hasTelemetry && (
              <text
                x={CHART_WIDTH / 2}
                y={CHART_HEIGHT / 2}
                textAnchor="middle"
                className="fill-slate-400 text-xs"
              >
                Waiting for the first telemetry samples…
              </text>
            )}
          </svg>
        </div>

        {/* Threat categories */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400">
                <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
                Botnet feed by family
              </div>
              <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
                  {totalThreats}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  hosts reported globally
                </span>
              </div>
            </div>
            <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300">
              feed
            </span>
          </div>

          <ul className="mt-4 space-y-2.5">
            {threatCategories.length === 0 && (
              <li className="text-xs text-slate-500 dark:text-slate-400">
                No feed entries were returned for this scan.
              </li>
            )}
            {threatCategories.map((category) => (
              <li key={category.name}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300">{category.name}</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {category.count}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400"
                    style={{ width: `${(category.count / maxCategoryCount) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Probe latency */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400">
                <Radio className="h-3.5 w-3.5 text-cyan-500" />
                Probe matrix
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                TCP connect RTT measured from our edge node to public anycast endpoints.
              </p>
            </div>
            {slowestProbe && (
              <div className="text-right text-xs text-slate-500 dark:text-slate-400">
                slowest ·{' '}
                <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {slowestProbe.label} {slowestProbe.rttMs} ms
                </span>
              </div>
            )}
          </div>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3">
            {probeLatencies.map((probe) => {
              const measured = probe.rttMs !== null;
              const width = measured ? Math.max(4, (probe.rttMs! / maxProbeRtt) * 100) : 0;
              return (
                <div key={probe.id}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate text-slate-700 dark:text-slate-300">
                      {probe.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {measured ? `${probe.rttMs} ms` : 'timeout'}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        measured ? 'bg-cyan-500' : 'bg-slate-400 dark:bg-slate-600'
                      }`}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-400 dark:text-slate-500">
                    {probe.host} · {probe.region}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
