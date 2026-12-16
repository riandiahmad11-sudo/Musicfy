import React, { useCallback, useEffect, useState } from 'react';
import { Disc3, ExternalLink, LogIn, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  UserCredential,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';

export const ApkAuthBridge: React.FC = () => {
  const [status, setStatus] = useState<'ready' | 'processing' | 'redirecting' | 'error'>('ready');
  const [deepLinkUrl, setDeepLinkUrl] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [unauthorizedHost, setUnauthorizedHost] = useState<string>('');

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
      const err = error as { code?: string; message?: string };
      if (err?.code === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr: unknown) {
          const rErr = redirErr as { code?: string; message?: string };
          setStatus('error');
          setErrorMessage(rErr?.message || 'Gagal membuka login Google.');
          return;
        }
      }
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        setStatus('ready');
        return;
      }
      if (err?.code === 'auth/unauthorized-domain') {
        setUnauthorizedHost(window.location.hostname);
        setStatus('error');
        setErrorMessage(
          `Domain "${window.location.hostname}" belum terdaftar di Firebase Console -> Authentication -> Settings -> Authorized domains.`
        );
        return;
      }
      setStatus('error');
      setErrorMessage(err?.message || 'Login Google gagal diproses. Silakan coba lagi.');
    }
  }, [completeWithCredential]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const redirectRes = await getRedirectResult(auth);
        if (!active) return;
        if (redirectRes && completeWithCredential(redirectRes)) {
          return;
        }
      } catch {
        // ignore redirect check errors
      }
    })();
    return () => {
      active = false;
    };
  }, [completeWithCredential]);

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
              <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs text-red-200 space-y-1.5">
                <p className="font-semibold text-red-300">Tidak dapat melanjutkan login</p>
                <p>{errorMessage}</p>
                {unauthorizedHost && (
                  <p className="text-[11px] text-neutral-300">
                    Buka Firebase Console → Authentication → Settings → Authorized domains, lalu tambahkan{' '}
                    <span className="font-mono-tabular font-semibold text-white">{unauthorizedHost}</span>.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={status === 'processing'}
              onClick={() => void startChromeLogin()}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              {status === 'processing' ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Menghubungkan ke Google...</span>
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
