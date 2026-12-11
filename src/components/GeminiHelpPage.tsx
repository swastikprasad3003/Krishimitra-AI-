import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  CornerDownLeft,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { NetworkScanResult } from '../types/network';

interface GeminiHelpPageProps {
  scanData: NetworkScanResult | null;
  onOpenKnowledge: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  title?: string;
  body: string;
  bullets?: string[];
}

interface Answer {
  title: string;
  body: string;
  bullets?: string[];
}

const SUGGESTED_PROMPTS = [
  'Explain my network location',
  'Why is my latency high?',
  'What are my upstream providers?',
  'Is my RPKI status a problem?',
  'Should I worry about the botnet feed?',
  'How do I harden this network?',
];

function formatMs(value: number | null): string {
  return value === null ? 'unmeasured' : `${value} ms`;
}

export function buildAnswer(question: string, scanData: NetworkScanResult | null): Answer {
  if (!scanData) {
    return {
      title: 'Run a scan first',
      body:
        'I answer from the current scan result held in this tab. Start a scan from the dashboard (or press "Scan Network") and ask again — I will then reason over your egress ASN, transit providers, latency samples and the global feed.',
      bullets: [
        'Auto-detection reads your public IP from ipify, then looks it up server-side.',
        'No scan data leaves this browser tab when you ask a question.',
      ],
    };
  }

  const q = question.toLowerCase();
  const { localSystem, probeLatencies, nodes, knownMaliciousHosts } = scanData;
  const measured = probeLatencies.filter((probe) => probe.rttMs !== null);
  const avg =
    measured.length > 0
      ? measured.reduce((sum, probe) => sum + (probe.rttMs ?? 0), 0) / measured.length
      : null;
  const slowest = measured.reduce<{ label: string; rttMs: number | null } | null>(
    (worst, probe) => (!worst || (probe.rttMs ?? 0) > (worst.rttMs ?? 0) ? probe : worst),
    null,
  );
  const upstreams = nodes.filter((node) => node.role === 'upstream').map((node) => node.label);
  const ixp = nodes.filter((node) => node.role === 'ixp').map((node) => node.label);
  const critical = knownMaliciousHosts.filter((host) => host.severity === 'critical').length;

  if (/(locat|city|where|geo|coordinate|region)/.test(q)) {
    return {
      title: `Location reads as ${localSystem.city ?? 'unknown'}, ${localSystem.country ?? 'unknown'}`,
      body: `That is the registered GeoIP location of your egress IP ${localSystem.ip} (${localSystem.asn} · ${localSystem.isp ?? 'unknown ISP'}), not the position of your device. Accuracy is ${localSystem.locationAccuracy}, so treat it as a regional hint rather than a street address.`,
      bullets: [
        'Carrier-grade NAT and mobile networks often advertise a regional anchor city.',
        'Commercial VPN or proxy egress will replace your ISP with the VPN provider’s network entirely.',
        localSystem.locationNote,
      ],
    };
  }

  if (/(laten|rtt|ping|slow|jitter|packet|speed|fast)/.test(q)) {
    return {
      title: avg !== null ? `Average probe RTT is ${avg.toFixed(1)} ms` : 'No probe measurements returned',
      body:
        avg !== null
          ? `Across ${measured.length} responsive probes the mean is ${avg.toFixed(1)} ms${slowest ? `, with ${slowest.label} the slowest at ${formatMs(slowest.rttMs)}` : ''}. These are measured from our edge node, so they describe the path from our infrastructure — your own device may see different numbers.`
          : 'Every probe timed out for this scan. That usually means outbound TCP from the measurement node was blocked rather than that your network is down.',
      bullets: [
        'Under ~40 ms reads as local, 40–120 ms is a normal cross-continent hop.',
        'Jitter matters more than the average for calls and interactive sessions.',
        'Anycast endpoints (Cloudflare, Google DNS) answer from a nearby PoP and flatter the average.',
      ],
    };
  }

  if (/(upstream|asn|bgp|transit|provider|isp|peer|ixp|routing)/.test(q)) {
    return {
      title: `${upstreams.length} upstream provider${upstreams.length === 1 ? '' : 's'} inferred`,
      body: `Your origin is ${localSystem.asn} (${localSystem.org ?? localSystem.isp ?? 'unknown network'}), which appears to buy transit from ${upstreams.length > 0 ? upstreams.join(', ') : 'providers we could not resolve'}.${ixp.length > 0 ? ` It also shows peering presence at ${ixp.join(' and ')}.` : ''} Edges are inferred from public BGP data, not observed packet-by-packet.`,
      bullets: [
        'Transit relationships are directional: your ISP pays upstreams for global reach.',
        'Peering at an IXP is usually settlement-free and often shortens the path.',
        `The scan counts ${scanData.downstreamCount} downstream networks for context.`,
      ],
    };
  }

  if (/(rpki|roa|hijack|origin|valid)/.test(q)) {
    const invalid = scanData.rpkiStatus.startsWith('invalid');
    return {
      title: invalid ? 'RPKI reports an origin mismatch' : `RPKI status is ${scanData.rpkiStatus}`,
      body: invalid
        ? `A Route Origin Authorization exists for ${scanData.rpkiPrefix ?? 'this prefix'} but the announcement does not match it. That is more often a stale ROA or a misconfiguration than an active hijack — but it does mean validators may drop or deprioritise the route.`
        : `Validators found a ROA covering ${scanData.rpkiPrefix ?? 'the prefix'} and the origin AS matches. There is no cryptographic proof of a routing problem for this path.`,
      bullets: [
        'RPKI protects routing integrity, not the trustworthiness of the destination.',
        'Check IRR and ROA records whenever a prefix moves between providers.',
        'Invalid routes are still widely accepted; adoption is uneven.',
      ],
    };
  }

  if (/(botnet|threat|malware|feed|infect|compromis|virus)/.test(q)) {
    return {
      title: `${knownMaliciousHosts.length} feed hosts, ${critical} rated critical`,
      body:
        'These are publicly reported command-and-control servers plotted by hosting country. They are global indicators, not observations of your traffic. A server in your country — or in your ISP — is not evidence that you are infected, and a quiet feed is not an all-clear either.',
      bullets: [
        'Correlate with your own DNS and egress logs before drawing conclusions.',
        'Attackers rent hosting, so ASN reputation is weak evidence on its own.',
        'Use the list for blocklists and incident context rather than as a score.',
        'If you suspect infection: isolate the host, preserve logs, rotate credentials and sessions.',
      ],
    };
  }

  if (/(dnsbl|blacklist|blocklist|blocked|spam)/.test(q)) {
    return {
      title:
        scanData.dnsblListed === null
          ? 'DNSBL lookup was unavailable'
          : scanData.dnsblListed
            ? 'This IP appears on a DNS blocklist'
            : 'No DNSBL listing found',
      body:
        scanData.dnsblListed === true
          ? 'Shared addresses on carrier-grade NAT are the usual cause on residential and mobile ranges. Confirm whether your provider rotates egress addresses before requesting delisting, and fix the underlying cause first.'
          : 'No listing was returned for this egress address. Remember that listings lag behaviour and coverage varies between lists, so this is not a guarantee.',
      bullets: [
        'Check the specific list and its delisting process before emailing anyone.',
        'A listing usually reflects the shared IP, not necessarily your devices.',
        'Reputation is not a substitute for endpoint protection.',
      ],
    };
  }

  if (/(harden|secure|protect|improve|fix|recommend|advice|should i)/.test(q)) {
    return {
      title: 'Where I would start on this network',
      body: `For ${localSystem.asn} the scan does not reveal a compromise — it is a topology snapshot. The highest-value work is almost always identity and patching, not routing. Here is a proportionate order of operations.`,
      bullets: [
        'Phishing-resistant MFA on email, VPN and every admin console.',
        'Patch internet-facing services within days; inventory what you expose.',
        'Segment the network so endpoints cannot reach management interfaces.',
        'Ship DNS and egress flow logs off-box and alert on new destinations.',
        'Sign ROAs for prefixes you originate and filter peer announcements.',
      ],
    };
  }

  return {
    title: 'Here is the summary of your current scan',
    body: `Egress ${localSystem.ip} resolves to ${localSystem.city ?? 'unknown'}, ${localSystem.country ?? 'unknown'}, announced by ${localSystem.asn} (${localSystem.isp ?? 'unknown ISP'}) with ${upstreams.length} inferred upstream${upstreams.length === 1 ? '' : 's'}. RPKI is ${scanData.rpkiStatus}, DNSBL is ${scanData.dnsblListed === null ? 'unavailable' : scanData.dnsblListed ? 'listed' : 'clean'}, and the global feed returned ${knownMaliciousHosts.length} hosts.`,
    bullets: [
      avg !== null ? `Mean probe RTT ${avg.toFixed(1)} ms across ${measured.length} responsive probes.` : 'Probes did not return measurements for this scan.',
      `Data sources: GeoIP ${scanData.dataSources.geoip ? 'ok' : 'sample'}, RIPE ${scanData.dataSources.ripe ? 'ok' : 'sample'}, feed ${scanData.dataSources.threatFeed ? 'ok' : 'off'}, probes ${scanData.dataSources.probes ? 'ok' : 'off'}.`,
      'Ask me about location, latency, upstreams, RPKI, the feed or hardening.',
    ],
  };
}

