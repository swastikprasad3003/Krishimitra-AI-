import { useId, useMemo } from 'react';
import { Crosshair, Globe2, Radar } from 'lucide-react';
import type {
  LocalSystem,
  MaliciousHost,
  NetworkNode,
  NetworkTrace,
  TraceRelationship,
} from '../types/network';

interface TacticalWorldMapProps {
  localSystem: LocalSystem;
  nodes: NetworkNode[];
  traces: NetworkTrace[];
  knownMaliciousHosts: MaliciousHost[];
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
}

const WIDTH = 1000;
const HEIGHT = 500;

const toX = (lon: number) => ((lon + 180) / 360) * WIDTH;
const toY = (lat: number) => ((90 - lat) / 180) * HEIGHT;

type Ring = [number, number][];

const LANDMASSES: Ring[] = [
  // North America
  [
    [-168, 65], [-160, 71], [-140, 70], [-120, 72], [-95, 73], [-75, 73], [-58, 63],
    [-55, 50], [-67, 45], [-70, 42], [-76, 35], [-80, 25], [-90, 29], [-97, 26],
    [-105, 21], [-115, 29], [-124, 40], [-124, 48], [-133, 57], [-150, 60], [-165, 62],
  ],
  // Greenland
  [
    [-45, 60], [-55, 65], [-58, 72], [-45, 83], [-25, 82], [-18, 76], [-22, 70], [-38, 64],
  ],
  // South America
  [
    [-81, 8], [-75, 11], [-60, 11], [-50, 4], [-35, -5], [-39, -18], [-48, -25],
    [-58, -35], [-62, -41], [-68, -52], [-75, -53], [-73, -40], [-71, -18], [-78, -4],
  ],
  // Africa
  [
    [-17, 15], [-16, 21], [-10, 29], [0, 36], [10, 37], [20, 32], [32, 31], [35, 23],
    [39, 15], [43, 12], [51, 12], [48, 2], [41, -6], [40, -15], [35, -22], [32, -29],
    [25, -34], [18, -35], [12, -18], [9, -1], [9, 4], [0, 5], [-8, 5], [-13, 9],
  ],
  // Eurasia
  [
    [-10, 43], [-9, 37], [0, 38], [10, 44], [15, 40], [22, 37], [27, 40], [36, 36],
    [35, 30], [43, 30], [48, 30], [56, 27], [62, 25], [68, 24], [72, 20], [80, 13],
    [80, 8], [88, 22], [95, 17], [99, 10], [104, 1], [108, 10], [110, 20], [120, 23],
    [122, 31], [122, 40], [130, 43], [135, 48], [142, 54], [150, 60], [160, 62],
    [170, 66], [180, 68], [180, 72], [160, 72], [140, 74], [120, 75], [100, 78],
    [80, 76], [60, 71], [30, 70], [20, 70], [10, 63], [5, 58], [10, 55], [5, 53],
    [0, 49], [-5, 48],
  ],
  // Australia
  [
    [114, -22], [114, -33], [122, -34], [130, -31], [137, -35], [141, -38], [147, -38],
    [153, -28], [153, -25], [146, -19], [142, -11], [136, -12], [131, -11], [125, -14],
    [120, -19],
  ],
  // United Kingdom
  [[-6, 50], [-5, 58], [0, 58], [2, 52], [0, 50], [-4, 50]],
  // Japan
  [[130, 31], [140, 36], [142, 45], [145, 43], [138, 35], [134, 33]],
  // Madagascar
  [[43, -12], [50, -15], [48, -25], [44, -25], [43, -18]],
  // New Zealand
  [[166, -46], [170, -44], [175, -37], [178, -38], [172, -42], [168, -46]],
];

function ringPath(ring: Ring): string {
  const points = ring.map(([lon, lat]) => `${toX(lon).toFixed(1)},${toY(lat).toFixed(1)}`);
  return `M ${points.join(' L ')} Z`;
}

