import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Database,
  Loader2,
  LogIn,
  LogOut,
  Moon,
  ScanLine,
  Settings2,
  ShieldCheck,
  Sun,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  KnownAccount,
  SavedScanRecord,
  UserSettings,
} from '../lib/firebase';
import { DEFAULT_USER_SETTINGS } from '../lib/firebase';

interface SettingsAndAccountPageProps {
  user: User | null;
  authReady: boolean;
  knownAccounts: KnownAccount[];
  settings: UserSettings;
  savedScans: SavedScanRecord[];
  savingSettings: boolean;
  settingsFeedback: string | null;
  onUpdateSettings: (next: UserSettings, persistNow?: boolean) => void | Promise<void>;
  onSignIn: (options?: { selectAccount?: boolean; loginHint?: string }) => void | Promise<void>;
  onSignOut: () => void | Promise<void>;
  onRemoveKnownAccount: (uid: string) => void;
  onScanTarget: (target: string) => void;
  onDeleteSavedScan: (scanId: string) => void | Promise<void>;
}

function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function SettingsAndAccountPage({
  user,
  authReady,
  knownAccounts,
  settings,
  savedScans,
  savingSettings,
  settingsFeedback,
  onUpdateSettings,
  onSignIn,
  onSignOut,
  onRemoveKnownAccount,
  onScanTarget,
  onDeleteSavedScan,
}: SettingsAndAccountPageProps) {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(settings),
    [draft, settings],
  );

  const updateDraft = <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setJustSaved(false);
  };

  const save = async () => {
    await onUpdateSettings(draft, true);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2200);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-600 dark:text-cyan-400">
            <Settings2 className="h-3.5 w-3.5" />
            Workspace configuration
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            Settings &amp; Account
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Preferences, signed-in accounts and saved scan snapshots. Without an account everything
            stays in this browser.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {savingSettings && (
            <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Syncing…
            </span>
          )}
          {settingsFeedback && !savingSettings && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 font-medium text-emerald-700 dark:text-emerald-300">
              <Check className="h-3 w-3" />
              {settingsFeedback}
            </span>
          )}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Preferences */}
        <section className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Appearance</h2>
            <div className="mt-3 inline-flex rounded-lg border border-slate-300 dark:border-slate-800 p-0.5">
              {(
                [
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'light', label: 'Light', icon: Sun },
                ] as const
              ).map((option) => {
                const Icon = option.icon;
                const active = settings.theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      updateDraft('theme', option.id);
                      onUpdateSettings({ ...settings, theme: option.id }, true);
                    }}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {option.label}
                  </button>
                );
              })}
            </div>

            <label className="mt-4 flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5">
              <span>
                <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  Auto-start live telemetry
                </span>
                <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                  Poll the edge every 3 seconds while the tab is visible.
                </span>
              </span>
              <input
                type="checkbox"
                checked={draft.autoStream}
                onChange={(event) => updateDraft('autoStream', event.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 accent-cyan-500"
              />
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Location &amp; alerting defaults
            </h2>

            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Preferred location label
                </span>
                <input
                  type="text"
                  value={draft.preferredLocation}
                  onChange={(event) => updateDraft('preferredLocation', event.target.value)}
                  placeholder="Bengaluru, India"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#080d18] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500/70 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Region label
                </span>
                <input
                  type="text"
                  value={draft.preferredRegion}
                  onChange={(event) => updateDraft('preferredRegion', event.target.value)}
                  placeholder="South Asia · APNIC"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#080d18] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500/70 focus:outline-none"
                />
              </label>
            </div>

            <label className="mt-4 block">
              <span className="flex items-baseline justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                RTT alert threshold
                <span className="font-mono text-slate-800 dark:text-slate-200">
                  {draft.rttAlertThresholdMs} ms
                </span>
              </span>
              <input
                type="range"
                min={40}
                max={400}
                step={10}
                value={draft.rttAlertThresholdMs}
                onChange={(event) =>
                  updateDraft('rttAlertThresholdMs', Number(event.target.value))
                }
                className="mt-2 w-full accent-cyan-500"
              />
              <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                The probe average turns amber above this value on the dashboard.
              </span>
            </label>

            <label className="mt-4 block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Default scan target (optional)
              </span>
              <input
                type="text"
                value={draft.defaultTarget}
                onChange={(event) => updateDraft('defaultTarget', event.target.value)}
                placeholder="Leave blank to auto-detect your public IP"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#080d18] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-cyan-500/70 focus:outline-none"
              />
              <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                Used on the next page load before auto-detection runs.
              </span>
            </label>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={save}
                disabled={!dirty || savingSettings}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 dark:bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-cyan-500 dark:hover:bg-cyan-400 disabled:opacity-50 transition-colors"
              >
                <Check className="h-3.5 w-3.5" />
                {justSaved && !dirty ? 'Saved' : 'Save changes'}
              </button>
              <button
                type="button"
                onClick={() => setDraft(settings)}
                disabled={!dirty}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500 disabled:opacity-50 transition-colors"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => setDraft(DEFAULT_USER_SETTINGS)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:border-rose-500/60 hover:text-rose-600 dark:hover:text-rose-300 transition-colors"
              >
                Reset to defaults
              </button>
            </div>
          </div>

          {/* Saved scans */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Database className="h-4 w-4 text-cyan-500" />
                Saved scans
              </h2>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {savedScans.length} snapshot{savedScans.length === 1 ? '' : 's'}
              </span>
            </div>

            {!user ? (
              <div className="px-5 py-8 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Sign in to bookmark scans and keep them across sessions.
                </p>
                <button
                  type="button"
                  onClick={() => onSignIn({ selectAccount: true })}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors"
                >
                  <LogIn className="h-3.5 w-3.5 text-cyan-500" />
                  Sign in
                </button>
              </div>
            ) : savedScans.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No saved scans yet. Use <span className="font-medium">Bookmark Scan</span> on the
                dashboard.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {savedScans.map((scan) => (
                  <li
                    key={scan.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-sm text-slate-900 dark:text-slate-100">
                        {scan.resolvedIp}
                        <span className="ml-2 font-sans text-xs text-slate-500 dark:text-slate-400">
                          {scan.city}, {scan.country}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {scan.asn} · {scan.isp} · {scan.upstreamCount} upstreams ·{' '}
                        {formatDate(scan.createdAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onScanTarget(scan.resolvedIp)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors"
                      >
                        <ScanLine className="h-3 w-3 text-cyan-500" />
                        Scan again
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedScan(scan.id)}
                        aria-label={`Delete saved scan for ${scan.resolvedIp}`}
                        className="rounded-md border border-rose-500/40 px-2 py-1 text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Accounts */}
        <aside className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-5">
            <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Users className="h-4 w-4 text-cyan-500" />
              Account
            </h2>

            {!authReady ? (
              <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Restoring session…
              </div>
            ) : user ? (
              <div className="mt-3">
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080d18] px-3 py-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-cyan-500/15 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                    {initials(user.displayName || user.email || 'ST')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {user.displayName || 'Signed in'}
                    </div>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {user.email}
                    </div>
                  </div>
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onSignIn({ selectAccount: true })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors"
                  >
                    <UserPlus className="h-3.5 w-3.5 text-cyan-500" />
                    Add account
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3">
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Signing in stores preferences and bookmarked scans per account. This build keeps
                  accounts on this device — no Firebase project is required.
                </p>
                <button
                  type="button"
                  onClick={() => onSignIn({ selectAccount: true })}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 dark:bg-cyan-500 px-3 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-cyan-500 dark:hover:bg-cyan-400 transition-colors"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in
                </button>
              </div>
            )}

            {knownAccounts.length > 0 && (
              <div className="mt-4">
                <div className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                  Known accounts on this device
                </div>
                <ul className="mt-2 space-y-1.5">
                  {knownAccounts.map((account) => (
                    <li
                      key={account.uid}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-200 dark:border-slate-800 px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                          {account.displayName}
                          {user?.uid === account.uid && (
                            <span className="ml-1.5 rounded bg-emerald-500/15 px-1 py-0.5 text-[9px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                              active
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                          {account.email}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSignIn({ loginHint: account.uid })}
                          className="rounded px-1.5 py-0.5 text-[10px] font-medium text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/10"
                        >
                          Use
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveKnownAccount(account.uid)}
                          aria-label={`Remove ${account.email}`}
                          className="rounded px-1 py-0.5 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Data &amp; privacy
            </h2>
            <ul className="mt-2 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              <li className="flex gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                Auto-detection requests your public IP from ipify, then sends it to the scan API for
                GeoIP and ASN lookup.
              </li>
              <li className="flex gap-2">
                <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-500" />
                Preferences, accounts and saved scans live in this browser’s localStorage on this
                device.
              </li>
              <li className="flex gap-2">
                <Trash2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                Delete a snapshot any time above; removing all known accounts clears their stored
                profile.
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
