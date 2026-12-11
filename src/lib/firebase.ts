/**
 * Local-first account, settings and saved-scan store.
 *
 * This module mirrors the surface area of a Firebase Auth + Firestore layer,
 * but persists everything in localStorage so the app runs with zero backend
 * configuration. Replace the bodies below with real Firebase calls when you
 * have a project set up — the component contracts stay identical.
 */
import type { User } from 'firebase/auth';

export interface UserSettings {
  theme: 'dark' | 'light';
  autoStream: boolean;
  preferredLocation: string;
  preferredRegion: string;
  rttAlertThresholdMs: number;
  defaultTarget: string;
}

export interface KnownAccount {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  providerId: string;
  lastUsedAt: string;
}

export interface SavedScanRecord {
  id: string;
  uid: string;
  createdAt: string;
  targetQuery: string;
  resolvedIp: string;
  city: string;
  country: string;
  asn: string;
  isp: string;
  upstreamCount: number;
  botnetFeedCount: number;
  notes: string;
}

export type SavedScanInput = Omit<SavedScanRecord, 'id' | 'uid' | 'createdAt'>;

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: 'dark',
  autoStream: true,
  preferredLocation: 'Bengaluru, India',
  preferredRegion: 'South Asia · APNIC',
  rttAlertThresholdMs: 120,
  defaultTarget: '',
};

const AUTH_KEY = 'signaltruth_auth_uid';
const ACCOUNTS_KEY = 'signaltruth_known_accounts';
const PROFILE_PREFIX = 'signaltruth_profile_';
const AUTH_EVENT = 'signaltruth:auth-changed';

const DEMO_IDENTITIES = [
  { displayName: 'Aarav Mehta', email: 'aarav.mehta@example.com' },
  { displayName: 'Priya Nair', email: 'priya.nair@example.com' },
  { displayName: 'Rohit Sharma', email: 'rohit.sharma@example.com' },
  { displayName: 'Ananya Rao', email: 'ananya.rao@example.com' },
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / private-mode storage errors
  }
}

function toUser(account: KnownAccount): User {
  return {
    uid: account.uid,
    displayName: account.displayName,
    email: account.email,
    photoURL: account.photoURL,
    providerId: account.providerId,
  };
}

function profileKey(uid: string): string {
  return `${PROFILE_PREFIX}${uid}`;
}

function emitAuthChanged(): void {
  try {
    window.dispatchEvent(new Event(AUTH_EVENT));
  } catch {
    // Ignore environments without window
  }
}

function currentAccount(): KnownAccount | null {
  const uid = (() => {
    try {
      return localStorage.getItem(AUTH_KEY);
    } catch {
      return null;
    }
  })();
  if (!uid) return null;
  return getKnownAccounts().find((account) => account.uid === uid) ?? null;
}

export function getKnownAccounts(): KnownAccount[] {
  return readJson<KnownAccount[]>(ACCOUNTS_KEY, []).sort((a, b) =>
    b.lastUsedAt.localeCompare(a.lastUsedAt),
  );
}

export function removeKnownAccount(uid: string): KnownAccount[] {
  const remaining = getKnownAccounts().filter((account) => account.uid !== uid);
  writeJson(ACCOUNTS_KEY, remaining);
  try {
    localStorage.removeItem(profileKey(uid));
    if (localStorage.getItem(AUTH_KEY) === uid) {
      const next = remaining[0];
      if (next) localStorage.setItem(AUTH_KEY, next.uid);
      else localStorage.removeItem(AUTH_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  emitAuthChanged();
  return remaining;
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  const notify = () => {
    const account = currentAccount();
    callback(account ? toUser(account) : null);
  };
  notify();
  window.addEventListener(AUTH_EVENT, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(AUTH_EVENT, notify);
    window.removeEventListener('storage', notify);
  };
}

export async function signInWithGoogleAccount(options?: {
  selectAccount?: boolean;
  loginHint?: string;
}): Promise<User | null> {
  const accounts = getKnownAccounts();
  let chosen: KnownAccount | undefined;

  if (options?.loginHint) {
    chosen = accounts.find(
      (account) =>
        account.email.toLowerCase() === options.loginHint!.toLowerCase() ||
        account.uid === options.loginHint,
    );
  }

  if (!chosen && !options?.selectAccount && accounts.length > 0) {
    chosen = accounts[0];
  }

  if (!chosen) {
    const identity =
      DEMO_IDENTITIES.find(
        (candidate) => !accounts.some((account) => account.email === candidate.email),
      ) ?? DEMO_IDENTITIES[Math.floor(Math.random() * DEMO_IDENTITIES.length)];

    chosen = {
      uid: `demo-${identity.email.split('@')[0].replace(/\./g, '-')}`,
      displayName: identity.displayName,
      email: identity.email,
      photoURL: null,
      providerId: 'google.com',
      lastUsedAt: new Date().toISOString(),
    };
    accounts.push(chosen);
  }

  chosen.lastUsedAt = new Date().toISOString();
  const deduped = accounts.filter((account) => account.uid !== chosen!.uid);
  writeJson(ACCOUNTS_KEY, [chosen, ...deduped]);
  try {
    localStorage.setItem(AUTH_KEY, chosen.uid);
  } catch {
    // Ignore storage errors
  }
  emitAuthChanged();
  return toUser(chosen);
}

export async function signOutAccount(): Promise<void> {
  try {
    localStorage.removeItem(AUTH_KEY);
  } catch {
    // Ignore storage errors
  }
  emitAuthChanged();
}

export async function loadOrCreateUserProfile(
  user: User,
  fallbackSettings: UserSettings = DEFAULT_USER_SETTINGS,
): Promise<UserSettings> {
  const stored = readJson<{ settings?: Partial<UserSettings> } | null>(
    profileKey(user.uid),
    null,
  );
  if (!stored?.settings) {
    const seeded: UserSettings = { ...fallbackSettings, ...DEFAULT_USER_SETTINGS };
    writeJson(profileKey(user.uid), { settings: seeded, scans: [] });
    return seeded;
  }
  return { ...DEFAULT_USER_SETTINGS, ...stored.settings };
}

export async function saveUserSettings(user: User, settings: UserSettings): Promise<void> {
  const profile = readJson<{ scans?: SavedScanRecord[] }>(profileKey(user.uid), {});
  writeJson(profileKey(user.uid), { ...profile, settings });
}

export async function listSavedScans(uid: string): Promise<SavedScanRecord[]> {
  const profile = readJson<{ scans?: SavedScanRecord[] }>(profileKey(uid), {});
  return (profile.scans ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveScanSnapshot(uid: string, input: SavedScanInput): Promise<SavedScanRecord> {
  const profile = readJson<{ scans?: SavedScanRecord[]; settings?: UserSettings }>(
    profileKey(uid),
    {},
  );
  const record: SavedScanRecord = {
    ...input,
    id: `scan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    uid,
    createdAt: new Date().toISOString(),
  };
  writeJson(profileKey(uid), {
    ...profile,
    scans: [record, ...(profile.scans ?? [])].slice(0, 50),
  });
  return record;
}

export async function deleteSavedScan(uid: string, scanId: string): Promise<void> {
  const profile = readJson<{ scans?: SavedScanRecord[]; settings?: UserSettings }>(
    profileKey(uid),
    {},
  );
  writeJson(profileKey(uid), {
    ...profile,
    scans: (profile.scans ?? []).filter((scan) => scan.id !== scanId),
  });
}
