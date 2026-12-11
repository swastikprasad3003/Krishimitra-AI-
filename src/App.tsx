import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookmarkPlus,
  Globe2,
  Loader2,
  LocateFixed,
  LogIn,
  LogOut,
  Moon,
  Pause,
  Play,
  Radar,
  ShieldAlert,
  Sun,
  UserPlus,
} from 'lucide-react';
import ScrollIntro from './intro/ScrollIntro';
import EarthRadar3D from './components/EarthRadar3D';
import GeminiHelpPage from './components/GeminiHelpPage';
import KnowledgePages from './components/KnowledgePages';
import SettingsAndAccountPage from './components/SettingsAndAccountPage';
import TacticalWorldMap from './components/TacticalWorldMap';
import TelemetryGraphs from './components/TelemetryGraphs';
import TracesAndThreatsPanel from './components/TracesAndThreatsPanel';
import {
  DEFAULT_USER_SETTINGS,
  deleteSavedScan,
  getKnownAccounts,
  listSavedScans,
  loadOrCreateUserProfile,
  removeKnownAccount,
  saveScanSnapshot,
  saveUserSettings,
  signInWithGoogleAccount,
  signOutAccount,
  subscribeAuth,
  type KnownAccount,
  type SavedScanRecord,
  type UserSettings,
} from './lib/firebase';
import type { NetworkScanResult, ProbeLatency, TelemetryPoint } from './types/network';

type ActivePage = 'dashboard' | 'knowledge' | 'security-guide' | 'ai-help' | 'settings';

const LOCAL_SETTINGS_KEY = 'signaltruth_local_settings';
const LEGACY_SETTINGS_KEY = 'meshpulse_local_settings';
const SKIP_INTRO_SESSION_KEY = 'signaltruth_skip_intro';
const AUTO_DETECT_FAILED_MSG =
  "We couldn't detect your connection automatically. Enter a public IP address or domain to scan.";

