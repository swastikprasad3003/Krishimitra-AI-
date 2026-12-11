import { BookOpen, ExternalLink, Globe2, ScanLine, ShieldCheck, Sparkles } from 'lucide-react';
import type { NetworkScanResult } from '../types/network';

export type KnowledgeMode = 'knowledge' | 'security-guide';

interface KnowledgePagesProps {
  mode: KnowledgeMode;
  scanData: NetworkScanResult | null;
  onSwitchMode: (mode: KnowledgeMode) => void;
  onOpenAiHelp: () => void;
  onScanTarget: (target: string) => void;
}

interface Section {
  id: string;
  title: string;
  summary: string;
  body: string;
  bullets: string[];
}

const NETWORK_SECTIONS: Section[] = [
  {
    id: 'what-is-measured',
    title: 'What a scan actually measures',
    summary: 'Egress coordinates, not your GPS pin.',
    body:
      'Every request arrives from an IP address, and public registries map that address to an approximate city and network operator. The scan never sees your device location, Wi-Fi name, or anything stored on your machine. Anything that says otherwise is guessing.',
    bullets: [
      'GeoIP accuracy is city-level at best and often resolves to the ISP’s regional anchor.',
      'Mobile carriers, CGNAT and commercial VPNs can place you hundreds of kilometres away.',
      'Latency is measured from our edge node to public anycast endpoints — not from your device.',
    ],
  },
  {
    id: 'asn-bgp',
    title: 'Autonomous Systems &amp; BGP',
    summary: 'How "upstream providers" are derived.',
    body:
      'The internet is a mesh of Autonomous Systems. Each AS advertises the IP prefixes it can reach through BGP, and neighbouring ASes record those announcements. Signal Truth reads the origin AS for your prefix, then lists the transit providers it buys connectivity from and the internet exchanges where it peers.',
    bullets: [
      'An ASN (e.g. AS13335) identifies a network, not a physical data centre.',
      'Transit relationships are directional: your ISP pays upstreams to reach the wider internet.',
      'Peering at an IXP is usually settlement-free and often lowers latency.',
      'Upstream/downstream counts are graph degree, not a quality score.',
    ],
  },
  {
    id: 'rpki',
    title: 'RPKI &amp; route origin validation',
    summary: 'Cryptographic proof that a prefix belongs to its AS.',
    body:
      'A Route Origin Authorization (ROA) is a signed statement that a specific AS may originate a specific prefix. Validators compare BGP announcements against ROAs. A mismatch can indicate a misconfiguration — or a prefix hijack.',
    bullets: [
      '"valid" means a covering ROA exists and the origin AS matches it.',
      '"invalid (origin mismatch)" means a ROA exists but a different AS is announcing the prefix.',
      'RPKI protects routing integrity. It says nothing about whether a site is trustworthy.',
    ],
  },
  {
    id: 'latency',
    title: 'Latency, jitter and packet loss',
    summary: 'Why a number that looks fine can still feel slow.',
    body:
      'Round-trip time is dominated by the speed of light in fibre — roughly 0.01 ms per kilometre, plus queueing. Jitter is the variance between samples; packet loss is the share of probes that never returned. High jitter with low average latency still breaks video calls and SSH sessions.',
    bullets: [
      'Under ~40 ms reads as local; 40–120 ms is normal for cross-continent routes.',
      'A single 200 ms spike is usually congestion or a reroute, not a broken link.',
      'Loss above ~1% is worth investigating; sustained loss above 5% is user-visible.',
      'Anycast services (Cloudflare, Google DNS) often answer from a nearby PoP, flattering the average.',
    ],
  },
  {
    id: 'dnsbl',
    title: 'DNSBL &amp; reputation lists',
    summary: 'Shared IPs make reputation noisy.',
    body:
      'DNS blocklists publish addresses observed sending spam or malware. On residential and mobile ranges, CGNAT means thousands of subscribers share one public address, so a listing may reflect someone else’s behaviour. A clean result is also not an all-clear.',
    bullets: [
      'Check whether your provider rotates egress addresses before chasing a listing.',
      'Request delisting only after fixing the underlying cause.',
      'Reputation is not a substitute for endpoint protection.',
    ],
  },
  {
    id: 'reading-the-map',
    title: 'Reading the map honestly',
    summary: 'Nodes are data. Arcs are inference.',
    body:
      'Markers come from real GeoIP coordinates for ASes and IXPs. The connection arcs are inferred from BGP relationships and distance — we do not own the routers, so we cannot observe your actual packet path. Treat arcs as a plausible transit story, not a traceroute.',
    bullets: [
      'Threat pips are global feed entries plotted by their hosting country.',
      'Selecting a node filters the trace table to edges that touch it.',
      'Absent coordinates mean the registry has no usable record — not that a network is missing.',
    ],
  },
];

