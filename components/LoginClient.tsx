'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
} from '@simplewebauthn/browser';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Fingerprint,
  Gift,
  KeyRound,
  Lock,
  Phone,
  ShieldCheck,
} from 'lucide-react';

function getNextPathPrompt(nextPath: string): string | null {
  if (!nextPath || nextPath === '/') return null;
  if (nextPath.startsWith('/buy') || nextPath.startsWith('/platforms')) {
    return 'لشحن حسابات التداول في المنصات العالمية، سجّل دخولك أو أنشئ حسابك برقم الهاتف أولاً.';
  }
  if (nextPath.startsWith('/sell')) {
    return 'لسحب أرباحك وبيع USDT، سجّل دخولك أو أنشئ حسابك برقم الهاتف أولاً.';
  }
  if (nextPath.startsWith('/wallet')) {
    return 'للوصول إلى محفظتك وشحن الرصيد، يرجى تسجيل الدخول برقم الهاتف أولاً.';
  }
  if (nextPath.startsWith('/orders')) {
    return 'لعرض سجل عملياتك ومتابعة طلباتك، يرجى تسجيل الدخول أولاً.';
  }
  if (nextPath.startsWith('/stats')) {
    return 'لعرض إحصائيات حسابك الشخصي، يرجى تسجيل الدخول أولاً.';
  }
  if (nextPath.startsWith('/account')) {
    return 'للوصول إلى ملفك الشخصي وإعدادات التوثيق، يرجى تسجيل الدخول أولاً.';
  }
  if (nextPath.startsWith('/notifications')) {
    return 'لعرض إشعارات حسابك، يرجى تسجيل الدخول أولاً.';
  }
  return 'للمتابعة واستخدام هذه الميزة، يرجى تسجيل الدخول برقم هاتفك أولاً.';
}