function readSessionSkipIntro(): boolean {
  try {
    return sessionStorage.getItem(SKIP_INTRO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionSkipIntro(): void {
  try {
    sessionStorage.setItem(SKIP_INTRO_SESSION_KEY, '1');
  } catch {
    // Ignore restricted sessionStorage errors
  }
}

function readLocalSettings(): UserSettings {
  try {
    const raw =
      localStorage.getItem(LOCAL_SETTINGS_KEY) || localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (!raw) return DEFAULT_USER_SETTINGS;
    return { ...DEFAULT_USER_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

async function fetchIpifyEndpoint(url: string, timeoutMs = 4000): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { ip?: unknown };
    if (typeof data?.ip === 'string' && data.ip.trim().length > 0) {
      return data.ip.trim();
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function safeJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function detectBrowserPublicIp(): Promise<string | null> {
  const primary = await fetchIpifyEndpoint('https://api.ipify.org?format=json', 4000);
  if (primary) return primary;
  return fetchIpifyEndpoint('https://api64.ipify.org?format=json', 4000);
}

export default function App() {
  const [activePage, setActivePage] = useState<ActivePage>('dashboard');
  const [introSkipped, setIntroSkipped] = useState<boolean>(() => readSessionSkipIntro());
  const [introComplete, setIntroComplete] = useState(false);
  const [scanData, setScanData] = useState<NetworkScanResult | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryPoint[]>([]);
  const [probeLatencies, setProbeLatencies] = useState<ProbeLatency[]>([]);
  const [targetInput, setTargetInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const targetInputRef = useRef<HTMLInputElement | null>(null);
  const scanIdRef = useRef(0);
  const scanAbortRef = useRef<AbortController | null>(null);
  const hasInitializedScanRef = useRef(false);
  const showIntro = activePage === 'dashboard' && !introSkipped;
  const introChromeHidden = showIntro && !introComplete;
  const showIntroRef = useRef(showIntro);
  showIntroRef.current = showIntro;

  // User settings, theme & auth state
  const [settings, setSettings] = useState<UserSettings>(() => readLocalSettings());
  const [streamActive, setStreamActive] = useState(() => readLocalSettings().autoStream);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [knownAccounts, setKnownAccounts] = useState<KnownAccount[]>(() => getKnownAccounts());
  const [savedScans, setSavedScans] = useState<SavedScanRecord[]>([]);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<string | null>(null);
  const [bookmarkMessage, setBookmarkMessage] = useState<string | null>(null);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = subscribeAuth(async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setKnownAccounts(getKnownAccounts());
        try {
          const loaded = await loadOrCreateUserProfile(nextUser, readLocalSettings());
          setSettings(loaded);
          setStreamActive(loaded.autoStream);
          const scans = await listSavedScans(nextUser.uid);
          setSavedScans(scans);
        } catch (err) {
          console.error('Profile sync error:', err);
        }
      } else {
        setSavedScans([]);
      }
    });
    return unsub;
  }, []);

  const focusTargetInput = useCallback(() => {
    window.requestAnimationFrame(() => {
      targetInputRef.current?.focus();
    });
  }, []);

  const runScan = useCallback(async (target = '') => {
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;
    const currentScanId = ++scanIdRef.current;

    setLoading(true);
    setError(null);
    setBookmarkMessage(null);
    try {
      const trimmedTarget = target.trim();
      const url = trimmedTarget
        ? `/api/scan?target=${encodeURIComponent(trimmedTarget)}`
        : '/api/scan?target=self';
      const res = await fetch(url, { signal: controller.signal });
      if (currentScanId !== scanIdRef.current) return;

      if (res.status === 429) {
        throw new Error('Too many requests. Wait a minute and try again.');
      }

      const data = await safeJson<Partial<NetworkScanResult> & { error?: string }>(res);
      if (currentScanId !== scanIdRef.current) return;

      if (!data) {
        throw new Error('The server returned an unexpected response.');
      }
      if (!res.ok) {
        throw new Error(data.error || 'Failed to complete network scan.');
      }

      const result = data as NetworkScanResult;
      setScanData(result);
      setTelemetry(result.initialTelemetry);
      setProbeLatencies(result.probeLatencies);
      setSelectedNodeId('node-origin');
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      if (currentScanId !== scanIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to scan network target.');
    } finally {
      if (currentScanId === scanIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const detectAndScanMyIp = useCallback(async (focusOnFailure = true) => {
    scanAbortRef.current?.abort();
    const pendingScanId = ++scanIdRef.current;

    setLoading(true);
    setError(null);
    setBookmarkMessage(null);
    const detectedIp = await detectBrowserPublicIp();
    if (pendingScanId !== scanIdRef.current) return;

    if (!detectedIp) {
      setLoading(false);
      setError(AUTO_DETECT_FAILED_MSG);
      if (focusOnFailure && !showIntroRef.current) {
        focusTargetInput();
      }
      return;
    }
    await runScan(detectedIp);
  }, [runScan, focusTargetInput]);

  useEffect(() => {
    if (hasInitializedScanRef.current) return;
    hasInitializedScanRef.current = true;

    const initialTarget = readLocalSettings().defaultTarget || '';
    if (initialTarget) {
      setTargetInput(initialTarget);
      runScan(initialTarget);
    } else {
      detectAndScanMyIp(false);
    }
  }, [runScan, detectAndScanMyIp]);

  // Live telemetry stream polling every 3s (pauses when tab is hidden)
  useEffect(() => {
    if (!streamActive || !scanData) return;

    let timer: number | null = null;

    const pollPulse = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/pulse');
        if (res.status === 429) {
          setError('Too many requests. Wait a minute and try again.');
          return;
        }
        const payload = await safeJson<{
          point?: TelemetryPoint;
          probeLatencies?: ProbeLatency[];
          error?: string;
        }>(res);
        if (!payload) {
          setError('The server returned an unexpected response.');
          return;
        }
        if (!res.ok || !payload.point || !Array.isArray(payload.probeLatencies)) {
          setError(payload.error || 'The server returned an unexpected response.');
          return;
        }
        setTelemetry((prev) => [...prev.slice(-23), payload.point!]);
        setProbeLatencies(payload.probeLatencies);
      } catch {
        // Ignore transient network errors
      }
    };

    const startPolling = () => {
      if (timer !== null || document.hidden) return;
      timer = window.setInterval(pollPulse, 3000);
    };

    const stopPolling = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        pollPulse();
        startPolling();
      }
    };

    if (!document.hidden) {
      startPolling();
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [streamActive, scanData]);

  const handleUpdateSettings = async (next: UserSettings, persistNow = true) => {
    setSettings(next);
    setStreamActive(next.autoStream);
    setSettingsFeedback(null);
    if (!persistNow) return;

    if (user) {
      setSavingSettings(true);
      try {
        await saveUserSettings(user, next);
        setSettingsFeedback('Synced to account');
      } catch (err) {
        setSettingsFeedback(err instanceof Error ? err.message : 'Sync failed');
      } finally {
        setSavingSettings(false);
      }
    } else {
      setSettingsFeedback('Saved locally');
    }
  };

  const handleSignIn = async (options?: { selectAccount?: boolean; loginHint?: string }) => {
    await signInWithGoogleAccount(options);
    setKnownAccounts(getKnownAccounts());
  };

  const handleSignOut = async () => {
    await signOutAccount();
    setBookmarkMessage(null);
  };

  const handleBookmarkScan = async () => {
    if (!scanData) return;
    if (!user) {
      setBookmarkMessage('Sign in to save scans');
      return;
    }
    try {
      await saveScanSnapshot(user.uid, {
        targetQuery: scanData.targetQuery,
        resolvedIp: scanData.localSystem.ip,
        city: scanData.localSystem.city || 'Unknown',
        country: scanData.localSystem.country || 'Unknown',
        asn: scanData.localSystem.asn,
        isp: scanData.localSystem.isp || 'Unknown',
        upstreamCount: scanData.upstreamCount,
        botnetFeedCount: scanData.knownMaliciousHosts.length,
        notes: settings.preferredLocation,
      });
      const updated = await listSavedScans(user.uid);
      setSavedScans(updated);
      setBookmarkMessage('Saved to account');
    } catch (err) {
      setBookmarkMessage(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const handleDeleteSavedScan = async (scanId: string) => {
    if (!user) return;
    await deleteSavedScan(user.uid, scanId);
    setSavedScans((prev) => prev.filter((s) => s.id !== scanId));
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!targetInput.trim()) {
      detectAndScanMyIp();
      return;
    }
    runScan(targetInput);
  };

  const selectedNode = scanData?.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const criticalCount =
    scanData?.knownMaliciousHosts.filter((t) => t.severity === 'critical').length ?? 0;
  const elevatedCount =
    scanData?.knownMaliciousHosts.filter((t) => t.severity === 'elevated').length ?? 0;

  const measuredProbes = probeLatencies.filter(
    (p): p is ProbeLatency & { rttMs: number } => p.rttMs !== null,
  );
  const avgProbeRttNum =
    measuredProbes.length > 0
      ? measuredProbes.reduce((acc, p) => acc + p.rttMs, 0) / measuredProbes.length
      : null;
  const avgProbeRtt = avgProbeRttNum !== null ? avgProbeRttNum.toFixed(1) : '—';
  const rttExceedsThreshold =
    avgProbeRttNum !== null && avgProbeRttNum > settings.rttAlertThresholdMs;

  const rpkiStatus = scanData?.rpkiStatus || 'not checked';

  const navigateToPage = useCallback(
    (page: ActivePage) => {
      if (page !== 'dashboard') {
        writeSessionSkipIntro();
        setIntroSkipped(true);
        setIntroComplete(true);
        window.scrollTo({ top: 0, behavior: 'auto' });
        setActivePage(page);
        return;
      }
      setActivePage('dashboard');
      if (introComplete || introSkipped) {
        window.requestAnimationFrame(() => {
          document
            .getElementById('dashboard-root')
            ?.scrollIntoView({ behavior: 'auto', block: 'start' });
        });
      }
    },
    [introComplete, introSkipped],
  );

  // Skip: drop the intro entirely and land on the dashboard.
  const handleSkipIntro = useCallback(() => {
    writeSessionSkipIntro();
    setIntroSkipped(true);
    setIntroComplete(true);
    setActivePage('dashboard');
    window.requestAnimationFrame(() => {
      document.getElementById('dashboard-root')?.scrollIntoView({ behavior: 'auto', block: 'start' });
    });
  }, []);

  // Natural completion: keep the intro mounted so the page height (and the
  // user's scroll position) does not jump, but remember the choice.
  const handleIntroComplete = useCallback(() => {
    writeSessionSkipIntro();
    setIntroComplete(true);
  }, []);

  const handleScrollToDashboard = useCallback((focusScanner = false) => {
    writeSessionSkipIntro();
    setIntroComplete(true);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const dashboardEl = document.getElementById('dashboard-root');
    if (dashboardEl) {
      dashboardEl.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    }
    if (focusScanner) {
      window.setTimeout(() => {
        targetInputRef.current?.focus({ preventScroll: true });
      }, reduced ? 40 : 420);
    }
  }, []);

  return (
    <div className="relative min-h-screen bg-slate-50 dark:bg-[#060911] text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      {showIntro && (
        <ScrollIntro
          scanData={scanData}
          onSkip={handleSkipIntro}
          onComplete={handleIntroComplete}
          onOpenDashboard={handleScrollToDashboard}
          onOpenKnowledge={() => navigateToPage('knowledge')}
          onOpenSecurityGuide={() => navigateToPage('security-guide')}
          onOpenSettings={() => navigateToPage('settings')}
        />
      )}

      {loading && scanData && (
        <div
          className="fixed top-0 left-0 right-0 z-50 h-0.5 bg-slate-200 dark:bg-slate-800 overflow-hidden"
          aria-hidden="true"
        >
          <div className="h-full w-1/2 bg-cyan-500 animate-pulse" />
        </div>
      )}
      <div
        className={introChromeHidden ? 'invisible' : undefined}
        aria-hidden={introChromeHidden || undefined}
      >
      {/* Strict 3-Zone Top Bar Contract */}
      <header
        id="dashboard-root"
        className="border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#070b14]"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              navigateToPage('dashboard');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            Signal Truth
          </a>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'dashboard', label: 'Dashboard' },
                { id: 'knowledge', label: 'Network Guide' },
                { id: 'security-guide', label: 'Security Guide' },
                { id: 'ai-help', label: 'AI Help' },
                { id: 'settings', label: 'Settings' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={activePage === item.id ? 'page' : undefined}
                onClick={() => navigateToPage(item.id)}
                className={`transition-colors whitespace-nowrap shrink-0 ${
                  activePage === item.id
                    ? 'text-cyan-600 dark:text-cyan-300 underline underline-offset-8 decoration-2'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <button
            type="button"
            onClick={() => {
              navigateToPage('dashboard');
              setTargetInput('');
              detectAndScanMyIp();
            }}
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-cyan-600 dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold hover:bg-cyan-500 dark:hover:bg-cyan-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? 'Scanning...' : 'Scan Network'}
          </button>
        </div>

        {/* Mobile Nav Strip */}
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          {(
            [
              { id: 'dashboard', label: 'Dashboard' },
              { id: 'knowledge', label: 'Network Guide' },
              { id: 'security-guide', label: 'Security Guide' },
              { id: 'ai-help', label: 'AI Help' },
              { id: 'settings', label: 'Settings' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={activePage === item.id ? 'page' : undefined}
              onClick={() => navigateToPage(item.id)}
              className={`whitespace-nowrap shrink-0 ${
                activePage === item.id
                  ? 'text-cyan-600 dark:text-cyan-300 font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Workspace Utility Bar (Theme, Add Account, Logout) */}
      <div className="border-b border-slate-200 dark:border-slate-800/80 bg-slate-100/70 dark:bg-[#080d18]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
            <span className="font-medium text-slate-800 dark:text-slate-200">
              Location: {settings.preferredLocation}
            </span>
            <span aria-hidden="true">·</span>
            <span>Region: {settings.preferredRegion}</span>
            {user && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-slate-700 dark:text-slate-300">
                  Signed in as {user.displayName || user.email}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                handleUpdateSettings(
                  { ...settings, theme: settings.theme === 'dark' ? 'light' : 'dark' },
                  true,
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0b101b] text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0"
            >
              {settings.theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-slate-700" />
              )}
              <span>{settings.theme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSignIn({ selectAccount: true })}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0b101b] text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0"
            >
              {user ? (
                <UserPlus className="h-3.5 w-3.5 text-cyan-500" />
              ) : (
                <LogIn className="h-3.5 w-3.5 text-cyan-500" />
              )}
              <span>{user ? 'Add Account' : 'Sign In'}</span>
            </button>

            {user && (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Log Out</span>
              </button>
            )}
          </div>
        </div>
      </div>
      </div>

      <main
        id="overview"
        className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6"
      >
        {activePage === 'ai-help' && (
          <GeminiHelpPage
            scanData={scanData}
            onOpenKnowledge={() => setActivePage('knowledge')}
          />
        )}

        {activePage === 'settings' && (
          <SettingsAndAccountPage
            user={user}
            authReady={authReady}
            knownAccounts={knownAccounts}
            settings={settings}
            savedScans={savedScans}
            savingSettings={savingSettings}
            settingsFeedback={settingsFeedback}
            onUpdateSettings={handleUpdateSettings}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onRemoveKnownAccount={(uid) => setKnownAccounts(removeKnownAccount(uid))}
            onScanTarget={(target) => {
              setTargetInput(target);
              setActivePage('dashboard');
              runScan(target);
            }}
            onDeleteSavedScan={handleDeleteSavedScan}
          />
        )}

        {(activePage === 'knowledge' || activePage === 'security-guide') && (
          <KnowledgePages
            mode={activePage}
            scanData={scanData}
            onSwitchMode={(m) => setActivePage(m)}
            onOpenAiHelp={() => setActivePage('ai-help')}
            onScanTarget={(target) => {
              setTargetInput(target);
              setActivePage('dashboard');
              runScan(target);
            }}
          />
        )}

        {activePage === 'dashboard' && (
          <div aria-busy={loading} className="space-y-6">
            {/* Workspace Scanner Bar & Provenance Headline */}
            <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800/80">
              <div className="max-w-2xl">
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                  Network Provenance &amp; Global Transit Radar
                </h1>
                {scanData ? (
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                    Origin{' '}
                    <span className="font-mono text-slate-900 dark:text-slate-200">
                      {scanData.localSystem.ip}
                    </span>
                    {' · '}
                    {scanData.geoLookupFailed
                      ? 'Location unavailable (GeoIP lookup failed)'
                      : `${scanData.localSystem.city || 'Unknown'}, ${scanData.localSystem.country || 'Unknown'}`}
                    {' · '}
                    Supplied by{' '}
                    <span className="text-slate-900 dark:text-slate-200">
                      {scanData.localSystem.isp || 'Unknown ISP'}
                    </span>{' '}
                    (
                    <span className="font-mono text-cyan-700 dark:text-cyan-300">
                      {scanData.localSystem.asn}
                    </span>
                    )
                  </p>
                ) : (
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                    Resolving egress coordinates, upstream Tier-1 providers, and threat telemetry.
                  </p>
                )}
              </div>

              <form
                onSubmit={handleSearchSubmit}
                className="flex flex-wrap items-center gap-2"
              >
                <div className="relative flex-1 sm:w-64">
                  <LocateFixed className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <input
                    ref={targetInputRef}
                    type="text"
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    placeholder="Scan IP or domain (e.g. cloudflare.com)"
                    aria-label="Scan target IP address or domain"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0b101b] pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-cyan-500/70 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-cyan-500/60 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  Trace Target
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetInput('');
                    detectAndScanMyIp();
                  }}
                  disabled={loading}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b101b] text-xs font-medium text-cyan-700 dark:text-cyan-300 hover:border-cyan-500/60 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  Use my IP
                </button>
                <button
                  type="button"
                  onClick={handleBookmarkScan}
                  disabled={!scanData}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0b101b] text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0"
                >
                  <BookmarkPlus className="h-3.5 w-3.5 text-cyan-500" />
                  <span>
                    {bookmarkMessage === 'Saved to account' ? bookmarkMessage : 'Bookmark Scan'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setStreamActive((s) => !s)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0b101b] text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  {streamActive ? (
                    <Pause className="h-3.5 w-3.5 text-cyan-500" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-slate-400" />
                  )}
                  <span>{streamActive ? 'Live Telemetry' : 'Stream Paused'}</span>
                </button>
              </form>
            </section>

            {!user && bookmarkMessage === 'Sign in to save scans' && (
              <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b101b] px-4 py-2.5 text-sm text-slate-700 dark:text-slate-300 flex items-center justify-between gap-3">
                <span>Sign in to save scans</span>
                <button
                  type="button"
                  onClick={() => handleSignIn({ selectAccount: true })}
                  className="font-medium text-cyan-600 dark:text-cyan-400 underline hover:text-cyan-500 whitespace-nowrap shrink-0"
                >
                  Sign in
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200 space-y-2"
              >
                <div className="flex items-center justify-between gap-4">
                  <span>✖ {error}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      detectAndScanMyIp();
                    }}
                    className="underline font-medium whitespace-nowrap shrink-0"
                  >
                    Retry Use my IP
                  </button>
                </div>
                {!scanData && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-slate-700 dark:text-slate-300">Try a public target:</span>
                    {[
                      { label: '1.1.1.1 (Cloudflare)', value: '1.1.1.1' },
                      { label: '8.8.8.8 (Google)', value: '8.8.8.8' },
                      { label: 'bbc.co.uk', value: 'bbc.co.uk' },
                      { label: 'github.com', value: 'github.com' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setTargetInput(preset.value);
                          runScan(preset.value);
                        }}
                        className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b101b] text-slate-800 dark:text-slate-200 hover:border-cyan-500 transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Loading Skeleton State */}
            {loading && !scanData && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-4"
                    />
                  ))}
                </div>
                <div className="h-[480px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-500" />
                  <span>Scanning network location &amp; upstream global backbone...</span>
                </div>
              </div>
            )}

            {scanData && (
              <>
                {/* 4-Column Summary KPI Strip */}
                <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-4">
                    <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
                      Detected Network Location ·{' '}
                      {scanData.localSystem.locationAccuracy || 'unavailable'}
                    </div>
                    <div className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {scanData.geoLookupFailed
                        ? 'Lookup Failed'
                        : `${scanData.localSystem.city || 'Unknown'}, ${scanData.localSystem.countryCode || 'XX'}`}
                    </div>
                    <div
                      className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate"
                      title={scanData.localSystem.locationNote}
                    >
                      {scanData.localSystem.lat !== null && scanData.localSystem.lon !== null
                        ? `${scanData.localSystem.lat.toFixed(3)}°, ${scanData.localSystem.lon.toFixed(3)}° · ${scanData.localSystem.timezone || 'UTC'}`
                        : 'Coordinates unavailable · mobile/VPN may differ'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-4">
                    <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
                      Upstream Providers · {scanData.dataSources.ripe ? 'lookup' : 'sample'}
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                      <span className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
                        {scanData.upstreamCount}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        upstreams · {scanData.downstreamCount} downstreams
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-cyan-700 dark:text-cyan-300 truncate">
                      {scanData.localSystem.asn} · {scanData.localSystem.org || 'Unknown network'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-4">
                    <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
                      Probe Latency · measured from {scanData.measuredFrom}
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                      <span
                        className={`text-2xl font-semibold ${
                          rttExceedsThreshold
                            ? 'text-amber-600 dark:text-amber-300'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {avgProbeRtt}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {avgProbeRttNum !== null ? `ms (limit ${settings.rttAlertThresholdMs}ms)` : 'probes unavailable'}
                      </span>
                    </div>
                    <div
                      className={`mt-1 text-xs ${
                        rpkiStatus === 'valid'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : scanData.rpkiStatus?.startsWith('invalid')
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {rpkiStatus === 'valid'
                        ? '●'
                        : scanData.rpkiStatus?.startsWith('invalid')
                          ? '✖'
                          : '○'}{' '}
                      RPKI Origin: {rpkiStatus}
                      {scanData.rpkiPrefix ? ` (${scanData.rpkiPrefix})` : ''}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-4">
                    <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
                      Global Botnet Feed · {scanData.threatFeedAvailable ? 'lookup' : 'unavailable'}
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
                        {scanData.knownMaliciousHosts.length}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {scanData.threatFeedAvailable
                          ? 'botnet servers worldwide'
                          : 'feed unavailable'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                      <span>{criticalCount} online (worldwide)</span>
                      <span>{elevatedCount} reported (worldwide)</span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Not specific to your network
                    </div>
                  </div>
                </section>

                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Location is approximate and latency is measured from our server, not your device.
                </p>

                {/* Primary Dual-Viewport Stage: 3D Live Earth Radar + 2D Global Projection Map */}
                <section
                  id="global-map"
                  className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
                >
                  <div className="lg:col-span-7 min-h-[500px] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-[#050811]">
                    <EarthRadar3D
                      localSystem={scanData.localSystem}
                      nodes={scanData.nodes}
                      traces={scanData.traces}
                      knownMaliciousHosts={scanData.knownMaliciousHosts}
                      selectedNodeId={selectedNodeId}
                      onSelectNode={setSelectedNodeId}
                    />
                  </div>

                  <div className="lg:col-span-5 min-h-[500px]">
                    <TacticalWorldMap
                      localSystem={scanData.localSystem}
                      nodes={scanData.nodes}
                      traces={scanData.traces}
                      knownMaliciousHosts={scanData.knownMaliciousHosts}
                      selectedNodeId={selectedNodeId}
                      onSelectNode={setSelectedNodeId}
                    />
                  </div>
                </section>

                {/* Selected Node Provenance Detail Strip */}
                {selectedNode && (
                  <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-6">
                      <div>
                        <div className="text-sm text-slate-500 dark:text-slate-400">
                          Selected Network Node · {selectedNode.source}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {selectedNode.label}
                        </div>
                      </div>
                      <div className="font-mono tabular-nums">
                        <div className="text-sm font-sans text-slate-500 dark:text-slate-400">
                          IP / Autonomous System
                        </div>
                        <div className="mt-0.5 text-xs text-slate-800 dark:text-slate-200">
                          {selectedNode.ip ?? 'No public IP'} · {selectedNode.asn}
                        </div>
                      </div>
                      <div className="font-mono tabular-nums">
                        <div className="text-sm font-sans text-slate-500 dark:text-slate-400">
                          Coordinates &amp; Region
                        </div>
                        <div className="mt-0.5 text-xs text-slate-800 dark:text-slate-200">
                          {selectedNode.city}, {selectedNode.country}{' '}
                          {selectedNode.lat != null && selectedNode.lon != null
                            ? `(${selectedNode.lat.toFixed(2)}°, ${selectedNode.lon.toFixed(2)}°)`
                            : '· Coordinates unavailable'}
                        </div>
                      </div>
                      <div className="font-mono tabular-nums">
                        <div className="text-sm font-sans text-slate-500 dark:text-slate-400">
                          Latency &amp; Risk
                        </div>
                        <div className="mt-0.5 text-xs text-slate-800 dark:text-slate-200">
                          {selectedNode.rttMs !== null ? `${selectedNode.rttMs} ms` : 'Unmeasured'} ·{' '}
                          {selectedNode.riskScore !== null ? `Risk ${selectedNode.riskScore}/100` : 'Risk N/A'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {selectedNode.role !== 'local-system' && selectedNode.ip && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedNode.ip) return;
                            setTargetInput(selectedNode.ip);
                            runScan(selectedNode.ip);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-xs font-medium text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/25 transition-colors whitespace-nowrap shrink-0"
                        >
                          Scan From This IP
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setActivePage('ai-help')}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0"
                      >
                        Explain with AI
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedNodeId(null)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
                      >
                        Clear
                      </button>
                    </div>
                  </section>
                )}

                {/* Quick Target Presets */}
                <section className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                      Quick Global Scans:
                    </span>
                    {[
                      { label: 'My Network', value: '' },
                      { label: '1.1.1.1 (Cloudflare)', value: '1.1.1.1' },
                      { label: '8.8.8.8 (Google)', value: '8.8.8.8' },
                      { label: 'bbc.co.uk (UK Transit)', value: 'bbc.co.uk' },
                      { label: 'github.com (US East)', value: 'github.com' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setTargetInput(preset.value);
                          if (!preset.value) {
                            detectAndScanMyIp();
                          } else {
                            runScan(preset.value);
                          }
                        }}
                        className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0b101b] text-slate-700 dark:text-slate-300 hover:border-cyan-500/50 hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <Radar className="h-3.5 w-3.5 text-cyan-500" />
                      {scanData.dataMode === 'live' ? 'Live (All Sources)' : 'Partial Telemetry'} ·
                      GeoIP:{scanData.dataSources.geoip ? 'ok' : 'sample'} ·
                      RIPE:{scanData.dataSources.ripe ? 'ok' : 'sample'} ·
                      Feed:{scanData.dataSources.threatFeed ? 'ok' : 'off'} ·
                      Probes:{scanData.dataSources.probes ? 'ok' : 'off'}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <Globe2 className="h-3.5 w-3.5 text-slate-400" />
                      {scanData.nodes.length} Active Nodes
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
                      DNSBL:{' '}
                      {scanData.dnsblListed === true
                        ? 'Listed'
                        : scanData.dnsblListed === false
                          ? 'Clean'
                          : 'Unavailable'}
                    </span>
                  </div>
                </section>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {scanData.localSystem.locationNote}
                </p>

                {/* Real-Time Latency & Verified Risk Graphs */}
                <section>
                  <TelemetryGraphs
                    telemetry={telemetry}
                    threatCategories={scanData.threatCategories}
                    probeLatencies={probeLatencies}
                  />
                </section>

                {/* Inferred Connection Traces & Known Malicious Hosts Tables */}
                <section>
                  <TracesAndThreatsPanel
                    nodes={scanData.nodes}
                    traces={scanData.traces}
                    knownMaliciousHosts={scanData.knownMaliciousHosts}
                    knownMaliciousHostsDescription={scanData.knownMaliciousHostsDescription}
                    threatFeedAvailable={scanData.threatFeedAvailable}
                    selectedNodeId={selectedNodeId}
                    onSelectNode={setSelectedNodeId}
                    onScanTarget={(ip) => {
                      setTargetInput(ip);
                      runScan(ip);
                    }}
                  />
                </section>
              </>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800/80 py-4 px-6 text-xs text-slate-500">
        <div className="max-w-[1440px] mx-auto space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Signal Truth · Network Provenance, AI Diagnostics &amp; Threat Telemetry</span>
            <span>
              Data sources: GeoIP · RIPEstat BGP Neighbours · Abuse.ch Feodo Tracker · TCP RTT Probes
            </span>
          </div>
          <p className="text-slate-500 dark:text-slate-400">
            Earth textures: NASA Visible Earth / Blue Marble day map, Black Marble night lights and
            cloud layer, as redistributed by the{' '}
            <a
              href="https://github.com/vasturiano/three-globe"
              target="_blank"
              rel="noreferrer noopener"
              className="underline hover:text-cyan-600 dark:hover:text-cyan-400"
            >
              three-globe
            </a>{' '}
            example assets (MIT) — rendered here with Three.js. Illustrative hub coordinates compiled
            from public PeeringDB IXP records and TeleGeography submarine cable landings. Ocean mask
            and relief map from the same NASA/Blue Marble set.
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            Privacy notice: Auto-detection requests your public IP from ipify and sends it to our server for lookup. Saving a scan stores the scanned IP in your account, and scan details can be sent to the AI assistant when you ask a question. You can delete saved scans anytime in{' '}
            <button
              type="button"
              onClick={() => navigateToPage('settings')}
              className="underline text-cyan-600 dark:text-cyan-400 hover:text-cyan-500"
            >
              Settings
            </button>
            .
          </p>
        </div>
      </footer>
    </div>
  );
}
