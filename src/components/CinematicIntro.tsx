import { useEffect, useRef } from 'react';
import {
  ArrowRight,
  BookOpen,
  Gauge,
  Radar,
  ScanLine,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import type { NetworkScanResult } from '../types/network';

interface CinematicIntroProps {
  scanData: NetworkScanResult | null;
  onSkipIntro: () => void;
  onOpenDashboard: () => void;
  onOpenScanner: () => void;
  onOpenKnowledge: () => void;
  onOpenSecurityGuide: () => void;
  onOpenSettings: () => void;
}

export default function CinematicIntro({
  scanData,
  onSkipIntro,
  onOpenDashboard,
  onOpenScanner,
  onOpenKnowledge,
  onOpenSecurityGuide,
  onOpenSettings,
}: CinematicIntroProps) {
  const primaryRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    primaryRef.current?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onSkipIntro();
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [onSkipIntro]);

  const action = (callback: () => void) => () => {
    onSkipIntro();
    callback();
  };

  const metrics = scanData
    ? [
        { label: 'Egress IP', value: scanData.localSystem.ip },
        {
          label: 'Location',
          value: `${scanData.localSystem.city ?? 'Unknown'}, ${scanData.localSystem.countryCode ?? 'XX'}`,
        },
        { label: 'Origin ASN', value: scanData.localSystem.asn },
        { label: 'Upstreams', value: `${scanData.upstreamCount} transit` },
        { label: 'Feed', value: `${scanData.knownMaliciousHosts.length} hosts` },
      ]
    : [
        { label: 'Egress IP', value: 'resolving…' },
        { label: 'Location', value: 'geo lookup' },
        { label: 'Origin ASN', value: 'RIPEstat' },
        { label: 'Upstreams', value: 'BGP paths' },
        { label: 'Feed', value: 'Feodo tracker' },
      ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="intro-title"
      className="fixed inset-0 z-[60] overflow-y-auto bg-[#04070f]/95 backdrop-blur-sm"
    >
      <div className="pointer-events-none absolute inset-0 grid-backdrop opacity-30" />
      <div className="pointer-events-none absolute -left-40 top-1/4 h-[520px] w-[520px] rounded-full bg-cyan-500/10 blur-[120px]" />
      <div className="pointer-events-none absolute -right-32 bottom-0 h-[420px] w-[420px] rounded-full bg-emerald-500/10 blur-[120px]" />

      <div className="relative mx-auto flex min-h-full w-full max-w-6xl flex-col justify-center px-5 py-10 sm:px-8">
        <div className="animate-riseIn">
          <div className="flex items-center gap-3 text-[11px] font-mono uppercase tracking-[0.32em] text-cyan-400">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-70 animate-pingSlow" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-cyan-400" />
            </span>
            Global transit radar · booting
          </div>

          <h1
            id="intro-title"
            className="mt-5 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-white sm:text-6xl lg:text-7xl"
          >
            See the internet
            <span className="block bg-gradient-to-r from-cyan-300 via-sky-300 to-emerald-300 bg-clip-text text-transparent">
              the way packets do.
            </span>
          </h1>

          <p className="mt-5 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Signal Truth resolves your egress coordinates, walks the BGP transit graph to Tier&nbsp;1
            providers, measures real round-trip latency from our edge, and layers a live global
            botnet feed on top — all without installing anything.
          </p>
        </div>

        {/* Metric ticker */}
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2.5 backdrop-blur"
            >
              <div className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                {metric.label}
              </div>
              <div className="mt-1 truncate font-mono text-sm text-slate-100">{metric.value}</div>
            </div>
          ))}
        </div>

        {/* Actions */}
        <div className="mt-9 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button
            ref={primaryRef}
            type="button"
            onClick={action(onOpenDashboard)}
            className="group inline-flex items-center justify-between gap-3 rounded-xl bg-cyan-500 px-4 py-3.5 text-left text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#04070f]"
          >
            <span className="inline-flex items-center gap-2.5">
              <Gauge className="h-4 w-4" />
              Enter the dashboard
            </span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </button>

          {[
            {
              label: 'Scan a target',
              hint: 'IP, domain or your own egress',
              icon: ScanLine,
              onClick: onOpenScanner,
            },
            {
              label: 'Network guide',
              hint: 'ASNs, BGP, RPKI explained',
              icon: BookOpen,
              onClick: onOpenKnowledge,
            },
            {
              label: 'Security guide',
              hint: 'Threat model & hardening',
              icon: ShieldCheck,
              onClick: onOpenSecurityGuide,
            },
            {
              label: 'Settings & account',
              hint: 'Theme, thresholds, saved scans',
              icon: Settings2,
              onClick: onOpenSettings,
            },
            {
              label: 'Skip intro',
              hint: 'Jump straight to live telemetry',
              icon: Radar,
              onClick: onSkipIntro,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={action(item.onClick)}
                className="group inline-flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-3.5 text-left transition-colors hover:border-cyan-500/60 hover:bg-slate-900/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-100">{item.label}</span>
                  <span className="mt-0.5 block text-[11px] text-slate-400">{item.hint}</span>
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-8 text-[11px] leading-relaxed text-slate-500">
          Press <kbd className="rounded border border-slate-700 px-1 font-mono text-[10px]">Esc</kbd>{' '}
          to skip. This intro only appears once per browser session. Latency values are measured from
          our edge node — never from your device.
        </p>
      </div>
    </div>
  );
}