const SECURITY_SECTIONS: Section[] = [
  {
    id: 'threat-model',
    title: 'A realistic threat model',
    summary: 'What actually gets small teams compromised.',
    body:
      'Most incidents start with credential theft, an unpatched internet-facing service, or a malicious attachment. Nation-state BGP attacks are rare; phishing kits sold for $50 are not. Prioritise the boring, high-frequency attacks first.',
    bullets: [
      'Phishing and adversary-in-the-middle proxies that steal session cookies.',
      'Password reuse and missing MFA on admin consoles, VPNs and email.',
      'Internet-exposed services with known CVEs (VPN appliances, file transfer, CI runners).',
      'Over-privileged API tokens committed to repositories.',
    ],
  },
  {
    id: 'reading-the-feed',
    title: 'Reading the botnet feed correctly',
    summary: 'Situational awareness, not a diagnosis.',
    body:
      'The feed maps publicly reported command-and-control servers. Seeing a server in your country — or even in your ISP — does not mean your network is infected. Correlation requires data from your own devices and flows.',
    bullets: [
      'Feed entries describe hosting location, not the victim’s location.',
      'Attackers rent bulletproof hosting, so ASN reputation is weak evidence.',
      'A host can disappear from the feed within hours after takedown.',
      'Use the feed to build blocklists and for context in incident reviews.',
    ],
  },
  {
    id: 'hardening',
    title: 'Baseline hardening checklist',
    summary: 'Controls that stop the majority of incidents.',
    body:
      'None of these are exotic. The point is to make the cheap attacks expensive and to shorten the window between compromise and detection.',
    bullets: [
      'Enforce phishing-resistant MFA (passkeys or hardware keys) on email and admin access.',
      'Patch internet-facing services within days; track CVEs for anything you expose.',
      'Segment networks so a compromised laptop cannot reach management interfaces.',
      'Keep tested, offline backups and rehearse a restore.',
      'Send DNS logs and egress flow logs somewhere attackers cannot delete them.',
    ],
  },
  {
    id: 'detection',
    title: 'Detecting compromise early',
    summary: 'Signals worth alerting on.',
    body:
      'Detection is about baselines. Establish what normal egress looks like for your network, then alert on durable deviations rather than one-off spikes.',
    bullets: [
      'New external destinations contacted by many internal hosts in a short window.',
      'DNS queries with unusually long, high-entropy labels — a beaconing and tunnelling tell.',
      'Scheduled outbound connections at exact intervals (jitter is a malware evasion technique).',
      'Authentication from a new ASN or country shortly after a successful login.',
      'Large uploads to consumer file-sharing or unknown cloud storage.',
    ],
  },
  {
    id: 'response',
    title: 'If something is already compromised',
    summary: 'Order of operations matters.',
    body:
      'Contain first, but preserve evidence. Reimaging before collecting artefacts destroys the timeline you need to understand scope.',
    bullets: [
      'Isolate the host at the network layer without powering it off.',
      'Capture memory, logs and the egress connections before wiping anything.',
      'Rotate credentials and revoke sessions and tokens, not just passwords.',
      'Check for persistence: scheduled tasks, new service accounts, OAuth grants.',
      'Document scope and timing — regulators and customers will ask.',
    ],
  },
  {
    id: 'routing-risk',
    title: 'Routing and DDoS risk',
    summary: 'Protecting reachability, not just hosts.',
    body:
      'If you announce your own prefixes, routing hygiene is part of your security posture. Hijacks and route leaks usually come from misconfiguration rather than malice.',
    bullets: [
      'Sign ROAs for every announced prefix and publish them well before cutovers.',
      'Filter customer and peer announcements with IRR-backed prefix lists and max-prefix limits.',
      'Use anycast or a scrubbing provider for volumetric DDoS defence.',
      'Monitor BGP visibility from multiple vantage points, not just your own routers.',
    ],
  },
];

