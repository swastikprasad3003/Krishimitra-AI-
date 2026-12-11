import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Compass,
  Gauge,
  Loader2,
  Lock,
  MapPinned,
  Radio,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import type { NetworkScanResult } from '../types/network';
import { buildRouteSegments, projectOnPoster, smoothstep, type LatLon } from './geo';
import { useInView, useIntroProgress, usePrefersReducedMotion } from './useIntroProgress';
import EarthIntroScene, { type Quality } from './EarthIntroScene';
import MeshBackdrop from './MeshBackdrop';

interface ScrollIntroProps {
  scanData: NetworkScanResult | null;
  onSkip: () => void;
  onComplete: () => void;
  onOpenDashboard: (focusScanner?: boolean) => void;
  onOpenKnowledge: () => void;
  onOpenSecurityGuide: () => void;
  onOpenSettings: () => void;
}

const POSTER_SRC = '/textures/earth/poster.jpg';

function phaseOpacity(
  progress: number,
  fadeInStart: number,
  fadeInEnd: number,
  fadeOutStart: number,
  fadeOutEnd: number,
): number {
  const appear = smoothstep(fadeInStart, fadeInEnd, progress);
  const disappear = 1 - smoothstep(fadeOutStart, fadeOutEnd, progress);
  return Math.min(appear, disappear);
}

function SkipIntroButton({ onSkip }: { onSkip: () => void }) {
  return (
    <button
      type="button"
      onClick={onSkip}
      autoFocus
      className="fixed right-4 top-4 z-[95] inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-[#061019]/90 px-4 py-2 text-xs font-semibold text-cyan-100 shadow-lg shadow-black/40 backdrop-blur transition-colors hover:border-cyan-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#04070f]"
    >
      Skip intro
      <ArrowRight className="h-3.5 w-3.5" />
    </button>
  );
}

interface Topic {
  id: string;
  title: string;
  sentence: string;
  action: string;
  icon: typeof ScanLine;
  onClick: () => void;
  disabled?: boolean;
}