export default function GeminiHelpPage({ scanData, onOpenKnowledge }: GeminiHelpPageProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      title: 'Signal Truth AI Help',
      body:
        'I reason over the scan result held in this tab — egress geo, ASN, transit providers, live latency samples and the global botnet feed. Ask a question or pick a prompt below. Answers are generated locally from the scan payload; nothing is sent to an external model.',
      bullets: [
        'I will not claim to have traced your packets — arcs are inferred from BGP.',
        'Feed entries are global indicators, not evidence about your own network.',
      ],
    },
  ]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, pending]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const ask = (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || pending) return;

    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, role: 'user', body: trimmed },
    ]);
    setInput('');
    setPending(true);

    timerRef.current = window.setTimeout(() => {
      const answer = buildAnswer(trimmed, scanData);
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          title: answer.title,
          body: answer.body,
          bullets: answer.bullets,
        },
      ]);
      setPending(false);
    }, 520);
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-600 dark:text-cyan-400">
            <Sparkles className="h-3.5 w-3.5" />
            Scan-aware assistant
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            AI Help
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Explains your current scan in plain language. No API key or external model is required —
            the assistant answers from the scan payload and documented behaviour.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenKnowledge}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b101b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors"
          >
            <BookOpen className="h-3.5 w-3.5 text-cyan-500" />
            Open network guide
          </button>
          <button
            type="button"
            onClick={() =>
              setMessages((prev) => (prev.length > 1 ? prev.slice(0, 1) : prev))
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b101b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
            Reset chat
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8">
          <div className="flex h-[560px] flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b]">
            <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-xl border px-4 py-3 text-sm leading-relaxed ${
                      message.role === 'user'
                        ? 'border-cyan-500/40 bg-cyan-500/10 text-slate-800 dark:text-slate-100'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080d18] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {message.title && (
                      <div className="mb-1 font-semibold text-slate-900 dark:text-slate-100">
                        {message.title}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{message.body}</p>
                    {message.bullets && message.bullets.length > 0 && (
                      <ul className="mt-2 space-y-1.5">
                        {message.bullets.map((bullet) => (
                          <li key={bullet} className="flex gap-2 text-[13px]">
                            <span
                              aria-hidden="true"
                              className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-cyan-500"
                            />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ))}

              {pending && (
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-500" />
                  Analysing the current scan…
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 p-3">
              <div className="flex flex-wrap gap-1.5 pb-2.5">
                {SUGGESTED_PROMPTS.slice(0, 4).map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => ask(prompt)}
                    disabled={pending}
                    className="rounded-full border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300 hover:border-cyan-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  ask(input);
                }}
                className="flex items-end gap-2"
              >
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      ask(input);
                    }
                  }}
                  rows={2}
                  placeholder="Ask about location, latency, upstreams, RPKI or the threat feed…"
                  aria-label="Ask the scan assistant a question"
                  className="min-h-[46px] flex-1 resize-none rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#080d18] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-cyan-500/70 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || pending}
                  className="inline-flex h-[46px] items-center gap-1.5 rounded-lg bg-cyan-600 dark:bg-cyan-500 px-4 text-xs font-semibold text-white dark:text-slate-950 hover:bg-cyan-500 dark:hover:bg-cyan-400 disabled:opacity-50 transition-colors"
                >
                  <ArrowUp className="h-4 w-4" />
                  Ask
                </button>
              </form>
              <p className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                <CornerDownLeft className="h-3 w-3" />
                Enter sends · Shift+Enter adds a new line
              </p>
            </div>
          </div>
        </div>

        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-4">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Current scan context
            </div>
            {scanData ? (
              <dl className="mt-2 space-y-1.5 text-xs">
                {[
                  ['Egress IP', scanData.localSystem.ip],
                  [
                    'Location',
                    `${scanData.localSystem.city ?? 'Unknown'}, ${scanData.localSystem.country ?? 'Unknown'}`,
                  ],
                  ['Origin ASN', scanData.localSystem.asn],
                  ['ISP', scanData.localSystem.isp ?? 'Unknown'],
                  ['Upstreams', String(scanData.upstreamCount)],
                  ['RPKI', scanData.rpkiStatus],
                  ['Feed hosts', String(scanData.knownMaliciousHosts.length)],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                    <dd className="truncate font-mono text-slate-800 dark:text-slate-200">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No scan loaded yet. Start one from the dashboard to unlock scan-aware answers.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-4">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              More prompts
            </div>
            <div className="mt-2 flex flex-col gap-1.5">
              {SUGGESTED_PROMPTS.slice(4).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => ask(prompt)}
                  disabled={pending}
                  className="rounded-md border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-left text-[11px] text-slate-600 dark:text-slate-300 hover:border-cyan-500 disabled:opacity-50 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
            <div className="flex items-center gap-1.5 font-semibold">
              <Trash2 className="h-3.5 w-3.5" />
              Privacy
            </div>
            Chat history is kept only in this tab. Questions are matched against the scan payload in
            your browser and are not transmitted anywhere.
          </div>
        </aside>
      </div>
    </div>
  );
}
