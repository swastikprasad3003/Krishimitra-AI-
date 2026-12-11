import { useMemo, useState } from 'react';
import { ArrowUpRight, Network, Search, ShieldAlert } from 'lucide-react';
import type {
  MaliciousHost,
  NetworkNode,
  NetworkTrace,
  ThreatSeverity,
} from '../types/network';

interface TracesAndThreatsPanelProps {
  nodes: NetworkNode[];
  traces: NetworkTrace[];
  knownMaliciousHosts: MaliciousHost[];
  knownMaliciousHostsDescription: string;
  threatFeedAvailable: boolean;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onScanTarget: (target: string) => void;
}

const SEVERITY_STYLES: Record<ThreatSeverity, string> = {
  critical:
    'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  elevated:
    'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  low: 'border-slate-400/40 bg-slate-500/10 text-slate-600 dark:text-slate-300',
};

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export default function TracesAndThreatsPanel({
  nodes,
  traces,
  knownMaliciousHosts,
  knownMaliciousHostsDescription,
  threatFeedAvailable,
  selectedNodeId,
  onSelectNode,
  onScanTarget,
}: TracesAndThreatsPanelProps) {
  const [filter, setFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState<ThreatSeverity | 'all'>('all');

  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );

  const visibleHosts = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return knownMaliciousHosts.filter((host) => {
      const matchesSeverity = severityFilter === 'all' || host.severity === severityFilter;
      const matchesNeedle =
        !needle ||
        host.ip.toLowerCase().includes(needle) ||
        host.country.toLowerCase().includes(needle) ||
        host.malwareFamily.toLowerCase().includes(needle) ||
        host.asn.toLowerCase().includes(needle);
      return matchesSeverity && matchesNeedle;
    });
  }, [knownMaliciousHosts, filter, severityFilter]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* Traces */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Network className="h-4 w-4 text-cyan-500" />
            Inferred Connection Traces
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {traces.length} edges
          </span>
        </div>

        <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
          {traces.map((trace) => {
            const from = nodeById.get(trace.fromNodeId);
            const to = nodeById.get(trace.toNodeId);
            const active =
              trace.fromNodeId === selectedNodeId || trace.toNodeId === selectedNodeId;
            return (
              <li
                key={trace.id}
                className={`px-4 py-3 transition-colors ${
                  active ? 'bg-cyan-500/5' : 'hover:bg-slate-50 dark:hover:bg-slate-900/40'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm">
                      <button
                        type="button"
                        onClick={() => onSelectNode(trace.fromNodeId)}
                        className="truncate text-left font-medium text-slate-800 dark:text-slate-200 hover:text-cyan-600 dark:hover:text-cyan-300"
                      >
                        {from?.label ?? trace.fromNodeId}
                      </button>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <button
                        type="button"
                        onClick={() => onSelectNode(trace.toNodeId)}
                        className="truncate text-left font-medium text-slate-800 dark:text-slate-200 hover:text-cyan-600 dark:hover:text-cyan-300"
                      >
                        {to?.label ?? trace.toNodeId}
                      </button>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {trace.note}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] font-mono uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      <span className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-0.5">
                        {trace.relationship}
                      </span>
                      <span>{trace.inferred ? 'inferred' : 'observed'}</span>
                      <span>{trace.latencyMs !== null ? `${trace.latencyMs} ms` : 'unmeasured'}</span>
                    </div>
                  </div>
                  <div className="shrink-0 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {from?.asn ?? '—'}
                  </div>
                </div>
              </li>
            );
          })}
          {traces.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              No transit edges were inferred for this scan.
            </li>
          )}
        </ul>
      </div>

      {/* Threat feed */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b]">
        <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <ShieldAlert className="h-4 w-4 text-rose-500" />
              Known Malicious Hosts
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {threatFeedAvailable ? `${knownMaliciousHosts.length} in feed` : 'feed unavailable'}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {knownMaliciousHostsDescription}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder="Filter by IP, ASN, country or family"
                aria-label="Filter the botnet feed"
                className="w-full rounded-md border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#080d18] py-1.5 pl-8 pr-2 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:border-cyan-500/60 focus:outline-none"
              />
            </div>
            {(['all', 'critical', 'elevated', 'low'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setSeverityFilter(value)}
                aria-pressed={severityFilter === value}
                className={`rounded-md border px-2 py-1 text-[10px] font-semibold uppercase tracking-wide transition-colors ${
                  severityFilter === value
                    ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-300 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:border-cyan-500/40'
                }`}
              >
                {value}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[420px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-[#080d18] text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th scope="col" className="px-4 py-2 font-semibold">Host</th>
                <th scope="col" className="px-2 py-2 font-semibold">Family</th>
                <th scope="col" className="px-2 py-2 font-semibold">Severity</th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">Last seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {visibleHosts.map((host) => (
                <tr
                  key={host.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors"
                >
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => onScanTarget(host.ip)}
                      title={`Scan ${host.ip}`}
                      className="font-mono text-cyan-700 dark:text-cyan-300 hover:underline"
                    >
                      {host.ip}
                    </button>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {host.asn} · {host.city}, {host.countryCode}
                    </div>
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="text-slate-800 dark:text-slate-200">{host.malwareFamily}</div>
                    <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {host.status}
                    </div>
                  </td>
                  <td className="px-2 py-2.5">
                    <span
                      className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${SEVERITY_STYLES[host.severity]}`}
                    >
                      {host.severity}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {timeAgo(host.lastSeen)}
                  </td>
                </tr>
              ))}
              {visibleHosts.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                    No feed entries match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-2 text-[10px] text-slate-500 dark:text-slate-400">
          Feed entries are global indicators. Scanning a listed host traces its network path — it does
          not indicate that host is attacking you.
        </div>
      </div>
    </div>
  );
}
