'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startRegistration,
} from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser';
import {
  CheckCircle2,
  Fingerprint,
  Laptop,
  Loader2,
  Monitor,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Unlink,
} from 'lucide-react';
import { formatDeviceTypeArabic } from '@/lib/device';
import { formatTripoliDateTime } from '@/lib/format';
import type { TrustedDeviceType, TrustedDeviceView } from '@/lib/types';

interface SafePasskeySummary {
  id: string;
  friendly_name: string;
  device_type: 'singleDevice' | 'multiDevice';
  backed_up: boolean;
  created_at: string;
  last_used_at: string | null;
}

function DeviceTypeIcon({ type }: { type: TrustedDeviceType }) {
  switch (type) {
    case 'mobile':
      return <Smartphone className="w-5 h-5 text-[#10F5A6]" />;
    case 'tablet':
      return <Tablet className="w-5 h-5 text-sky-400" />;
    case 'desktop':
      return <Laptop className="w-5 h-5 text-sky-400" />;
    default:
      return <Monitor className="w-5 h-5 text-slate-300" />;
  }
}

export function AccountSecuritySection() {
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [devices, setDevices] = useState<TrustedDeviceView[]>([]);
  const [passkeys, setPasskeys] = useState<SafePasskeySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [passkeyLabel, setPasskeyLabel] = useState('');
  const [enablingPasskey, setEnablingPasskey] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [secMsg, setSecMsg] = useState('');
  const [secErr, setSecErr] = useState('');

  const loadSecurityData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/auth/devices', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        devices?: TrustedDeviceView[];
        passkeys?: SafePasskeySummary[];
      };
      if (data.ok) {
        setDevices(data.devices || []);
        setPasskeys(data.passkeys || []);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (browserSupportsWebAuthn()) {
          const available = await platformAuthenticatorIsAvailable();
          if (mounted && available) {
            setBiometricSupported(true);
          }
        }
      } catch {
        // unsupported device/browser
      }
    })();
    (async () => {
      try {
        const res = await fetch('/api/auth/devices', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          devices?: TrustedDeviceView[];
          passkeys?: SafePasskeySummary[];
        };
        if (mounted && data.ok) {
          setDevices(data.devices || []);
          setPasskeys(data.passkeys || []);
        }
      } catch {
        // ignore transient error
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleEnablePasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!biometricSupported) return;
    setSecMsg('');
    setSecErr('');
    setEnablingPasskey(true);
    try {
      const optRes = await fetch('/api/auth/passkey/register/options', {
        method: 'POST',
      });
      const optData = (await optRes.json()) as {
        ok?: boolean;
        options?: PublicKeyCredentialCreationOptionsJSON;
        error?: string;
      };
      if (!optRes.ok || !optData.options) {
        setSecErr(optData.error || 'تعذر بدء تفعيل الدخول بالبصمة');
        return;
      }

      const attestation = await startRegistration({ optionsJSON: optData.options });

      const verifyRes = await fetch('/api/auth/passkey/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          response: attestation,
          friendlyName: passkeyLabel.trim() || undefined,
        }),
      });
      const verifyData = (await verifyRes.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!verifyRes.ok || !verifyData.ok) {
        setSecErr(verifyData.error || 'تعذر حفظ مفتاح المرور البيومتري');
        return;
      }

      setPasskeyLabel('');
      setSecMsg('تم تفعيل الدخول بالبصمة / Face ID بنجاح لهذا الجهاز');
      await loadSecurityData();
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'InvalidStateError') {
        setSecErr('هذا الجهاز مسجل بالفعل بمفتاح مرور بيومتري لهذا الحساب.');
      } else if (name === 'NotAllowedError') {
        setSecErr('تم إلغاء عملية التحقق البيومتري قبل اكتمالها.');
      } else {
        setSecErr('تعذر تفعيل البصمة على هذا المتصفح أو الجهاز.');
      }
    } finally {
      setEnablingPasskey(false);
    }
  };

  const handleDeletePasskey = async (passkeyId: string) => {
    setSecMsg('');
    setSecErr('');
    setBusyId(`pk-${passkeyId}`);
    try {
      const res = await fetch(`/api/auth/passkey/${passkeyId}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setSecErr(data.error || 'تعذر حذف مفتاح المرور');
        return;
      }
      setSecMsg('تم إزالة مفتاح المرور البيومتري بنجاح');
      await loadSecurityData();
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeSession = async (deviceId: string) => {
    setSecMsg('');
    setSecErr('');
    setBusyId(`rev-${deviceId}`);
    try {
      const res = await fetch(`/api/auth/devices/${deviceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke_session' }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setSecErr(data.error || 'تعذر إلغاء جلسة الجهاز');
        return;
      }
      setSecMsg('تم إلغاء الجلسة النشطة لهذا الجهاز فوراً');
      await loadSecurityData();
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveDevice = async (deviceId: string) => {
    setSecMsg('');
    setSecErr('');
    setBusyId(`del-${deviceId}`);
    try {
      const res = await fetch(`/api/auth/devices/${deviceId}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setSecErr(data.error || 'تعذر إزالة الجهاز الموثوق');
        return;
      }
      setSecMsg('تمت إزالة الجهاز وإبطال كافة جلساته النشطة فوراً');
      await loadSecurityData();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {secMsg && (
        <div className="rounded-2xl bg-emerald-500/15 border border-[#10F5A6]/40 px-4 py-3 text-xs text-[#10F5A6] font-bold">
          {secMsg}
        </div>
      )}
      {secErr && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-400/40 px-4 py-3 text-xs text-rose-200 font-bold">
          {secErr}
        </div>
      )}

      {/* Biometric Passkey Card — activation hidden completely if device/browser unsupported */}
      {(biometricSupported || passkeys.length > 0) && (
        <div className="tl-glass-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-[#10F5A6]" />
              <span>الدخول بالبصمة وFace ID (Passkeys)</span>
            </h2>
            {passkeys.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-[#10F5A6]/35 text-[11px] font-bold text-[#10F5A6]">
                مفعّل ({passkeys.length})
              </span>
            )}
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            سجّل الدخول بسرعة وأمان باستخدام بصمة الإصبع أو Face ID أو رمز قفل الجهاز. لا يتم تخزين أي بيانات حيوية على الخادم، ويُحفظ المفتاح العام التشفيري فقط.
          </p>

          {biometricSupported && (
            <form onSubmit={handleEnablePasskey} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                maxLength={60}
                value={passkeyLabel}
                onChange={(e) => setPasskeyLabel(e.target.value)}
                placeholder="اسم اختياري للجهاز (مثال: هاتفي الشخصي)"
                className="flex-1 rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#10F5A6]"
              />
              <button
                type="submit"
                disabled={enablingPasskey}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0CD494] to-[#059669] text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-60 transition shrink-0"
              >
                {enablingPasskey ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Fingerprint className="w-4 h-4" />
                )}
                <span>
                  {enablingPasskey ? 'جاري التفعيل...' : 'تفعيل البصمة / Face ID'}
                </span>
              </button>
            </form>
          )}

          {passkeys.length > 0 && (
            <div className="space-y-2 pt-1">
              {passkeys.map((pk) => (
                <div
                  key={pk.id}
                  className="rounded-2xl bg-[#071124] border border-white/10 px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-white">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#10F5A6] shrink-0" />
                      <span className="truncate">{pk.friendly_name}</span>
                      {pk.backed_up && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-[10px] text-sky-300">
                          متزامن
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      أُضيف: {formatTripoliDateTime(pk.created_at)}
                      {pk.last_used_at ? ` · آخر استخدام: ${formatTripoliDateTime(pk.last_used_at)}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeletePasskey(pk.id)}
                    disabled={busyId === `pk-${pk.id}`}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-[11px] font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50 flex items-center gap-1 shrink-0 transition"
                  >
                    {busyId === `pk-${pk.id}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>حذف</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Trusted Devices & Real Session Management */}
      <div id="trusted-devices" className="tl-glass-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#10F5A6]" />
            <span>الأجهزة الموثوقة والجلسات النشطة</span>
          </h2>
          <button
            type="button"
            onClick={() => void loadSecurityData()}
            disabled={loading}
            className="p-2 rounded-xl bg-[#071124] border border-white/10 text-slate-300 hover:text-white hover:border-[#10F5A6]/40 transition"
            title="تحديث القائمة"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          تُعرض هنا الأجهزة التي تم تسجيل الدخول منها لحسابك. إزالة أي جهاز أو إلغاء جلسته يبطل صلاحية دخوله فوراً.
        </p>

        {loading && devices.length === 0 ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-[#10F5A6]" />
            <span>جاري تحميل قائمة الأجهزة...</span>
          </div>
        ) : devices.length === 0 ? (
          <div className="rounded-2xl bg-[#071124] border border-white/10 p-4 text-xs text-slate-400 text-center">
            لا توجد أجهزة مسجلة حالياً.
          </div>
        ) : (
          <div className="space-y-2.5">
            {devices.map((device) => (
              <div
                key={device.id}
                className={`rounded-2xl p-3.5 border transition space-y-2.5 ${
                  device.is_current
                    ? 'bg-emerald-500/10 border-[#10F5A6]/35'
                    : 'bg-[#071124] border-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                      <DeviceTypeIcon type={device.device_type} />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-bold text-white truncate">
                          {device.device_name}
                        </span>
                        {device.is_current && (
                          <span className="px-2 py-0.5 rounded-full bg-[#10F5A6] text-slate-950 text-[10px] font-extrabold">
                            الجهاز الحالي
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            device.has_active_session
                              ? 'bg-emerald-500/15 border-[#10F5A6]/30 text-[#10F5A6]'
                              : 'bg-slate-500/15 border-slate-400/25 text-slate-300'
                          }`}
                        >
                          {device.has_active_session ? 'جلسة نشطة' : 'الجلسة ملغاة'}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{formatDeviceTypeArabic(device.device_type)}</span>
                        <span>·</span>
                        <span>{device.browser}</span>
                        <span>·</span>
                        <span>{device.os}</span>
                      </div>

                      <div className="text-[11px] text-slate-400 tabular-nums">
                        آخر نشاط: {formatTripoliDateTime(device.last_active_at)}
                      </div>
                    </div>
                  </div>
                </div>

                {!device.is_current && (
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/10">
                    {device.has_active_session && (
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(device.id)}
                        disabled={busyId === `rev-${device.id}` || busyId === `del-${device.id}`}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-[11px] font-bold text-amber-300 hover:bg-amber-500/25 disabled:opacity-50 flex items-center gap-1.5 transition"
                      >
                        {busyId === `rev-${device.id}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Unlink className="w-3.5 h-3.5" />
                        )}
                        <span>إلغاء الجلسة</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleRemoveDevice(device.id)}
                      disabled={busyId === `del-${device.id}` || busyId === `rev-${device.id}`}
                      className="px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-[11px] font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50 flex items-center gap-1.5 transition"
                    >
                      {busyId === `del-${device.id}` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      )}
                      <span>إزالة الجهاز</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
