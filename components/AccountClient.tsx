'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileCheck,
  FileText,
  Gauge,
  Gift,
  Headphones,
  Loader2,
  LogOut,
  MapPin,
  Save,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import { usePWA } from '@/hooks/usePWA';
import { formatNumberEn, formatTripoliDateParts } from '@/lib/format';
import { formatUsdFromCents } from '@/lib/referral-math';
import type { DailyLimitSummary, User } from '@/lib/types';
import { AccountSecuritySection } from './AccountSecuritySection';

type SettingsSection = 'kyc' | 'profile' | 'security' | 'preferences';

export interface ProfileReferralSummary {
  code: string;
  isEnabled: boolean;
  requireKycVerified: boolean;
  approvedUsdFormatted: string;
  pendingUsdFormatted: string;
  invitedCount: number;
  rewardCentsPerUnit: number;
  qualifyingUsdt: number;
}

export function AccountClient({
  user: initialUser,
  stats,
  dailyLimit,
  referralSummary,
  initialOpenSettings = false,
  initialSettingsSection = 'kyc',
}: {
  user: User;
  stats: { ordersCount: number; completedCount: number };
  dailyLimit: DailyLimitSummary;
  referralSummary?: ProfileReferralSummary;
  initialOpenSettings?: boolean;
  initialSettingsSection?: SettingsSection;
}) {
  const router = useRouter();
  const [user, setUser] = useState(initialUser);
  const [viewMode, setViewMode] = useState<'overview' | 'settings'>(
    initialOpenSettings ? 'settings' : 'overview'
  );
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSettingsSection);

  const [firstName, setFirstName] = useState(
    initialUser.first_name || initialUser.full_name.split(' ')[0] || ''
  );
  const [lastName, setLastName] = useState(
    initialUser.last_name || initialUser.full_name.split(' ').slice(1).join(' ') || ''
  );
  const [cityArea, setCityArea] = useState(initialUser.city_area || '');
  const [email, setEmail] = useState(initialUser.email || '');
  const [passportUrl, setPassportUrl] = useState(initialUser.passport_image_url || '');
  const [birthCertUrl, setBirthCertUrl] = useState(initialUser.birth_cert_image_url || '');

  const [saving, setSaving] = useState(false);
  const [uploadingPassport, setUploadingPassport] = useState(false);
  const [uploadingBirth, setUploadingBirth] = useState(false);
  const [submittingKyc, setSubmittingKyc] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const { isInstallable, isInstalled, installApp } = usePWA();

  const joined = formatTripoliDateParts(user.created_at).dateStr;

  const handleCopyReferralLink = async () => {
    if (!referralSummary?.code || typeof window === 'undefined') return;
    const url = `${window.location.origin}/r/${referralSummary.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const openSettings = (section: SettingsSection = 'kyc') => {
    setActiveSection(section);
    setViewMode('settings');
    setMsg('');
    setErr('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: firstName,
          last_name: lastName,
          city_area: cityArea,
          email,
        }),
      });
      const data = (await res.json()) as { user?: User; error?: string };
      if (res.ok && data.user) {
        setUser(data.user);
        setMsg('تم تحديث بيانات الحساب بنجاح');
        router.refresh();
      } else {
        setErr(data.error || 'تعذر تحديث البيانات');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleUploadDoc = async (
    kind: 'passport' | 'birth',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr('');
    if (kind === 'passport') setUploadingPassport(true);
    else setUploadingBirth(true);

    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'kyc');
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setErr(data.error || 'تعذر رفع المستند');
        return;
      }
      if (kind === 'passport') setPassportUrl(data.url);
      else setBirthCertUrl(data.url);
    } finally {
      if (kind === 'passport') setUploadingPassport(false);
      else setUploadingBirth(false);
    }
  };

  const handleSubmitKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!passportUrl || !birthCertUrl) {
      setErr('يرجى التأكد من إرفاق صورتي جواز السفر وشهادة الميلاد');
      return;
    }
    setSubmittingKyc(true);
    try {
      const isReverify = user.kyc_status === 'needs_reverification';
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isReverify ? { reverify_kyc: true } : { submit_kyc: true }),
          first_name: firstName,
          last_name: lastName,
          city_area: cityArea,
          passport_image_url: passportUrl,
          birth_cert_image_url: birthCertUrl,
        }),
      });
      const data = (await res.json()) as { user?: User; error?: string };
      if (res.ok && data.user) {
        setUser(data.user);
        setMsg('تم إرسال مستندات التوثيق بنجاح للمراجعة الإدارية لرفع الحد اليومي.');
        router.refresh();
      } else {
        setErr(data.error || 'تعذر إرسال المستندات');
      }
    } finally {
      setSubmittingKyc(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
    router.refresh();
  };

  const statusMeta =
    user.kyc_status === 'verified'
      ? {
          label: 'حساب موثق',
          cls: 'bg-emerald-500/15 border-[#10F5A6]/35 text-[#10F5A6]',
        }
      : user.kyc_status === 'needs_reverification'
        ? {
            label: 'مطلوب إعادة التوثيق',
            cls: 'bg-rose-500/15 border-rose-400/40 text-rose-300',
          }
        : user.kyc_status === 'pending'
          ? {
              label: 'توثيق قيد المراجعة',
              cls: 'bg-amber-500/15 border-amber-400/35 text-amber-300',
            }
          : {
              label: 'حساب أساسي (غير موثق)',
              cls: 'bg-sky-500/15 border-sky-400/35 text-sky-300',
            };

  const settingsTabs: { id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'kyc', label: 'التوثيق والحدود', icon: BadgeCheck },
    { id: 'profile', label: 'البيانات الشخصية', icon: UserIcon },
    { id: 'security', label: 'الأمان والأجهزة', icon: ShieldCheck },
    { id: 'preferences', label: 'التفضيلات', icon: SlidersHorizontal },
  ];

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Executive Profile Header with Gear Settings Button */}
      <div className="tl-rate-card rounded-3xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-b from-[#3B82F6] to-[#1D4ED8] ring-2 ring-emerald-400/35 flex items-center justify-center text-white shadow-xl shrink-0">
              <UserIcon className="w-8 h-8" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-1.5 truncate">
                  <span className="truncate">{user.full_name}</span>
                  {user.kyc_status === 'verified' && (
                    <CheckCircle2 className="w-4 h-4 text-[#10F5A6] shrink-0" />
                  )}
                </h1>
              </div>
              <p dir="ltr" className="text-xs text-slate-200 font-mono text-right">
                +{user.phone}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${statusMeta.cls}`}>
                  {statusMeta.label}
                </span>
                {user.city_area && (
                  <span className="text-[11px] text-sky-200 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#10F5A6]" />
                    <span>{user.city_area}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              viewMode === 'settings' ? setViewMode('overview') : openSettings('kyc')
            }
            aria-label={viewMode === 'settings' ? 'إغلاق الإعدادات' : 'فتح إعدادات الحساب'}
            className={`min-h-[42px] h-auto px-3 py-2 rounded-2xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 overflow-hidden transition ${
              viewMode === 'settings'
                ? 'bg-[#10F5A6] text-slate-950 border-[#10F5A6]'
                : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
            }`}
          >
            <Settings className={`w-4 h-4 shrink-0 ${viewMode === 'settings' ? 'rotate-45' : ''} transition-transform`} />
            <span className="hidden sm:inline">
              {viewMode === 'settings' ? 'الملف الشخصي' : 'الإعدادات'}
            </span>
          </button>
        </div>

        {/* Profile Stats Bar */}
        <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-white/15 text-center">
          <div className="rounded-2xl bg-[#071124]/70 p-2.5">
            <div className="text-[11px] text-slate-400">إجمالي التداول</div>
            <div className="text-sm sm:text-base font-extrabold text-[#10F5A6] tabular-nums mt-0.5">
              {Number(user.total_volume_usdt).toFixed(2)} USDT
            </div>
          </div>
          <div className="rounded-2xl bg-[#071124]/70 p-2.5">
            <div className="text-[11px] text-slate-400">العمليات</div>
            <div className="text-sm sm:text-base font-extrabold text-white tabular-nums mt-0.5">
              {stats.completedCount} / {stats.ordersCount}
            </div>
          </div>
          <div className="rounded-2xl bg-[#071124]/70 p-2.5">
            <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
              <Calendar className="w-3 h-3" />
              <span>تاريخ التسجيل</span>
            </div>
            <div className="text-xs sm:text-sm font-bold text-slate-200 tabular-nums mt-1">
              {joined}
            </div>
          </div>
        </div>
      </div>

      {/* Feedback alerts */}
      {msg && (
        <div className="rounded-2xl bg-emerald-500/15 border border-[#10F5A6]/40 px-4 py-3 text-xs text-[#10F5A6] font-bold">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-400/40 px-4 py-3 text-xs text-rose-200 font-bold">
          {err}
        </div>
      )}

      {/* Re-verification Alert Banner */}
      {user.kyc_status === 'needs_reverification' && (
        <div className="rounded-3xl bg-rose-950/50 border border-rose-400/50 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-rose-300 font-extrabold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>مطلوب إعادة توثيق المستندات</span>
            </div>
            {viewMode !== 'settings' && (
              <button
                type="button"
                onClick={() => openSettings('kyc')}
                className="px-3 py-1 rounded-lg bg-rose-500 text-white text-[11px] font-bold"
              >
                تحديث المستندات
              </button>
            )}
          </div>
          <p className="text-xs text-rose-100 leading-relaxed">
            {user.kyc_note ||
              'يرجى إعادة رفع صورة واضحة لجواز السفر وشهادة الميلاد والتأكد من تطابق الاسم واللقب.'}
          </p>
        </div>
      )}

      {viewMode === 'overview' ? (
        <>
          {/* Daily Trading Limit Card */}
          <div className="tl-glass-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-[#10F5A6]/30 flex items-center justify-center text-[#10F5A6]">
                  <Gauge className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-white">الحد اليومي للتداول</h2>
                  <p className="text-[11px] text-slate-400">
                    {dailyLimit.isVerified
                      ? 'مستوى الحساب الموثق'
                      : 'مستوى الحساب الأساسي (غير موثق)'}
                  </p>
                </div>
              </div>
              <div className="text-left">
                <div className="text-base font-extrabold text-[#10F5A6] tabular-nums">
                  {formatNumberEn(dailyLimit.dailyLimitUsdt)} USDT
                </div>
                <div className="text-[10px] text-slate-400">الحد اليومي</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="w-full h-2.5 rounded-full bg-[#071124] overflow-hidden border border-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#0CD494] to-[#0E8BFF] transition-all"
                  style={{ width: `${dailyLimit.progressPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-slate-300">
                  المستخدم اليوم:{' '}
                  <strong className="text-white">{dailyLimit.usedTodayUsdt.toFixed(2)} USDT</strong>
                </span>
                <span className="text-[#10F5A6] font-bold">
                  المتبقي: {dailyLimit.remainingUsdt.toFixed(2)} USDT
                </span>
              </div>
            </div>

            {!dailyLimit.isVerified && (
              <div className="rounded-2xl bg-[#071124] border border-sky-400/25 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <p className="font-bold text-white">
                    {dailyLimit.isPendingKyc
                      ? 'طلب التوثيق قيد المراجعة الإدارية'
                      : `هل ترغب برفع الحد اليومي إلى ${formatNumberEn(dailyLimit.verifiedLimitUsdt)} USDT؟`}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {dailyLimit.isPendingKyc
                      ? 'بمجرد اعتماد مستنداتك سيتم رفع حدك اليومي تلقائياً.'
                      : 'وثّق حسابك برفع جواز السفر وشهادة الميلاد لزيادة الحد بـ 10 أضعاف.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openSettings('kyc')}
                  className="min-h-[42px] h-auto px-4 py-2 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold text-xs inline-flex items-center justify-center whitespace-nowrap hover:bg-emerald-400 transition shrink-0 overflow-hidden"
                >
                  {dailyLimit.isPendingKyc ? 'متابعة حالة التوثيق' : 'وثّق حسابك الآن'}
                </button>
              </div>
            )}
          </div>

          {/* Referrals & Offers Hub inside Profile */}
          <div className="tl-glass-card rounded-3xl p-5 space-y-4 border-[#10F5A6]/25 bg-gradient-to-br from-[#0B1C3C]/90 via-[#08132A] to-[#061822]/90">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-[#10F5A6]/35 flex items-center justify-center text-[#10F5A6] shrink-0">
                  <Gift className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-extrabold text-white">برنامج الإحالات والعروض</h2>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                        referralSummary?.isEnabled !== false
                          ? 'bg-emerald-500/15 border-[#10F5A6]/35 text-[#10F5A6]'
                          : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                      }`}
                    >
                      {referralSummary?.isEnabled !== false ? 'مفعّل' : 'موقوف مؤقتاً'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                    اكسب{' '}
                    <span className="text-[#10F5A6] font-bold" dir="ltr">
                      ${formatUsdFromCents(referralSummary?.rewardCentsPerUnit ?? 10)}
                    </span>{' '}
                    عن كل{' '}
                    <span className="text-white font-bold tabular-nums">
                      {referralSummary?.qualifyingUsdt ?? 25} USDT
                    </span>{' '}
                    من مشتريات أصدقائك{referralSummary?.requireKycVerified !== false ? ' الموثقين' : ''}.
                  </p>
                </div>
              </div>
            </div>

            {referralSummary?.code && (
              <div className="rounded-2xl bg-[#071124] border border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-400">كود الدعوة الخاص بك</div>
                  <div className="text-sm font-mono font-extrabold text-[#10F5A6] tracking-wider" dir="ltr">
                    {referralSummary.code}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyReferralLink}
                  className="min-h-[38px] h-auto px-3 py-1.5 rounded-xl bg-[#10F5A6]/15 hover:bg-[#10F5A6]/25 border border-[#10F5A6]/35 text-[#10F5A6] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition shrink-0 overflow-hidden cursor-pointer"
                >
                  {copiedRef ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
                  <span>{copiedRef ? 'تم نسخ الرابط' : 'نسخ رابط الدعوة'}</span>
                </button>
              </div>
            )}

            {referralSummary && (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-[#071124]/80 border border-white/5 p-2.5">
                  <div className="text-[10px] text-slate-400">الرصيد المعتمد</div>
                  <div className="text-sm font-extrabold text-[#10F5A6] tabular-nums mt-0.5" dir="ltr">
                    ${referralSummary.approvedUsdFormatted}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#071124]/80 border border-white/5 p-2.5">
                  <div className="text-[10px] text-slate-400">بانتظار الاعتماد</div>
                  <div className="text-sm font-extrabold text-amber-300 tabular-nums mt-0.5" dir="ltr">
                    ${referralSummary.pendingUsdFormatted}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#071124]/80 border border-white/5 p-2.5">
                  <div className="text-[10px] text-slate-400">المدعوون</div>
                  <div className="text-sm font-extrabold text-white tabular-nums mt-0.5">
                    {referralSummary.invitedCount}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Link
                href="/referrals"
                className="w-full min-h-[44px] h-auto py-2.5 px-4 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold text-xs flex items-center justify-between gap-2 hover:bg-emerald-400 overflow-hidden transition"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Gift className="w-4 h-4 shrink-0" />
                  <span className="truncate">لوحة الإحالات والأرباح</span>
                </span>
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </Link>
              <Link
                href="/rewards"
                className="w-full min-h-[44px] h-auto py-2.5 px-4 rounded-xl bg-[#071124] border border-white/15 text-white font-bold text-xs flex items-center justify-between gap-2 hover:border-sky-400/45 overflow-hidden transition"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
                  <span className="truncate">المكافآت والعروض والمزايا</span>
                </span>
                <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
              </Link>
            </div>
          </div>

          {/* Clean Profile Quick Actions */}
          <div className="tl-glass-card rounded-3xl p-5 space-y-2.5">
            <button
              type="button"
              onClick={() => openSettings('kyc')}
              className="w-full min-h-[48px] h-auto py-3 px-4 rounded-xl bg-[#071124] border border-white/10 text-sm font-bold text-white flex items-center justify-between gap-3 text-right hover:border-[#10F5A6]/45 overflow-hidden transition"
            >
              <span className="flex items-center gap-2.5 min-w-0 flex-1">
                <Settings className="w-4 h-4 text-[#10F5A6] shrink-0" />
                <span className="leading-snug">إعدادات الحساب (التوثيق، البيانات، الأمان والبصمة)</span>
              </span>
              <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <Link
              href="/orders"
              className="w-full min-h-[48px] h-auto py-3 px-4 rounded-xl bg-[#071124] border border-white/10 text-sm font-bold text-white flex items-center justify-between gap-3 hover:border-emerald-400/40 overflow-hidden transition"
            >
              <span className="flex items-center gap-2.5 min-w-0 flex-1">
                <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="truncate">سجل العمليات والطلبات</span>
              </span>
              <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
            </Link>

            <Link
              href="/stats"
              className="w-full min-h-[48px] h-auto py-3 px-4 rounded-xl bg-[#071124] border border-white/10 text-sm font-bold text-white flex items-center justify-between gap-3 hover:border-emerald-400/40 overflow-hidden transition"
            >
              <span className="flex items-center gap-2.5 min-w-0 flex-1">
                <BarChart3 className="w-4 h-4 text-[#10F5A6] shrink-0" />
                <span className="truncate">إحصائيات التداول الشخصية</span>
              </span>
              <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
            </Link>

            <Link
              href="/contact"
              className="w-full min-h-[48px] h-auto py-3 px-4 rounded-xl bg-[#071124] border border-white/10 text-sm font-bold text-white flex items-center justify-between gap-3 hover:border-emerald-400/40 overflow-hidden transition"
            >
              <span className="flex items-center gap-2.5 min-w-0 flex-1">
                <Headphones className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="truncate">الدعم الفني والتواصل</span>
              </span>
              <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full min-h-[48px] h-auto py-3 px-4 rounded-xl bg-rose-500/15 border border-rose-400/35 text-sm font-bold text-rose-300 flex items-center justify-center gap-2 hover:bg-rose-500/20 overflow-hidden transition mt-2"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </>
      ) : (
        /* Organized Settings Panel */
        <div className="space-y-4">
          <div className="tl-glass-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setViewMode('overview')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-300 hover:text-white transition"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة للملف الشخصي</span>
              </button>
              <h2 className="text-sm font-extrabold text-white flex items-center gap-1.5">
                <Settings className="w-4 h-4 text-[#10F5A6]" />
                <span>إعدادات الحساب</span>
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {settingsTabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(tab.id);
                      setMsg('');
                      setErr('');
                    }}
                    className={`min-h-[44px] h-auto py-2.5 px-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 min-w-0 overflow-hidden transition ${
                      active
                        ? 'bg-[#10F5A6] text-slate-950 border-[#10F5A6]'
                        : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {activeSection === 'kyc' && (
            <form onSubmit={handleSubmitKyc} className="tl-glass-card rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                    <BadgeCheck className="w-4 h-4 text-[#10F5A6]" />
                    <span>توثيق الهوية والحدود اليومية</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    توثيق الهوية اختياري، لكنه يرفع حد التداول اليومي من {formatNumberEn(dailyLimit.unverifiedLimitUsdt)} إلى{' '}
                    {formatNumberEn(dailyLimit.verifiedLimitUsdt)} USDT
                  </p>
                </div>
                {user.kyc_status === 'pending' && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-300 font-bold shrink-0">
                    <Clock className="w-3.5 h-3.5" />
                    <span>قيد التدقيق</span>
                  </span>
                )}
              </div>

              {/* Tier Comparison */}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div
                  className={`rounded-2xl p-3.5 border ${
                    !dailyLimit.isVerified
                      ? 'bg-sky-500/10 border-sky-400/40'
                      : 'bg-[#071124] border-white/10 opacity-75'
                  }`}
                >
                  <div className="text-[11px] text-slate-400">الحساب الأساسي (غير موثق)</div>
                  <div className="text-base font-extrabold text-white tabular-nums mt-1">
                    {formatNumberEn(dailyLimit.unverifiedLimitUsdt)} USDT / يومياً
                  </div>
                </div>
                <div
                  className={`rounded-2xl p-3.5 border ${
                    dailyLimit.isVerified
                      ? 'bg-emerald-500/15 border-[#10F5A6]/45'
                      : 'bg-[#071124] border-emerald-400/25'
                  }`}
                >
                  <div className="text-[11px] text-[#10F5A6]">الحساب الموثق بالوثائق</div>
                  <div className="text-base font-extrabold text-[#10F5A6] tabular-nums mt-1">
                    {formatNumberEn(dailyLimit.verifiedLimitUsdt)} USDT / يومياً
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Passport Doc Box */}
                <div className="rounded-2xl bg-[#071124] border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200">جواز السفر</span>
                    {passportUrl ? (
                      <a
                        href={passportUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-sky-400 hover:underline text-[11px]"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>عرض المستند</span>
                      </a>
                    ) : (
                      <span className="text-slate-400 text-[11px]">غير مرفق</span>
                    )}
                  </div>

                  {user.kyc_status !== 'verified' && (
                    <label className="w-full py-2 px-3 rounded-xl bg-white/5 border border-white/15 text-[11px] text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer hover:border-[#10F5A6]/50 transition">
                      {uploadingPassport ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10F5A6]" />
                          <span>جاري الرفع...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-3.5 h-3.5 text-sky-400" />
                          <span>{passportUrl ? 'تحديث صورة جواز السفر' : 'رفع جواز السفر'}</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleUploadDoc('passport', e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {/* Birth Certificate Doc Box */}
                <div className="rounded-2xl bg-[#071124] border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200">شهادة الميلاد</span>
                    {birthCertUrl ? (
                      <a
                        href={birthCertUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-sky-400 hover:underline text-[11px]"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>عرض المستند</span>
                      </a>
                    ) : (
                      <span className="text-slate-400 text-[11px]">غير مرفق</span>
                    )}
                  </div>

                  {user.kyc_status !== 'verified' && (
                    <label className="w-full py-2 px-3 rounded-xl bg-white/5 border border-white/15 text-[11px] text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer hover:border-[#10F5A6]/50 transition">
                      {uploadingBirth ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10F5A6]" />
                          <span>جاري الرفع...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-3.5 h-3.5 text-sky-400" />
                          <span>{birthCertUrl ? 'تحديث شهادة الميلاد' : 'رفع شهادة الميلاد'}</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleUploadDoc('birth', e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {user.kyc_status !== 'verified' && (
                <button
                  type="submit"
                  disabled={submittingKyc || uploadingPassport || uploadingBirth}
                  className="w-full py-2.5 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 hover:bg-emerald-400 disabled:opacity-50 transition"
                >
                  {submittingKyc ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileCheck className="w-4 h-4" />
                  )}
                  <span>
                    {user.kyc_status === 'needs_reverification'
                      ? 'إعادة إرسال المستندات للتوثيق'
                      : user.kyc_status === 'pending'
                        ? 'تحديث مستندات طلب التوثيق'
                        : `إرسال طلب التوثيق ورفع الحد إلى ${formatNumberEn(dailyLimit.verifiedLimitUsdt)} USDT`}
                  </span>
                </button>
              )}
            </form>
          )}

          {activeSection === 'profile' && (
            <form onSubmit={handleSave} className="tl-glass-card rounded-3xl p-5 space-y-4">
              <h3 className="text-sm font-extrabold text-white">البيانات الشخصية ومحل الإقامة</h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">الاسم الأول</label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10F5A6]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">اللقب</label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10F5A6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">مكان السكن في ليبيا</label>
                  <input
                    type="text"
                    required
                    value={cityArea}
                    onChange={(e) => setCityArea(e.target.value)}
                    placeholder="المدينة — المنطقة"
                    className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10F5A6]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">البريد الإلكتروني (اختياري)</label>
                  <input
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white text-left focus:outline-none focus:border-[#10F5A6]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 hover:bg-emerald-400 transition"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}</span>
              </button>
            </form>
          )}

          {activeSection === 'security' && <AccountSecuritySection />}

          {activeSection === 'preferences' && (
            <div className="tl-glass-card rounded-3xl p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-white">التنبيهات والتفضيلات</h3>

              <Link
                href="/notifications"
                className="w-full py-3 px-4 rounded-xl bg-[#071124] border border-white/10 text-sm font-bold text-white flex items-center justify-between hover:border-emerald-400/40 transition"
              >
                <span className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#10F5A6]" />
                  <span>إعدادات الإشعارات الفورية (Web Push)</span>
                </span>
                <ChevronLeft className="w-4 h-4 text-slate-400" />
              </Link>

              <Link
                href="/contact"
                className="w-full py-3 px-4 rounded-xl bg-[#071124] border border-white/10 text-sm font-bold text-white flex items-center justify-between hover:border-emerald-400/40 transition"
              >
                <span className="flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-sky-400" />
                  <span>تواصل مع الدعم الفني</span>
                </span>
                <ChevronLeft className="w-4 h-4 text-slate-400" />
              </Link>

              <div className="rounded-xl bg-[#071124]/60 border border-white/10 px-4 py-3 flex items-center justify-between text-xs text-slate-300">
                <span className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#10F5A6]" />
                  <span>حالة الموافقة على الشروط والأحكام والامتثال</span>
                </span>
                <span className="text-[#10F5A6] font-bold">
                  {user.terms_accepted_at ? 'موافق ✓' : 'معلق'}
                </span>
              </div>

              {!isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={installApp}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-500/15 border border-[#10F5A6]/35 text-sm font-bold text-[#10F5A6] flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>تثبيت تطبيق ZarnixPay</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-3 px-4 rounded-xl bg-rose-500/15 border border-rose-400/35 text-sm font-bold text-rose-300 flex items-center justify-center gap-2 hover:bg-rose-500/20 transition"
              >
                <LogOut className="w-4 h-4" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