function renderRichText(text: string) {
  return text.replace(/&amp;/g, '&');
}

export default function KnowledgePages({
  mode,
  scanData,
  onSwitchMode,
  onOpenAiHelp,
  onScanTarget,
}: KnowledgePagesProps) {
  const isSecurity = mode === 'security-guide';
  const sections = isSecurity ? SECURITY_SECTIONS : NETWORK_SECTIONS;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-600 dark:text-cyan-400">
            {isSecurity ? <ShieldCheck className="h-3.5 w-3.5" /> : <BookOpen className="h-3.5 w-3.5" />}
            Explainer library
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            {isSecurity ? 'Security Guide' : 'Network Guide'}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {isSecurity
              ? 'How to read threat telemetry, what actually gets small teams breached, and the controls worth doing first.'
              : 'How the scan works under the hood: egress GeoIP, ASN relationships, RPKI validation, latency measurement and DNSBL reputation.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-0.5 text-xs">
            {(
              [
                { id: 'knowledge', label: 'Network Guide' },
                { id: 'security-guide', label: 'Security Guide' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSwitchMode(tab.id)}
                aria-pressed={mode === tab.id}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                  mode === tab.id
                    ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onOpenAiHelp}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 dark:bg-cyan-500 px-3 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-cyan-500 dark:hover:bg-cyan-400 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Ask AI Help
          </button>
        </div>
      </header>

      {scanData && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 px-4 py-3 text-sm text-slate-700 dark:text-slate-300">
          <span className="font-medium text-slate-900 dark:text-slate-100">
            Applied to your scan:
          </span>{' '}
          egress <span className="font-mono">{scanData.localSystem.ip}</span> is announced by{' '}
          <span className="font-mono text-cyan-700 dark:text-cyan-300">
            {scanData.localSystem.asn}
          </span>{' '}
          ({scanData.localSystem.isp ?? 'unknown ISP'}) with {scanData.upstreamCount} upstream
          {scanData.upstreamCount === 1 ? '' : 's'} and RPKI status{' '}
          <span className="font-mono">{scanData.rpkiStatus}</span>.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <nav aria-label="Sections" className="lg:col-span-3">
          <div className="lg:sticky lg:top-4 space-y-1">
            <div className="px-2 pb-1 text-[10px] font-mono uppercase tracking-wide text-slate-500">
              On this page
            </div>
            {sections.map((section, index) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="flex items-start gap-2 rounded-md px-2 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900/60 hover:text-slate-900 dark:hover:text-slate-200"
              >
                <span className="mt-0.5 font-mono text-[10px] text-slate-400">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>{renderRichText(section.title)}</span>
              </a>
            ))}
          </div>
        </nav>

        <div className="lg:col-span-9 space-y-4">
          {sections.map((section, index) => (
            <article
              key={section.id}
              id={section.id}
              className="scroll-mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-5"
            >
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  {renderRichText(section.title)}
                </h2>
              </div>
              <p className="mt-1 text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
                {section.summary}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {section.body}
              </p>
              <ul className="mt-3 space-y-1.5">
                {section.bullets.map((bullet) => (
                  <li
                    key={bullet}
                    className="flex gap-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400"
                  >
                    <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-cyan-500" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080d18] p-5">
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Globe2 className="h-4 w-4 text-cyan-500" />
              Put it into practice
            </div>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Scan a public target to compare its transit path with your own egress.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {['1.1.1.1', '8.8.8.8', 'github.com', 'bbc.co.uk'].map((target) => (
                <button
                  key={target}
                  type="button"
                  onClick={() => onScanTarget(target)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b101b] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors"
                >
                  <ScanLine className="h-3 w-3 text-cyan-500" />
                  {target}
                </button>
              ))}
              <a
                href="https://www.rfc-editor.org/rfc/rfc6480"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b101b] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors"
              >
                RPKI RFC 6480
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
