import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { doc, getDocFromServer, initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  { experimentalForceLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch(() => {});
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

function maskEmail(rawEmail?: string | null): string | null | undefined {
  if (!rawEmail) return rawEmail;
  const parts = rawEmail.split('@');
  if (parts.length !== 2) return '***';
  const local = parts[0];
  const maskedLocal = local.length <= 2 ? `${local[0] ?? '*'}*` : `${local.slice(0, 2)}***`;
  return `${maskedLocal}@${parts[1]}`;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: maskEmail(auth.currentUser?.email),
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: maskEmail(provider.email),
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Sync Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Sinkronisasi awan sedang offline.');
    }
    return false;
  }
}

export async function completeRedirectSignIn() {
  try {
    return await getRedirectResult(auth);
  } catch {
    return null;
  }
}

export async function completeNativeGoogleToken(idToken: string) {
  const cleanToken = (idToken || '').trim();
  if (!cleanToken) return null;
  const credential = GoogleAuthProvider.credential(cleanToken);
  return signInWithCredential(auth, credential);
}

function getApkAuthBridgeUrl(): string {
  const raw = (import.meta.env.VITE_PUBLIC_WEB_URL || '').trim();
  const base = raw || 'https://riandiahmad11-sudo.github.io/Musicfy/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}?apk_auth=1`;
}

async function signInViaNativeAndroidBrowser(): Promise<unknown> {
  const nativeBridge = typeof window !== 'undefined' ? window.MusicfyNativeBg : undefined;
  if (!nativeBridge?.openExternalUrl) return null;

  return new Promise((resolve, reject) => {
    let settled = false;
    let authenticatingToken = false;
    let focusGraceTimer: number | null = null;
    let pollTimer: number | null = null;

    const cleanup = () => {
      window.removeEventListener('musicfy-native-google-token', onTokenEvent);
      document.removeEventListener('visibilitychange', onReturnFocus);
      window.removeEventListener('focus', onReturnFocus);
      if (focusGraceTimer !== null) window.clearTimeout(focusGraceTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      window.clearTimeout(overallTimer);
    };

    const finishResolve = (val: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };

    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const tryConsumeStoredToken = async () => {
      if (settled || authenticatingToken) return;
      const pendingToken = nativeBridge.consumePendingAuthToken?.() || '';
      if (pendingToken) {
        authenticatingToken = true;
        try {
          const cred = await completeNativeGoogleToken(pendingToken);
          finishResolve(cred);
        } catch (err) {
          finishReject(err);
        }
        return;
      }
      const pendingError = nativeBridge.consumePendingAuthError?.() || '';
      if (pendingError) {
        if (pendingError === 'cancelled') {
          finishResolve(null);
        } else {
          finishReject(new Error(pendingError));
        }
      }
    };

    const onTokenEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ idToken?: string; error?: string }>).detail;
      if (detail?.idToken && !authenticatingToken) {
        authenticatingToken = true;
        void nativeBridge.consumePendingAuthToken?.();
        void completeNativeGoogleToken(detail.idToken)
          .then((cred) => finishResolve(cred))
          .catch((err) => finishReject(err));
      } else if (detail?.error && !authenticatingToken) {
        void nativeBridge.consumePendingAuthError?.();
        if (detail.error === 'cancelled') {
          finishResolve(null);
        } else {
          finishReject(new Error(detail.error));
        }
      }
    };

    const onReturnFocus = () => {
      if (document.visibilityState !== 'visible') return;
      void tryConsumeStoredToken();
      if (focusGraceTimer !== null) window.clearTimeout(focusGraceTimer);
      focusGraceTimer = window.setTimeout(() => {
        void tryConsumeStoredToken().then(() => {
          if (!settled && !authenticatingToken) {
            finishResolve(null);
          }
        });
      }, 2800);
    };

    const overallTimer = window.setTimeout(() => {
      finishResolve(null);
    }, 180000);

    window.addEventListener('musicfy-native-google-token', onTokenEvent);
    document.addEventListener('visibilitychange', onReturnFocus);
    window.addEventListener('focus', onReturnFocus);
    pollTimer = window.setInterval(() => {
      void tryConsumeStoredToken();
    }, 700);

    nativeBridge.openExternalUrl!(getApkAuthBridgeUrl());
  });
}

let activeSignInPromise: Promise<unknown> | null = null;

export async function signInWithGoogle() {
  if (activeSignInPromise) {
    return activeSignInPromise;
  }

  activeSignInPromise = (async () => {
    try {
      if (typeof window !== 'undefined' && window.MusicfyNativeBg?.openExternalUrl) {
        return await signInViaNativeAndroidBrowser();
      }
      return await signInWithPopup(auth, googleProvider);
    } catch (error: unknown) {
      const err = error as { code?: string; message?: string };
      if (err?.code === 'auth/cancelled-popup-request') {
        console.warn('Permintaan login Google sebelumnya dibatalkan oleh panggilan baru.');
        return null;
      }
      if (err?.code === 'auth/popup-closed-by-user') {
        console.warn('Jendela login Google ditutup oleh pengguna.');
        return null;
      }
      if (
        !window.MusicfyNativeBg &&
        (err?.code === 'auth/popup-blocked' ||
          err?.code === 'auth/operation-not-supported-in-this-environment')
      ) {
        return await signInWithRedirect(auth, googleProvider);
      }
      throw error;
    } finally {
      activeSignInPromise = null;
    }
  })();

  return activeSignInPromise;
}

export async function signOutUser() {
  return signOut(auth);
}

// Consume any deep-linked native Google token delivered while Activity was recreating
if (typeof window !== 'undefined') {
  const initialToken = window.MusicfyNativeBg?.consumePendingAuthToken?.();
  if (initialToken) {
    void completeNativeGoogleToken(initialToken).catch(() => {});
  }
  window.addEventListener('musicfy-native-google-token', (event: Event) => {
    if (activeSignInPromise) return;
    const detail = (event as CustomEvent<{ idToken?: string }>).detail;
    if (detail?.idToken) {
      void window.MusicfyNativeBg?.consumePendingAuthToken?.();
      void completeNativeGoogleToken(detail.idToken).catch(() => {});
    }
  });
}

void completeRedirectSignIn();
void testConnection();
