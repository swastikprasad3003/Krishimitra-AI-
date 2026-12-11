/**
 * Minimal stand-in for the `firebase/auth` module.
 *
 * The UI only needs the shape of a signed-in account, so this shim keeps the
 * project installable without pulling the Firebase SDK or needing a project
 * configuration. Swap this file + `src/lib/firebase.ts` for the real Firebase
 * implementation when you wire up production auth.
 */
export interface User {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  providerId?: string;
}

export type UserCredential = { user: User };