const ROLE_FILL: Record<NetworkNode['role'], string> = {
  'local-system': '#22d3ee',
  upstream: '#38bdf8',
  ixp: '#a78bfa',
  target: '#34d399',
};

export default function TacticalWorldMap({
  localSystem,
  nodes,
  traces,
  knownMaliciousHosts,
  selectedNodeId,
  onSelectNode,
}: TacticalWorldMapProps) {
  const gradientId = useId().replace(/:/g, '');
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const mappableNodes = nodes.filter((node) => node.lat !== null && node.lon !== null);
  const selected = nodeById.get(selectedNodeId ?? '') ?? null;

  type RenderArc = {
    id: string;
    d: string;
    active: boolean;
    relationship: TraceRelationship;
  };

  const arcs: RenderArc[] = traces
    .map((trace): RenderArc | null => {
      const from = nodeById.get(trace.fromNodeId);
      const to = nodeById.get(trace.toNodeId);
      if (!from || !to || from.lat === null || to.lat === null) return null;
      const x1 = toX(from.lon ?? 0);
      const y1 = toY(from.lat ?? 0);
      const x2 = toX(to.lon ?? 0);
      const y2 = toY(to.lat ?? 0);
      const distance = Math.hypot(x2 - x1, y2 - y1);
      if (distance > WIDTH * 0.55) return null;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2 - distance * 0.22;
      const active = trace.fromNodeId === selectedNodeId || trace.toNodeId === selectedNodeId;
      return {
        id: trace.id,
        d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        active,
        relationship: trace.relationship,
      };
    })
    .filter((arc): arc is RenderArc => arc !== null);

  const originX = localSystem.lon !== null ? toX(localSystem.lon) : null;
  const originY = localSystem.lat !== null ? toY(localSystem.lat) : null;

  return (
    <div className="relative h-full min-h-[500px] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-[#050811]">
      <div className="pointer-events-none absolute inset-0 grid-backdrop opacity-[0.35]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_60%_20%,rgba(34,211,238,0.12),transparent_60%)]" />

      <div className="relative flex h-full flex-col">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
          <div>
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Globe2 className="h-4 w-4 text-cyan-400" />
              Tactical Global Projection
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Equirectangular · nodes, inferred transit and global feed
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" /> origin
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" /> upstream
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" /> ixp
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> feed
            </span>
          </div>
        </div>

        <div className="relative flex-1 p-2 sm:p-3">
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="h-full w-full"
            role="img"
            aria-label="World map showing scanned network nodes, inferred transit paths and global threat feed locations"
          >
            <defs>
              <linearGradient id={`ocean-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0b1626" />
                <stop offset="100%" stopColor="#050a14" />
              </linearGradient>
              <radialGradient id={`glow-${gradientId}`}>
                <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
              </radialGradient>
            </defs>

            <rect width={WIDTH} height={HEIGHT} fill={`url(#ocean-${gradientId})`} />

            {/* Graticule */}
            <g stroke="#172033" strokeWidth="0.6">
              {[-60, -30, 0, 30, 60].map((lat) => (
                <line key={`lat-${lat}`} x1={0} x2={WIDTH} y1={toY(lat)} y2={toY(lat)} />
              ))}
              {[-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150].map((lon) => (
                <line key={`lon-${lon}`} x1={toX(lon)} x2={toX(lon)} y1={0} y2={HEIGHT} />
              ))}
            </g>
            <line
              x1={0}
              x2={WIDTH}
              y1={toY(0)}
              y2={toY(0)}
              stroke="#0e7490"
              strokeWidth="0.9"
              opacity="0.5"
              strokeDasharray="6 6"
            />

            {/* Landmasses */}
            <g>
              {LANDMASSES.map((ring, index) => (
                <path
                  key={index}
                  d={ringPath(ring)}
                  fill="#0f2438"
                  stroke="#1d4b63"
                  strokeWidth="0.9"
                  strokeLinejoin="round"
                  opacity="0.95"
                />
              ))}
            </g>

            {/* Arc connections */}
            <g fill="none" strokeLinecap="round">
              {arcs.map((arc) => (
                <path
                  key={arc.id}
                  d={arc.d}
                  stroke={arc.active ? '#22d3ee' : '#2f6f88'}
                  strokeWidth={arc.active ? 1.8 : 1.1}
                  strokeDasharray={arc.relationship === 'ixp' ? '4 4' : '7 5'}
                  opacity={arc.active ? 0.95 : 0.6}
                >
                  {arc.active && (
                    <animate attributeName="stroke-dashoffset" from="0" to="-24" dur="1.2s" repeatCount="indefinite" />
                  )}
                </path>
              ))}
            </g>

            {/* Threat feed pips */}
            <g>
              {knownMaliciousHosts.map((host) =>
                host.lat !== null && host.lon !== null ? (
                  <circle
                    key={host.id}
                    cx={toX(host.lon)}
                    cy={toY(host.lat)}
                    r={2.4}
                    fill={host.severity === 'critical' ? '#f43f5e' : '#fb923c'}
                    opacity="0.8"
                  >
                    <title>{`${host.ip} · ${host.malwareFamily} · ${host.country}`}</title>
                  </circle>
                ) : null,
              )}
            </g>

            {/* Network nodes */}
            <g>
              {mappableNodes.map((node) => {
                const x = toX(node.lon as number);
                const y = toY(node.lat as number);
                const isSelected = node.id === selectedNodeId;
                const isOrigin = node.role === 'local-system';
                return (
                  <g
                    key={node.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Select ${node.label}`}
                    onClick={() => onSelectNode(node.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onSelectNode(node.id);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    {isOrigin && (
                      <circle cx={x} cy={y} r={26} fill={`url(#glow-${gradientId})`}>
                        <animate attributeName="r" values="14;30;14" dur="3.2s" repeatCount="indefinite" />
                      </circle>
                    )}
                    {isSelected && (
                      <circle cx={x} cy={y} r={11} fill="none" stroke="#22d3ee" strokeWidth="1.2" opacity="0.9" />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={isOrigin ? 5 : 3.8}
                      fill={ROLE_FILL[node.role]}
                      stroke="#04101c"
                      strokeWidth="1.4"
                    />
                    <title>{`${node.label} · ${node.asn}`}</title>
                  </g>
                );
              })}
            </g>

            {/* Selected label */}
            {selected && selected.lat !== null && selected.lon !== null && (
              <g>
                <line
                  x1={toX(selected.lon)}
                  y1={toY(selected.lat)}
                  x2={toX(selected.lon) + 14}
                  y2={toY(selected.lat) - 18}
                  stroke="#22d3ee"
                  strokeWidth="0.9"
                  opacity="0.8"
                />
                <rect
                  x={toX(selected.lon) + 14}
                  y={toY(selected.lat) - 40}
                  width={Math.min(230, Math.max(110, selected.label.length * 6.2))}
                  height="24"
                  rx="4"
                  fill="#071a26"
                  stroke="#164e63"
                  strokeWidth="0.8"
                  opacity="0.96"
                />
                <text
                  x={toX(selected.lon) + 22}
                  y={toY(selected.lat) - 24}
                  fill="#a5f3fc"
                  fontSize="11"
                  fontFamily="ui-monospace, monospace"
                >
                  {selected.label.length > 30 ? `${selected.label.slice(0, 29)}…` : selected.label}
                </text>
              </g>
            )}
          </svg>

          {originX === null && (
            <div className="absolute inset-0 flex items-center justify-center">
              <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                No coordinates available for this network — map markers are hidden.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 px-4 py-2 text-[10px] font-mono text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Radar className="h-3 w-3 text-cyan-400" />
            {mappableNodes.length} nodes · {arcs.length} rendered paths
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Crosshair className="h-3 w-3 text-slate-500" />
            {selected ? `focus: ${selected.city}, ${selected.country}` : 'click a marker to focus'}
          </span>
        </div>
      </div>
    </div>
  );
}
