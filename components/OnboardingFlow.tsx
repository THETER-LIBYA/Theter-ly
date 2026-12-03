'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Loader2,
  MapPin,
  Scale,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { User } from '@/lib/types';

const LIBYAN_CITIES = [
  'طرابلس',
  'بنغازي',
  'مصراتة',
  'الزاوية',
  'زليتن',
  'البيضاء',
  'طبرق',
  'سبها',
  'الخمس',
  'صبراتة',
  'غريان',
  'أجدابيا',
  'درنة',
  'سرت',
  'المرج',
  'ترهونة',
  'بني وليد',
  'زوارة',
  'يفرن',
  'الجميل',
  'مسلاتة',
  'الكفرة',
  'غدامس',
  'أخرى',
];

export function OnboardingFlow({
  user,
  appName,
  unverifiedLimitUsdt = 100,
  verifiedLimitUsdt = 1000,
}: {
  user: User;
  appName: string;
  unverifiedLimitUsdt?: number;
  verifiedLimitUsdt?: number;
}) {
  const router = useRouter();
  const [step, setStep] = useState<'terms' | 'profile'>(
    user.terms_accepted_at ? 'profile' : 'terms'
  );

  // Terms step
  const [agreed, setAgreed] = useState(false);
  const [termsLoading, setTermsLoading] = useState(false);

  // Basic Profile step (no mandatory documents)
  const [firstName, setFirstName] = useState(user.first_name || '');
  const [lastName, setLastName] = useState(user.last_name || '');
  const [city, setCity] = useState('طرابلس');
  const [neighborhood, setNeighborhood] = useState('');
  const [submittingProfile, setSubmittingProfile] = useState(false);
  const [error, setError] = useState('');

  const handleAcceptTerms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreed) {
      setError('يرجى قراءة الشروط والأحكام والموافقة عليها للمتابعة.');
      return;
    }
    setError('');
    setTermsLoading(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accept_terms: true }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error || 'تعذر حفظ الموافقة');
        return;
      }
      setStep('profile');
      router.refresh();
    } catch {
      setError('حدث خطأ في الاتصال بالخادم');
    } finally {
      setTermsLoading(false);
    }
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (firstName.trim().length < 2 || lastName.trim().length < 2) {
      setError('يرجى إدخال الاسم واللقب بشكل صحيح');
      return;
    }

    const cityArea = neighborhood.trim()
      ? `${city} — ${neighborhood.trim()}`
      : city;

    setSubmittingProfile(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          complete_onboarding: true,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          city_area: cityArea,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error || 'تعذر حفظ البيانات الأساسية');
        return;
      }
      router.refresh();
    } catch {
      setError('حدث خطأ في الاتصال بالخادم');
    } finally {
      setSubmittingProfile(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto my-2 space-y-4">
      {/* Progress Indicator */}
      <div className="tl-glass-card rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs">
        <div
          className={`flex items-center gap-2 font-bold ${
            step === 'terms' ? 'text-[#10F5A6]' : 'text-emerald-300'
          }`}
        >
          <span
            className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold ${
              step === 'terms'
                ? 'bg-[#10F5A6] text-slate-950'
                : 'bg-emerald-500/20 text-[#10F5A6]'
            }`}
          >
            1
          </span>
          <span>الشروط والأحكام</span>
        </div>
        <div className="h-px flex-1 bg-white/10" />
        <div
          className={`flex items-center gap-2 font-bold ${
            step === 'profile' ? 'text-[#10F5A6]' : 'text-slate-400'
          }`}
        >
          <span
            className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold ${
              step === 'profile'
                ? 'bg-[#10F5A6] text-slate-950'
                : 'bg-white/10 text-slate-400'
            }`}
          >
            2
          </span>
          <span>البيانات الأساسية</span>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-400/40 px-4 py-3 text-xs text-rose-200 font-semibold">
          {error}
        </div>
      )}

      {step === 'terms' ? (
        <form onSubmit={handleAcceptTerms} className="tl-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3 border-b border-white/10 pb-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
              <Scale className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-white">
                اتفاقية الاستخدام وإخلاء المسؤولية القانونية — {appName}
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                يرجى قراءة البنود التالية بعناية قبل استكمال فتح حسابك
              </p>
            </div>
          </div>

          <div className="max-h-[400px] overflow-y-auto rounded-2xl bg-[#071124] border border-white/10 p-4 space-y-4 text-xs text-slate-200 leading-relaxed">
            <section className="space-y-1.5">
              <h2 className="text-sm font-extrabold text-rose-300 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>أولاً: إخلاء المسؤولية التامة عن الاستخدام غير المشروع</span>
              </h2>
              <p>
                تخلي منصة {appName} وإدارتها ومشغلوها مسؤوليتهم القانونية والمالية والجزائية التامة عن أي تصرف غير لائق أو استخدام غير قانوني أو مشبوه للأموال المحوّلة أو الأصول الرقمية (USDT) المشتراة أو المباعة عبر المنصة. يقر المستخدم إقراراً صريحاً غير قابل للنقض بأن المنصة تقتصر مهمتها على الوساطة والتنفيذ الفني المباشر للطلبات، ولا تتحمل أي تبعات ناتجة عن وجهة الأموال أو طبيعة التعاملات التي يجريها العميل مع أطراف ثالثة.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-extrabold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>ثانياً: الرقابة المالية ومكافحة غسل الأموال (AML / CFT)</span>
              </h2>
              <p>
                تخضع جميع العمليات والتحويلات المصرفية والرقمية للرقابة والتدقيق والفحص المستمر وفق سياسات الامتثال الصارمة لمكافحة غسل الأموال وتمويل الأنشطة غير المشروعة والاحتيال المالي. يُمنع منعاً باتاً استخدام المنصة لغسل الأموال أو تمرير أموال ناتجة عن سرقة أو احتيال أو ابتزاز أو أي نشاط مخالف للقوانين المحلية والدولية. تحتفظ الإدارة بالحق الكامل في تعليق أي عملية مشبوهة، وطلب مستندات إضافية لإثبات مصدر الأموال، وتزويد الجهات الرقابية والقضائية المختصة بكافة البيانات وسجلات التحويل عند الاشتباه أو وجود مطالبة رسمية.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-extrabold text-[#10F5A6]">
                ثالثاً: ملكية الحسابات ومطابقة الهوية
              </h2>
              <p>
                يلتزم المستخدم بأن تكون جميع الحوالات المصرفية الواردة والصادرة (LYPay / OnePay / المصارف المحلية) من وإلى حسابات مصرفية تعود له شخصياً ومطابقة لبياناته المسجلة في المنصة. يُحظر تماماً الدفع أو الاستلام عبر حسابات لأطراف ثالثة مجهولة أو شركات غير مخولة، وفي حال مخالفة ذلك يحق للإدارة رفض الطلب أو تجميده لحين استيفاء التحقق القانوني.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-extrabold text-sky-300">
                رابعاً: نهائية التحويلات على شبكة البلوكشين (BEP20 / TRC20)
              </h2>
              <p>
                يتحمل المستخدم المسؤولية الكاملة عن مراجعة عنوان المحفظة الرقمية والشبكة المختارة (BNB Smart Chain BEP20 أو TRON TRC20) والتأكد من دقتهما قبل إرسال أي طلب. إن التحويلات المنفذة على البلوكشين نهائية ولا يمكن التراجع عنها أو استرجاعها بأي شكل من الأشكال، ولا تتحمل المنصة أي خسارة ناتجة عن إدخال عنوان خاطئ أو اختيار شبكة غير متوافقة.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-extrabold text-white">
                خامساً: مستويات الحساب والحدود اليومية للتداول
              </h2>
              <p>
                يبدأ حسابك مباشرة بعد إدخال بياناتك الأساسية بحد يومي قدره {unverifiedLimitUsdt} USDT دون الحاجة لرفع مستندات رسمية مسبقاً. وعند رغبتك في زيادة الحد اليومي إلى {verifiedLimitUsdt} USDT، يمكنك رفع جواز السفر وشهادة الميلاد في أي وقت من صفحة إعدادات الحساب لمراجعتها وتوثيق حسابك بالكامل.
              </p>
            </section>
          </div>

          <label className="flex items-start gap-3 rounded-2xl bg-[#071124] border border-emerald-400/25 p-3.5 cursor-pointer hover:border-emerald-400/45 transition">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#10F5A6] shrink-0"
            />
            <span className="text-xs text-slate-100 leading-relaxed font-semibold">
              أقرّ بأنني قرأت كافة الشروط والأحكام وبنود إخلاء المسؤولية ومراقبة التحويلات ومكافحة غسل الأموال، وأوافق عليها وأتحمل المسؤولية القانونية الكاملة عن جميع معاملاتي.
            </span>
          </label>

          <button
            type="submit"
            disabled={!agreed || termsLoading}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#0CD494] to-[#059669] text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition shadow-lg"
          >
            {termsLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري الحفظ...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>أوافق على الشروط — المتابعة</span>
              </>
            )}
          </button>
        </form>
      ) : (
        <form onSubmit={handleSubmitProfile} className="tl-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3 border-b border-white/10 pb-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-[#10F5A6]/35 flex items-center justify-center text-[#10F5A6] shrink-0">
              <UserCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-white">استكمال البيانات الأساسية</h1>
              <p className="text-xs text-slate-300 mt-0.5">
                أدخل اسمك ومدينتك لبدء التداول فوراً — بدون الحاجة لرفع مستندات الآن
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">الاسم الأول *</label>
              <input
                type="text"
                required
                minLength={2}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="مثال: محمد"
                className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10F5A6]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">اللقب / اسم العائلة *</label>
              <input
                type="text"
                required
                minLength={2}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="مثال: الزنتاني"
                className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10F5A6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#10F5A6]" />
                <span>المدينة *</span>
              </label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10F5A6]"
              >
                {LIBYAN_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                المنطقة / الحي (اختياري)
              </label>
              <input
                type="text"
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                placeholder="مثال: قرجي / حي الأندلس / السلماني"
                className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10F5A6]"
              />
            </div>
          </div>

          {/* Tier & Limit Info Card */}
          <div className="rounded-2xl bg-[#071124] border border-sky-400/25 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-white flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#10F5A6]" />
                <span>ابدأ التداول فوراً بحد يومي {unverifiedLimitUsdt} USDT</span>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-[#10F5A6] text-[10px] font-bold">
                بدون وثائق
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed flex items-start gap-1.5">
              <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <span>
                يمكنك رفع جواز السفر وشهادة الميلاد اختيارياً في أي وقت لاحق من{' '}
                <strong className="text-white">إعدادات الحساب</strong> لترقية حد التداول اليومي إلى{' '}
                <strong className="text-[#10F5A6]">{verifiedLimitUsdt} USDT</strong>.
              </span>
            </p>
          </div>

          <button
            type="submit"
            disabled={submittingProfile}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#0CD494] to-[#059669] text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition shadow-lg"
          >
            {submittingProfile ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري فتح الحساب...</span>
              </>
            ) : (
              <span>إكمال التسجيل والدخول للمنصة</span>
            )}
          </button>
        </form>
      )}
    </div>
  );
}
