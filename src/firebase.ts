import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  type Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
let firestoreDb: Firestore;
try {
  firestoreDb = initializeFirestore(
    app,
    {
      ignoreUndefinedProperties: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}
export const db = firestoreDb;
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

let gsiScriptPromise: Promise<void> | null = null;

function getCustomGoogleClientId(): string {
  return String((import.meta as any).env?.VITE_GOOGLE_CLIENT_ID || '').trim();
}

export function isSandboxOrFirebaseHost(hostname?: string): boolean {
  const host = String(
    hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  ).toLowerCase();
  if (!host) return false;
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.firebaseapp.com') ||
    host.endsWith('.web.app')
  );
}

export function getGoogleAuthDiagnostics(): {
  currentOrigin: string;
  currentHost: string;
  hasCustomClientId: boolean;
  isSandboxHost: boolean;
} {
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  return {
    currentOrigin,
    currentHost,
    hasCustomClientId: Boolean(getCustomGoogleClientId()),
    isSandboxHost: isSandboxOrFirebaseHost(currentHost),
  };
}

function loadGsiScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('المتصفح غير متاح.'));
  }
  if ((window as any).google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gsiScriptPromise) return gsiScriptPromise;

  gsiScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-manara-gsi="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('تعذر تحميل خدمة Google Identity.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.manaraGsi = '1';
    script.onload = () => resolve();
    script.onerror = () => {
      gsiScriptPromise = null;
      reject(new Error('تعذر تحميل خدمة Google Identity.'));
    };
    document.head.appendChild(script);
  });
  return gsiScriptPromise;
}

async function signInWithGoogleGisFallback(clientId: string): Promise<string> {
  if (!clientId) {
    throw new Error('GOOGLE_ACCESS_BLOCKED_DOMAIN');
  }
  await loadGsiScript();
  const oauth2 = (window as any).google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error('GOOGLE_UNAVAILABLE');
  }

  return await new Promise<string>((resolve, reject) => {
    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        prompt: 'select_account',
        callback: async (resp: any) => {
          if (resp?.error) {
            const raw = String(resp.error_description || resp.error).toLowerCase();
            if (
              raw.includes('access_denied') ||
              raw.includes('origin_mismatch') ||
              raw.includes('redirect_uri_mismatch') ||
              raw.includes('admin_policy') ||
              raw.includes('org_internal')
            ) {
              reject(new Error('GOOGLE_ACCESS_BLOCKED_POLICY'));
              return;
            }
            reject(new Error(String(resp.error_description || resp.error)));
            return;
          }
          if (resp?.access_token) {
            const accessToken = String(resp.access_token);
            try {
              const cred = GoogleAuthProvider.credential(null, accessToken);
              const credRes = await signInWithCredential(auth, cred);
              const fbIdToken = await credRes.user.getIdToken();
              if (fbIdToken) {
                resolve(fbIdToken);
                return;
              }
            } catch {
              // Fall back to direct GIS access token when domain blocks Firebase Auth token exchange
            }
            resolve(accessToken);
            return;
          }
          reject(new Error('GOOGLE_EMPTY_TOKEN'));
        },
        error_callback: (err: any) => {
          reject(new Error(String(err?.type || err?.message || 'GOOGLE_POPUP_ERROR')));
        },
      });
      tokenClient.requestAccessToken({ prompt: 'select_account' });
    } catch (e: any) {
      reject(e);
    }
  });
}

export async function signInWithGoogle(): Promise<string> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return await result.user.getIdToken();
  } catch (err: any) {
    const code = String(err?.code || err?.message || '').toLowerCase();
    const isDomainIssue =
      code.includes('unauthorized-domain') ||
      code.includes('operation-not-supported') ||
      code.includes('auth/internal-error');

    if (isDomainIssue) {
      const customClientId = getCustomGoogleClientId();
      if (customClientId) {
        return await signInWithGoogleGisFallback(customClientId);
      }
      if (isSandboxOrFirebaseHost()) {
        const sandboxClientId = String((firebaseConfig as any).oAuthClientId || '').trim();
        return await signInWithGoogleGisFallback(sandboxClientId);
      }
      throw new Error('GOOGLE_ACCESS_BLOCKED_DOMAIN');
    }

    if (
      code.includes('access_denied') ||
      code.includes('admin_policy') ||
      code.includes('org_internal') ||
      code.includes('disallowed_useragent')
    ) {
      throw new Error('GOOGLE_ACCESS_BLOCKED_POLICY');
    }

    throw err;
  }
}

export async function signInWithEmail(email: string, password: string): Promise<string> {
  const result = await signInWithEmailAndPassword(auth, email, password);
  return await result.user.getIdToken();
}

export async function registerWithEmail(displayName: string, email: string, password: string): Promise<string> {
  const result = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName) {
    await updateProfile(result.user, { displayName });
  }
  return await result.user.getIdToken(true);
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

testConnection();