function TopicCard({ topic, index }: { topic: Topic; index: number }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const inView = useInView(ref, { threshold: 0.35 });
  const Icon = topic.icon;

  return (
    <div
      ref={ref}
      className={`group relative overflow-hidden rounded-2xl border border-slate-800/80 bg-[#070d17]/90 p-6 transition-all duration-700 ease-out sm:p-7 ${
        inView ? 'translate-y-0 opacity-100' : 'translate-y-8 opacity-0'
      }`}
    >
      <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-cyan-500/5 blur-2xl transition-opacity group-hover:bg-cyan-400/10" />
      <div className="flex items-start justify-between gap-4">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-300">
          <Icon className="h-5 w-5" />
        </span>
        <span className="font-mono text-[11px] text-slate-500">
          {String(index + 1).padStart(2, '0')}
        </span>
      </div>

      <h3 className="mt-5 text-lg font-semibold tracking-tight text-slate-50 sm:text-xl">
        {topic.title}
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">{topic.sentence}</p>

      <button
        type="button"
        onClick={topic.onClick}
        disabled={topic.disabled}
        className={`mt-5 inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
          topic.disabled
            ? 'cursor-not-allowed border-slate-800 text-slate-500'
            : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:border-cyan-300 hover:bg-cyan-500/20 hover:text-white'
        }`}
      >
        {topic.disabled && <Lock className="h-3.5 w-3.5" />}
        {topic.action}
        {!topic.disabled && <ArrowRight className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

export default function ScrollIntro({
  scanData,
  onSkip,
  onComplete,
  onOpenDashboard,
  onOpenKnowledge,
  onOpenSecurityGuide,
  onOpenSettings,
}: ScrollIntroProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const topicsRef = useRef<HTMLDivElement | null>(null);

  const reducedMotion = usePrefersReducedMotion();
  const { progressRef, displayProgress } = useIntroProgress(sectionRef, {
    enabled: !reducedMotion,
  });
  const topicsInView = useInView(topicsRef, { threshold: 0.05, once: false });

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [released, setReleased] = useState(false);
  const completedRef = useRef(false);

  const userLocation: LatLon | null = useMemo(() => {
    const system = scanData?.localSystem;
    if (!system || system.lat == null || system.lon == null) return null;
    return { lat: system.lat, lon: system.lon };
  }, [scanData]);

  const routeSegments = useMemo(
    () => buildRouteSegments(scanData?.nodes, scanData?.traces),
    [scanData],
  );

  const posterSrc = useMemo(() => {
    if (typeof window === 'undefined') return POSTER_SRC;
    return window.matchMedia?.('(max-width: 820px)').matches
      ? '/textures/earth/poster-sm.jpg'
      : POSTER_SRC;
  }, []);

  const quality: Quality = useMemo(() => {
    if (typeof window === 'undefined') return 'high';
    const small = window.matchMedia?.('(max-width: 820px)').matches ?? false;
    const cores = navigator.hardwareConcurrency ?? 8;
    return small || cores <= 4 ? 'low' : 'high';
  }, []);

  // Release the pin the moment the dashboard starts entering the viewport.
  useEffect(() => {
    if (reducedMotion) return;
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting || completedRef.current) return;
          completedRef.current = true;
          setReleased(true);
          onComplete();
        });
      },
      { threshold: 0, rootMargin: '0px 0px -8% 0px' },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [onComplete, reducedMotion]);

  const handleSkip = useCallback(() => {
    onSkip();
  }, [onSkip]);

  const topics: Topic[] = [
    {
      id: 'trace',
      title: 'Trace your connection',
      sentence:
        'Resolve your public egress IP, its city, and the network that actually announces it — no install, no agent.',
      action: 'Scan your connection',
      icon: ScanLine,
      onClick: () => onOpenDashboard(true),
    },
    {
      id: 'upstreams',
      title: 'Know your upstream providers',
      sentence:
        'See which Tier-1 transit providers your ISP buys reachability from, and where your traffic changes hands.',
      action: 'Open transit radar',
      icon: Radio,
      onClick: () => onOpenDashboard(false),
    },
    {
      id: 'measured',
      title: 'See what is measured vs estimated',
      sentence:
        'Every panel labels its source — real probe latency, public registry data, or an inferred BGP edge.',
      action: 'Read the network guide',
      icon: Gauge,
      onClick: onOpenKnowledge,
    },
    {
      id: 'campus',
      title: 'Map campus signal',
      sentence:
        'A planned view for campuses and offices that overlays Wi-Fi coverage and access-point health on the map.',
      action: 'Coming soon',
      icon: MapPinned,
      onClick: () => undefined,
      disabled: true,
    },
  ];

  const earthFade = ready ? 1 : 0;
  const darknessOpacity = 0.82 * (1 - smoothstep(0, 0.1, displayProgress));
  const titleOpacity = reducedMotion ? 1 : 1 - smoothstep(0.13, 0.23, displayProgress);
  const scrollHintOpacity = reducedMotion ? 0 : 1 - smoothstep(0.02, 0.08, displayProgress);
  const arcsLabelOpacity = reducedMotion
    ? 0
    : phaseOpacity(displayProgress, 0.12, 0.24, 0.82, 0.9);
  const routeLabelOpacity = reducedMotion ? 1 : smoothstep(0.86, 0.95, displayProgress);
  const resolveOpacity = reducedMotion ? 1 : smoothstep(0.86, 0.97, displayProgress);

  const liveStatus = reducedMotion
    ? 'Static Earth view. Scrolling is unaffected.'
    : displayProgress < 0.1
      ? 'Introduction. Earth fading in.'
      : displayProgress < 0.85
        ? 'Earth rotating; illustrative network lines increasing with scroll.'
        : 'Revolution complete. Your estimated route is highlighted.';

  if (reducedMotion) {
    return (
      <section className="relative z-10 bg-[#04070f] text-slate-100" aria-label="Introduction">
        <SkipIntroButton onSkip={handleSkip} />

        <div className="relative mx-auto grid min-h-[100svh] w-full max-w-6xl items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:py-20">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-cyan-400">
              Signal Truth · static view
            </p>
            <h2 className="mt-4 text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Where does your network really come from?
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
              Your motion preferences are respected, so the globe is shown as a still image with your
              estimated location marked. Everything below scrolls normally.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onOpenDashboard(false)}
                className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Open dashboard
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenKnowledge}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-cyan-400"
              >
                Network guide
              </button>
            </div>
          </div>

          <div className="relative mx-auto aspect-square w-full max-w-[440px]">
            <img
              src={posterSrc}
              alt="Static view of Earth centred on Asia, with your estimated network location marked."
              className="h-full w-full rounded-full object-cover"
              width={1600}
              height={1600}
            />
            {userLocation &&
              (() => {
                const point = projectOnPoster(userLocation.lat, userLocation.lon);
                if (!point.visible) {
                  return (
                    <p className="mt-4 text-center text-xs text-slate-500">
                      Your location is on the far side of this static view.
                    </p>
                  );
                }
                return (
                  <span
                    className="absolute -translate-x-1/2 -translate-y-1/2"
                    style={{ left: `${point.xPct}%`, top: `${point.yPct}%` }}
                  >
                    <span className="absolute -inset-3 rounded-full border border-cyan-300/60" />
                    <span className="block h-2.5 w-2.5 rounded-full bg-cyan-300 shadow-[0_0_12px_2px_rgba(34,211,238,0.8)]" />
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-[10px] uppercase tracking-wide text-cyan-200">
                      You (estimated)
                    </span>
                  </span>
                );
              })()}
          </div>
        </div>

        <TopicsBlock
          topics={topics}
          topicsRef={topicsRef}
          topicsInView={false}
          showBackdrop={false}
          posterSrc={posterSrc}
          onOpenSecurityGuide={onOpenSecurityGuide}
          onOpenSettings={onOpenSettings}
        />
      </section>
    );
  }

  return (
    <section
      ref={sectionRef}
      className="relative z-10 bg-[#04070f] text-slate-100"
      aria-label="Cinematic introduction"
    >
      {!released && <SkipIntroButton onSkip={handleSkip} />}

      <p className="sr-only" role="status" aria-live="polite">
        {liveStatus}
      </p>

      {/* Section 1 — pinned globe, ~400vh of scroll */}
      <div className="relative h-[400vh]">
        <div className="sticky top-0 h-[100svh] w-full overflow-hidden">
          <img
            src={posterSrc}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-contain transition-opacity duration-700"
            style={{ opacity: 1 - earthFade }}
            width={1600}
            height={1600}
            decoding="async"
          />

          <MeshBackdrop progressRef={progressRef} />

          <div
            className="absolute inset-0 transition-opacity duration-700"
            style={{ opacity: earthFade }}
          >
            <EarthIntroScene
              progressRef={progressRef}
              routeSegments={routeSegments}
              userLocation={userLocation}
              quality={quality}
              onReady={() => setReady(true)}
              onFail={() => setFailed(true)}
            />
          </div>

          {/* Cinematic vignette keeps the typography readable over the globe. */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_28%,rgba(4,7,15,0.72)_100%)]" />

          {/* Darkness that lifts during the first 10% of scroll. */}
          <div
            className="pointer-events-none absolute inset-0 bg-[#04070f]"
            style={{ opacity: darknessOpacity }}
          />

          {/* Title */}
          <div
            className="pointer-events-none absolute inset-x-0 top-[12vh] px-5 text-center"
            style={{ opacity: titleOpacity, transform: `translateY(${(1 - titleOpacity) * 14}px)` }}
          >
            <p className="font-mono text-[10px] uppercase tracking-[0.34em] text-cyan-400 sm:text-[11px]">
              Signal Truth · network provenance
            </p>
            <h2 className="mx-auto mt-4 max-w-3xl text-balance text-3xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Where does your network really come from?
            </h2>
          </div>

          {/* Scroll hint */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-8 flex flex-col items-center gap-2 text-slate-400"
            style={{ opacity: scrollHintOpacity }}
          >
            <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-slate-500">
              Scroll
            </span>
            <ArrowDown className="h-4 w-4 animate-bounce text-cyan-400" />
          </div>

          {/* Loading / failure state */}
          {!ready && !failed && (
            <div className="pointer-events-none absolute bottom-6 left-4 inline-flex items-center gap-2 rounded-full border border-slate-700/70 bg-[#050b14]/80 px-3 py-1.5 text-[10px] font-mono uppercase tracking-wide text-slate-400 backdrop-blur">
              <Loader2 className="h-3 w-3 animate-spin text-cyan-400" />
              Loading {quality === 'high' ? '4K' : '2K'} Earth textures
            </div>
          )}
          {failed && (
            <div className="pointer-events-none absolute bottom-6 left-4 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[10px] font-mono uppercase tracking-wide text-amber-200">
              High-resolution globe unavailable · static view
            </div>
          )}

          {/* Honesty labels */}
          <div className="pointer-events-none absolute inset-x-0 bottom-20 px-4 sm:bottom-24">
            <div className="mx-auto flex max-w-6xl flex-col items-start gap-2">
              <div
                className="inline-flex items-center gap-2 rounded-full border border-slate-700/70 bg-[#050b14]/75 px-3 py-1.5 text-[10px] font-mono uppercase tracking-wide text-slate-300 backdrop-blur"
                style={{ opacity: arcsLabelOpacity }}
              >
                <Sparkles className="h-3 w-3 text-cyan-400" />
                Illustrative network lines · sample exchange &amp; cable data
              </div>
              <div
                className="inline-flex items-center gap-2 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-[10px] font-mono uppercase tracking-wide text-cyan-200 backdrop-blur"
                style={{ opacity: routeLabelOpacity }}
              >
                <Compass className="h-3 w-3" />
                Your route (estimated)
                {scanData?.localSystem.asn ? ` · ${scanData.localSystem.asn}` : ' · awaiting scan'}
              </div>
            </div>
          </div>

          {/* Resolution CTA */}
          <div
            className="absolute inset-x-0 bottom-6 px-4 sm:bottom-8"
            style={{
              opacity: resolveOpacity,
              pointerEvents: resolveOpacity > 0.5 ? 'auto' : 'none',
            }}
          >
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                {scanData ? (
                  <>
                    <span className="font-mono text-slate-200">{scanData.localSystem.ip}</span>
                    {' · '}
                    {scanData.localSystem.city ?? 'Unknown'}, {scanData.localSystem.countryCode ?? 'XX'}
                    {' · '}
                    {scanData.upstreamCount} upstream{scanData.upstreamCount === 1 ? '' : 's'}
                  </>
                ) : (
                  'Scanning your egress network…'
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenDashboard(false)}
                  className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  Open dashboard
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDashboard(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-600 px-4 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400"
                >
                  Scan a target
                </button>
              </div>
            </div>
          </div>

          {/* Progress rail */}
          <div className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 flex-col items-center gap-2 sm:flex">
            <span className="font-mono text-[9px] uppercase tracking-wide text-slate-500">Intro</span>
            <div className="h-32 w-[3px] overflow-hidden rounded-full bg-slate-800">
              <div
                className="w-full rounded-full bg-gradient-to-b from-cyan-400 to-sky-500"
                style={{ height: `${Math.round(displayProgress * 100)}%` }}
              />
            </div>
            <span className="font-mono text-[9px] text-slate-500">
              {Math.round(displayProgress * 100)}%
            </span>
          </div>
        </div>
      </div>

      {/* Section 2 — topics, with a dimmed globe behind them */}
      <TopicsBlock
        topics={topics}
        topicsRef={topicsRef}
        topicsInView={topicsInView}
        showBackdrop
        posterSrc={posterSrc}
        onOpenSecurityGuide={onOpenSecurityGuide}
        onOpenSettings={onOpenSettings}
      />

      {/* Sentinel: when this reaches the viewport the pin releases. */}
      <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
    </section>
  );
}

interface TopicsBlockProps {
  topics: Topic[];
  topicsRef: React.MutableRefObject<HTMLDivElement | null>;
  topicsInView: boolean;
  showBackdrop: boolean;
  posterSrc: string;
  onOpenSecurityGuide: () => void;
  onOpenSettings: () => void;
}

function TopicsBlock({
  topics,
  topicsRef,
  topicsInView,
  showBackdrop,
  posterSrc,
  onOpenSecurityGuide,
  onOpenSettings,
}: TopicsBlockProps) {
  return (
    <div ref={topicsRef} className="relative z-10 bg-[#04070f]">
      {showBackdrop && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-0 transition-opacity duration-700 ${
            topicsInView ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <img
            src={posterSrc}
            alt=""
            className="h-full w-full scale-125 object-cover opacity-[0.14] blur-md"
            loading="lazy"
            decoding="async"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#04070f] via-[#04070f]/80 to-[#04070f]" />
        </div>
      )}

      <div className="relative z-10 mx-auto max-w-6xl px-5 pb-24 pt-16 sm:px-8 sm:pt-24">
        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-cyan-400">
          What the radar actually shows
        </p>
        <h2 className="mt-3 max-w-3xl text-balance text-2xl font-semibold leading-tight tracking-tight text-white sm:text-4xl">
          Four things this map can tell you — and one it can’t, yet.
        </h2>

        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {topics.map((topic, index) => (
            <TopicCard key={topic.id} topic={topic} index={index} />
          ))}
        </div>

        <div className="mt-12 flex flex-wrap items-center gap-3 border-t border-slate-800/80 pt-8 text-sm text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Compass className="h-4 w-4 text-cyan-400" />
            Keep scrolling for the live dashboard, or open a guide:
          </span>
          <button
            type="button"
            onClick={onOpenSecurityGuide}
            className="rounded-md border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-400"
          >
            Security guide
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-md border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-400"
          >
            Settings
          </button>
        </div>
      </div>
    </div>
  );
}