export function LoginClient({
  nextPath,
  appName,
  isHomeGate = false,
  hasReferralInvite = false,
}: {
  nextPath: string;
  appName: string;
  isHomeGate?: boolean;
  hasReferralInvite?: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [previewCode, setPreviewCode] = useState<string | null>(null);

  const safeNextPath =
    nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/';
  const redirectNotice = getNextPathPrompt(safeNextPath);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (!browserSupportsWebAuthn()) return;
        const available = await platformAuthenticatorIsAvailable();
        if (mounted && available) {
          setBiometricSupported(true);
        }
      } catch {
        // Ignore capability check errors on unsupported contexts
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const clearGuestCookie = () => {
    try {
      document.cookie = 'tl_guest=; path=/; max-age=0; SameSite=Lax';
    } catch {
      // Ignore cookie errors
    }
  };

  const handleEnterAsGuest = () => {
    setGuestLoading(true);
    try {
      document.cookie = 'tl_guest=1; path=/; SameSite=Lax';
    } catch {
      // Fallback to query param below
    }
    router.push('/?guest=1');
    router.refresh();
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        phone?: string;
        mode?: string;
        previewCode?: string;
      };
      if (!res.ok) {
        setError(data.error || 'تعذر إرسال رمز التحقق');
        return;
      }
      if (data.phone) setPhone(data.phone);
      setStep('otp');
      if (data.previewCode) {
        setPreviewCode(data.previewCode);
        setInfo('تم توليد رمز التحقق — أدخل الرمز الظاهر أدناه للمتابعة.');
      } else {
        setPreviewCode(null);
        setInfo('تم إرسال رمز التحقق عبر رسالة نصية إلى رقم هاتفك.');
      }
    } catch {
      setError('حدث خطأ في الاتصال بالخادم');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error || 'رمز التحقق غير صحيح');
        return;
      }
      clearGuestCookie();
      if (safeNextPath !== '/') {
        router.push(safeNextPath);
      } else {
        router.push('/');
      }
      router.refresh();
    } catch {
      setError('تعذر إتمام التحقق');
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricLogin = async () => {
    setError('');
    setInfo('');
    setBiometricLoading(true);
    try {
      const optRes = await fetch('/api/auth/passkey/login/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone.trim() || undefined }),
      });
      const optData = (await optRes.json()) as {
        ok?: boolean;
        options?: PublicKeyCredentialRequestOptionsJSON;
        error?: string;
      };
      if (!optRes.ok || !optData.options) {
        setError(optData.error || 'تعذر بدء تسجيل الدخول بالبصمة / Face ID');
        return;
      }

      const assertion = await startAuthentication({ optionsJSON: optData.options });

      const verifyRes = await fetch('/api/auth/passkey/login/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ response: assertion }),
      });
      const verifyData = (await verifyRes.json()) as { ok?: boolean; error?: string };
      if (!verifyRes.ok || !verifyData.ok) {
        setError(verifyData.error || 'تعذر التحقق من البصمة، يمكنك الدخول برمز SMS');
        return;
      }

      clearGuestCookie();
      if (safeNextPath !== '/') {
        router.push(safeNextPath);
      } else {
        router.push('/');
      }
      router.refresh();
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError') {
        setError('تم إلغاء التحقق البيومتري أو لم يتم اختيار مفتاح مرور صالح');
      } else {
        setError('تعذر إتمام الدخول بالبصمة، يمكنك تسجيل الدخول برمز التحقق SMS');
      }
    } finally {
      setBiometricLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto my-2 space-y-4">
      <div className="tl-glass-card rounded-3xl p-6 space-y-5">
        <div className="text-center space-y-2.5">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#FDE047]/20 to-[#D9920F]/15 border border-[#F5B731]/45 flex items-center justify-center mx-auto text-[#F5B731] shadow-[0_0_24px_rgba(245,183,49,0.22)]">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-extrabold text-white">
            {isHomeGate && !redirectNotice ? `أهلاً بك في ${appName}` : `تسجيل الدخول — ${appName}`}
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            منصتك المتكاملة لشحن حسابات التداول في الأسواق العالمية ومنصات العملات الرقمية والفوركس بالدينار الليبي عبر معرّف الحساب (UID) أو عنوان المحفظة.
          </p>
        </div>

        {hasReferralInvite && (
          <div className="rounded-2xl bg-emerald-500/12 border border-[#10F5A6]/40 px-4 py-3 text-xs text-emerald-100 leading-relaxed flex items-start gap-2.5">
            <Gift className="w-4 h-4 text-[#10F5A6] shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-[#10F5A6]">تمت دعوتك للانضمام إلى {appName}</p>
              <p className="text-[11px] text-slate-200 mt-0.5">
                سجّل حسابك الجديد برقم الهاتف وأكمل توثيق الهوية لتفعيل مزايا دعوة الأصدقاء تلقائياً.
              </p>
            </div>
          </div>
        )}

        {redirectNotice && (
          <div className="rounded-2xl bg-sky-500/15 border border-sky-400/35 px-4 py-3 text-xs text-sky-100 font-semibold leading-relaxed text-center">
            {redirectNotice}
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-rose-500/15 border border-rose-400/40 px-4 py-3 text-xs text-rose-200 font-medium">
            {error}
          </div>
        )}

        {info && (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/40 px-4 py-3 text-xs text-emerald-100 leading-relaxed">
            <p>{info}</p>
            {previewCode && (
              <div
                data-copyable="true"
                className="mt-2 font-mono text-base font-bold text-[#10F5A6] tracking-widest"
              >
                رمز التحقق: {previewCode}
              </div>
            )}
          </div>
        )}

        {step === 'phone' ? (
          <form onSubmit={handleSendOtp} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                رقم الهاتف *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5" />
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0910001234"
                  className="w-full rounded-xl bg-[#071124] border border-white/15 pr-10 pl-3 py-3 text-sm text-white text-left tabular-nums placeholder:text-slate-500 focus:outline-none focus:border-[#10F5A6]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || biometricLoading || guestLoading}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#0CD494] to-[#059669] text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-60 transition shadow-lg"
            >
              <span>{loading ? 'جاري الإرسال...' : 'دخول / تسجيل حساب'}</span>
              <ArrowLeft className="w-4 h-4" />
            </button>

            {biometricSupported && (
              <button
                type="button"
                onClick={handleBiometricLogin}
                disabled={loading || biometricLoading || guestLoading}
                className="w-full py-3 rounded-xl bg-[#071124] border border-[#10F5A6]/35 text-[#10F5A6] font-bold text-xs flex items-center justify-center gap-2 hover:bg-emerald-500/10 disabled:opacity-60 transition"
              >
                <Fingerprint className="w-4 h-4" />
                <span>
                  {biometricLoading
                    ? 'جاري التحقق البيومتري...'
                    : 'تسجيل الدخول بالبصمة / Face ID'}
                </span>
              </button>
            )}

            <div className="relative flex items-center gap-3 pt-1">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-[11px] text-slate-400">أو</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <button
              type="button"
              onClick={handleEnterAsGuest}
              disabled={loading || biometricLoading || guestLoading}
              className="w-full py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-100 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-60 transition"
            >
              <Eye className="w-4 h-4 text-sky-300" />
              <span>
                {guestLoading
                  ? 'جاري فتح وضع الزائر...'
                  : redirectNotice
                    ? 'العودة للتصفح كزائر'
                    : 'الدخول كزائر (استكشاف الأسعار والمنصة)'}
              </span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                أدخل رمز التحقق المرسل إلى <span dir="ltr" className="text-[#10F5A6]">{phone}</span>
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5" />
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  dir="ltr"
                  maxLength={8}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="w-full rounded-xl bg-[#071124] border border-white/15 pr-10 pl-3 py-3 text-center text-lg font-bold tracking-[0.4em] text-white tabular-nums focus:outline-none focus:border-[#10F5A6]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#0CD494] to-[#059669] text-slate-950 font-extrabold text-sm hover:brightness-105 disabled:opacity-60 transition shadow-lg"
            >
              {loading ? 'جاري التحقق...' : 'تأكيد الدخول'}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep('phone');
                setCode('');
                setError('');
              }}
              className="w-full py-2 text-xs text-slate-400 hover:text-white transition"
            >
              تغيير رقم الهاتف أو إعادة إرسال الرمز
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-white/10 grid grid-cols-3 gap-2 text-[11px] text-slate-300 text-center">
          <div className="rounded-xl bg-[#071124]/80 p-2 flex flex-col items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#F5B731]" />
            <span>شحن حسابات التداول</span>
          </div>
          <div className="rounded-xl bg-[#071124]/80 p-2 flex flex-col items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[#10F5A6]" />
            <span>كريبتو وفوركس</span>
          </div>
          <div className="rounded-xl bg-[#071124]/80 p-2 flex flex-col items-center gap-1">
            <Lock className="w-3.5 h-3.5 text-[#F5B731]" />
            <span>أسعار محدثة</span>
          </div>
        </div>
      </div>
    </div>
  );
}
