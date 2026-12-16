import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Disc3, ExternalLink, LogIn, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  UserCredential,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';

export const ApkAuthBridge: React.FC = () => {
  const [status, setStatus] = useState<'checking' | 'ready' | 'processing' | 'redirecting' | 'error'>('checking');
  const [deepLinkUrl, setDeepLinkUrl] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [unauthorizedHost, setUnauthorizedHost] = useState<string>('');
  const [copiedHost, setCopiedHost] = useState<boolean>(false);

  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

  const applyFirebaseAuthError = useCallback((error: unknown) => {
    const err = error as { code?: string; message?: string };
    if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
      setStatus('ready');
      return;
    }
    if (err?.code === 'auth/unauthorized-domain') {
      setUnauthorizedHost(window.location.hostname);
      setStatus('error');
      setErrorMessage(
        `Domain "${window.location.hostname}" belum terdaftar di Firebase Console → Authentication → Settings → Authorized domains.`
      );
      return;
    }
    setStatus('error');
    setErrorMessage(err?.message || 'Login Google gagal diproses. Silakan coba lagi.');
  }, []);

  const completeWithCredential = useCallback((result: UserCredential | null) => {
    if (!result) return false;
    const cred = GoogleAuthProvider.credentialFromResult(result);
    const idToken = cred?.idToken;
    if (!idToken) {
      setStatus('error');
      setErrorMessage('Token Google tidak ditemukan. Silakan ulangi login.');
      return false;
    }
    const targetUrl = `com.musicfy.app://auth#id_token=${encodeURIComponent(idToken)}`;
    setDeepLinkUrl(targetUrl);
    setStatus('redirecting');
    window.location.replace(targetUrl);
    return true;
  }, []);

  const startChromeLogin = useCallback(async () => {
    setStatus('processing');
    setErrorMessage('');
    setUnauthorizedHost('');
    try {
      const result = await signInWithPopup(auth, googleProvider);
      completeWithCredential(result);
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr: unknown) {
          applyFirebaseAuthError(redirErr);
          return;
        }
      }
      applyFirebaseAuthError(error);
    }
  }, [applyFirebaseAuthError, completeWithCredential]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const redirectRes = await getRedirectResult(auth);
        if (!active) return;
        if (redirectRes && completeWithCredential(redirectRes)) {
          return;
        }
        setStatus('ready');
      } catch (err: unknown) {
        if (!active) return;
        applyFirebaseAuthError(err);
      }
    })();
    return () => {
      active = false;
    };
  }, [applyFirebaseAuthError, completeWithCredential]);

  const handleCopyHost = useCallback(() => {
    if (!unauthorizedHost) return;
    void navigator.clipboard?.writeText(unauthorizedHost).then(() => {
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 2000);
    });
  }, [unauthorizedHost]);

  return (
    <div className="min-h-screen bg-[#0D0E12] text-white flex items-center justify-center p-5">
      <div className="max-w-md w-full rounded-2xl border border-neutral-800 bg-[#15171E] p-6 sm:p-8 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#FF5A00] text-white flex items-center justify-center shrink-0">
            <Disc3 className="w-5 h-5" />
          </span>
          <div>
            <h1 className="font-display text-lg font-extrabold tracking-tight text-white">
              Masuk ke Aplikasi Musicfy
            </h1>
            <p className="text-xs text-neutral-400">
              Autentikasi aman akun Google untuk aplikasi Android
            </p>
          </div>
        </div>

        {status === 'redirecting' && deepLinkUrl ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-300 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Login Google berhasil!</span>
              </p>
              <p className="text-neutral-300">
                Sedang mengembalikan Anda ke aplikasi Musicfy...
              </p>
            </div>
            <a
              href={deepLinkUrl}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] text-white text-sm font-semibold transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Buka Aplikasi Musicfy</span>
            </a>
          </div>
        ) : (
          <div className="space-y-4">
            {errorMessage && (
              <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs text-red-200 space-y-2.5">
                <p className="font-semibold text-red-300">Tidak dapat melanjutkan login</p>
                <p>{errorMessage}</p>
                {unauthorizedHost && (
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] text-neutral-300">
                      Tambahkan domain berikut satu kali di Firebase Console → Authentication → Settings → Authorized domains:
                    </p>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-700 bg-[#0D0E12] px-2.5 py-2">
                      <span className="font-mono-tabular text-[11px] font-semibold text-white truncate">
                        {unauthorizedHost}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyHost}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-[11px] font-semibold text-neutral-200 shrink-0 cursor-pointer"
                      >
                        {copiedHost ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedHost ? 'Tersalin' : 'Salin'}</span>
                      </button>
                    </div>
                    <a
                      href={firebaseAuthSettingsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-orange-500/50 bg-[#FF5A00]/15 hover:bg-[#FF5A00]/25 px-3 py-2 text-[11px] font-semibold text-orange-300 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka Pengaturan Authorized Domains</span>
                    </a>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={status === 'processing' || status === 'checking'}
              onClick={() => void startChromeLogin()}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              {status === 'processing' || status === 'checking' ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{status === 'checking' ? 'Memeriksa sesi Google...' : 'Menghubungkan ke Google...'}</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Lanjutkan dengan Akun Google</span>
                </>
              )}
            </button>

            <a
              href="com.musicfy.app://auth?error=cancelled"
              className="w-full min-h-[42px] inline-flex items-center justify-center rounded-xl border border-neutral-700 text-xs font-semibold text-neutral-300 hover:border-neutral-500 hover:text-white transition-colors"
            >
              Kembali ke Aplikasi
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
