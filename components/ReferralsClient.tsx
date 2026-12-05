'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  Gift,
  History,
  Loader2,
  RefreshCw,
  Share2,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { formatTripoliDateTime } from '@/lib/format';
import { formatUsdFromCents } from '@/lib/referral-math';

interface ReferralDashboardPayload {
  settings: {
    is_enabled: boolean;
    require_kyc_verified: boolean;
    reward_cents: number;
    qualifying_usdt: number;
    min_withdrawal_cents: number;
    max_reward_per_user_cents: number | null;
  };
  referralCode: string;
  referralUrl: string;
  currentUsdLydRate: number;
  stats: {
    totalInvited: number;
    qualifiedKycCount: number;
    pendingKycCount: number;
    totalEligibleUsdtMicro: number;
    totalEligibleUsdtFormatted: string;
  };
  balances: {
    pendingCents: number;
    approvedCents: number;
    paidCents: number;
    reversedCents: number;
    totalEarnedCents: number;
    approvedLydFils: number;
    pendingLydFils: number;
    paidLydFils: number;
    pendingUsd: string;
    approvedUsd: string;
    paidUsd: string;
    totalEarnedUsd: string;
    approvedLyd: string;
    pendingLyd: string;
    paidLyd: string;
  };
  invitedUsers: Array<{
    id: string;
    displayName: string;
    maskedPhone: string;
    kycStatus: string;
    status: string;
    cumulativeUsdtMicro: number;
    cumulativeUsdtFormatted: string;
    cumulativeRewardedCents: number;
    cumulativeRewardedUsd: string;
    isSuspicious: boolean;
    qualifiedAt: string | null;
    createdAt: string;
  }>;
  rewards: Array<{
    id: string;
    orderNumber: string;
    orderUsdtFormatted: string;
    cumulativeUsdtAfterFormatted: string;
    rewardCents: number;
    rewardUsd: string;
    status: string;
    exchangeRateApplied: number | null;
    lydFormatted: string | null;
    createdAt: string;
    approvedAt: string | null;
    paidAt: string | null;
  }>;
  ledger: Array<{
    id: string;
    entryType: string;
    amountUsdCents: number;
    amountUsdFormatted: string;
    exchangeRateApplied: number | null;
    amountLydFils: number | null;
    amountLydFormatted: string | null;
    balanceAfterApprovedCents: number;
    description: string;
    createdAt: string;
  }>;
}

const REWARD_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  pending: {
    label: 'معلق للمراجعة',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-400/35',
  },
  approved: {
    label: 'معتمد للسحب',
    cls: 'bg-emerald-500/15 text-[#10F5A6] border-[#10F5A6]/35',
  },
  paid: {
    label: 'محوّل للمحفظة',
    cls: 'bg-sky-500/15 text-sky-300 border-sky-400/35',
  },
  rejected: {
    label: 'مرفوض',
    cls: 'bg-rose-500/15 text-rose-300 border-rose-400/35',
  },
  reversed: {
    label: 'تم العكس',
    cls: 'bg-rose-500/15 text-rose-300 border-rose-400/35',
  },
};

export function ReferralsClient({ initialData }: { initialData: ReferralDashboardPayload }) {
  const [data, setData] = useState<ReferralDashboardPayload>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedType, setCopiedType] = useState<'link' | 'code' | null>(null);
  const [activeTab, setActiveTab] = useState<'invited' | 'rewards' | 'ledger'>('invited');
  const [transferring, setTransferring] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const reloadData = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/referrals', { cache: 'no-store' });
      if (res.ok) {
        const next = (await res.json()) as ReferralDashboardPayload;
        setData(next);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void reloadData();
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reloadData]);

  const handleCopy = async (text: string, type: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      setFeedback({ type: 'err', text: 'تعذر النسخ التلقائي — يرجى النسخ يدوياً' });
    }
  };

  const handleShare = async () => {
    const shareText = `انضم إلى منصة ZarnixPay لشراء وبيع USDT بالدينار الليبي عبر رابط الدعوة الخاص بي وابدأ التداول بأمان:\n${data.referralUrl}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'دعوة للانضمام إلى ZarnixPay',
          text: shareText,
          url: data.referralUrl,
        });
        return;
      } catch {
        // Fallback to copy if share sheet dismissed/unsupported
      }
    }
    await handleCopy(data.referralUrl, 'link');
  };

  const handleTransferToWallet = async () => {
    if (transferring) return;
    setFeedback(null);
    setTransferring(true);
    try {
      const res = await fetch('/api/referrals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'transfer_to_wallet' }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        result?: {
          transferredUsdCents: number;
          transferredLyd: number;
          walletBalanceAfterLyd: number;
        };
      };
      if (!res.ok || !json.ok || !json.result) {
        setFeedback({ type: 'err', text: json.error || 'تعذر تحويل الرصيد إلى المحفظة' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `تم تحويل $${formatUsdFromCents(json.result.transferredUsdCents)} (${json.result.transferredLyd.toFixed(3)} د.ل) إلى محفظتك بنجاح! رصيد محفظتك الحالي: ${json.result.walletBalanceAfterLyd.toFixed(3)} د.ل.`,
      });
      await reloadData();
    } catch {
      setFeedback({ type: 'err', text: 'حدث خطأ في الاتصال أثناء التحويل' });
    } finally {
      setTransferring(false);
    }
  };

  const minWithdrawUsd = formatUsdFromCents(data.settings.min_withdrawal_cents);
  const canTransfer =
    data.balances.approvedCents > 0 &&
    data.balances.approvedCents >= data.settings.min_withdrawal_cents;

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="tl-rate-card rounded-3xl p-5 space-y-4 relative overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/80 border border-[#10F5A6]/40 text-xs font-bold text-[#10F5A6]">
              <Gift className="w-3.5 h-3.5" />
              <span>برنامج إحالات ZarnixPay</span>
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white pt-1">
              ادعُ أصدقاءك واربح عوائد مستمرة بالدولار
            </h1>
            <p className="text-xs text-slate-200/90 leading-relaxed">
              احصل على{' '}
              <span className="text-[#10F5A6] font-extrabold tabular-nums">
                ${formatUsdFromCents(data.settings.reward_cents)} USD
              </span>{' '}
              لكل{' '}
              <span className="text-white font-bold tabular-nums">
                {data.settings.qualifying_usdt} USDT
              </span>{' '}
              من مشتريات كل صديق تدعوه (أي{' '}
              <span className="text-[#10F5A6] font-extrabold tabular-nums">
                ${formatUsdFromCents((1000 / Math.max(1, data.settings.qualifying_usdt)) * data.settings.reward_cents)}
              </span>{' '}
              لكل 1,000 USDT)، مع تجميع المشتريات تلقائياً والاحتفاظ بالمتبقي.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void reloadData()}
            disabled={refreshing}
            aria-label="تحديث البيانات"
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-white shrink-0 transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Mandatory KYC Qualification Rule */}
        <div className="rounded-2xl bg-[#040B1A]/75 border border-sky-400/30 p-3 flex items-start gap-2.5 text-xs text-slate-200 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[#10F5A6] shrink-0 mt-0.5" />
          <span>
            <strong className="text-white">شرط الاحتساب:</strong> يجب أن يقوم العميل المحال{' '}
            <span className="text-[#10F5A6] font-bold">بتوثيق هويته (KYC Verified)</span> وتُحتسب
            المكافآت على عمليات <strong className="text-white">شراء USDT المكتملة فقط</strong> (لا
            تشمل عمليات البيع أو الطلبات الملغاة).
          </span>
        </div>

        {/* Referral Link & Code Card */}
        <div className="rounded-2xl bg-[#050E20]/90 border border-white/15 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] text-slate-400 block">رمز الإحالة الخاص بك</span>
              <span
                data-copyable="true"
                className="text-lg font-extrabold text-[#10F5A6] tracking-wider font-mono select-all"
              >
                {data.referralCode}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(data.referralCode, 'code')}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              {copiedType === 'code' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#10F5A6]" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ الرمز</span>
                </>
              )}
            </button>
          </div>

          <div className="border-t border-white/10 pt-2.5 space-y-2">
            <span className="text-[11px] text-slate-400 block">رابط الدعوة المباشر</span>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                type="text"
                readOnly
                value={data.referralUrl}
                dir="ltr"
                className="w-full sm:flex-1 min-w-0 rounded-xl bg-[#040B1A] border border-white/15 px-3 py-2.5 text-xs text-slate-100 font-mono"
              />
              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopy(data.referralUrl, 'link')}
                  className="flex-1 sm:flex-initial min-h-[42px] h-auto px-3.5 py-2 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 hover:bg-emerald-400 transition shrink-0 overflow-hidden cursor-pointer"
                >
                  {copiedType === 'link' ? (
                    <>
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>نُسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>نسخ الرابط</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  aria-label="مشاركة الرابط"
                  className="flex-1 sm:flex-initial min-h-[42px] h-auto px-3.5 py-2 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 hover:bg-sky-500/30 transition shrink-0 overflow-hidden cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>مشاركة</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {!data.settings.is_enabled && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/40 p-3.5 flex items-center gap-2.5 text-xs text-amber-200 font-bold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>تم إيقاف احتساب مكافآت الإحالات الجديدة مؤقتاً من قبل الإدارة.</span>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-2xl p-3.5 text-xs font-bold border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/15 border-[#10F5A6]/40 text-[#10F5A6]'
              : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* KPIs Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="tl-glass-card rounded-2xl p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>العملاء المدعوون</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-xl font-extrabold text-white tabular-nums">
            {data.stats.totalInvited}
          </div>
          <div className="text-[11px] text-[#10F5A6] font-semibold">
            موثّقون: {data.stats.qualifiedKycCount} · بانتظار التوثيق: {data.stats.pendingKycCount}
          </div>
        </div>

        <div className="tl-glass-card rounded-2xl p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>حجم الشراء المؤهل</span>
            <ArrowUpRight className="w-4 h-4 text-[#10F5A6]" />
          </div>
          <div className="text-xl font-extrabold text-white tabular-nums font-[family-name:var(--font-latin)]">
            {data.stats.totalEligibleUsdtFormatted} <span className="text-xs text-[#10F5A6]">USDT</span>
          </div>
          <div className="text-[11px] text-slate-400">مشتريات مكتملة وموثّقة</div>
        </div>

        <div className="tl-glass-card rounded-2xl p-3.5 space-y-1 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>إجمالي الأرباح</span>
            <DollarSign className="w-4 h-4 text-[#10F5A6]" />
          </div>
          <div className="text-xl font-extrabold text-[#10F5A6] tabular-nums font-[family-name:var(--font-latin)]">
            ${data.balances.totalEarnedUsd}
          </div>
          <div className="text-[11px] text-slate-400">
            سعر الدولار المعتمد: {data.currentUsdLydRate.toFixed(3)} د.ل
          </div>
        </div>
      </div>

      {/* Balances & Wallet Transfer Box */}
      <div className="tl-glass-card rounded-3xl p-4 sm:p-5 space-y-4 border border-[#10F5A6]/25">
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-2xl bg-[#071124] border border-white/10 p-3">
            <div className="text-[11px] text-slate-400">معلقة للمراجعة</div>
            <div className="text-base sm:text-lg font-extrabold text-amber-300 tabular-nums mt-0.5">
              ${data.balances.pendingUsd}
            </div>
            <div className="text-[10px] text-slate-400 tabular-nums">
              ≈ {data.balances.pendingLyd} د.ل
            </div>
          </div>

          <div className="rounded-2xl bg-[#071124] border border-[#10F5A6]/35 p-3">
            <div className="text-[11px] text-slate-300 font-semibold">معتمدة للتحويل</div>
            <div className="text-base sm:text-lg font-extrabold text-[#10F5A6] tabular-nums mt-0.5">
              ${data.balances.approvedUsd}
            </div>
            <div className="text-[10px] text-emerald-200/90 tabular-nums font-bold">
              {data.balances.approvedLyd} د.ل
            </div>
          </div>

          <div className="rounded-2xl bg-[#071124] border border-white/10 p-3">
            <div className="text-[11px] text-slate-400">محوّلة / مدفوعة</div>
            <div className="text-base sm:text-lg font-extrabold text-sky-300 tabular-nums mt-0.5">
              ${data.balances.paidUsd}
            </div>
            <div className="text-[10px] text-slate-400 tabular-nums">
              {data.balances.paidLyd} د.ل
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-[#061022] border border-white/10 p-3.5">
          <div className="space-y-0.5">
            <p className="text-xs font-extrabold text-white flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-[#10F5A6]" />
              <span>تحويل الأرباح المعتمدة إلى محفظتك بالدينار الليبي</span>
            </p>
            <p className="text-[11px] text-slate-400">
              الحد الأدنى للتحويل: <span className="text-slate-200 font-bold">${minWithdrawUsd} USD</span> · يُثبّت سعر الصرف لحظة اعتماد كل مكافأة.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!canTransfer || transferring}
              onClick={() => void handleTransferToWallet()}
              className="flex-1 sm:flex-initial min-h-[44px] h-auto px-4 py-2.5 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 hover:bg-emerald-400 disabled:opacity-45 disabled:cursor-not-allowed min-w-0 overflow-hidden transition cursor-pointer"
            >
              {transferring ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Wallet className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {transferring
                  ? 'جاري التحويل...'
                  : canTransfer
                    ? `تحويل ${data.balances.approvedLyd} د.ل للمحفظة`
                    : `الحد الأدنى $${minWithdrawUsd}`}
              </span>
            </button>
            <Link
              href="/wallet"
              className="min-h-[44px] h-auto px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center justify-center overflow-hidden"
            >
              المحفظة
            </Link>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { id: 'invited' as const, label: `المدعوون (${data.invitedUsers.length})`, icon: Users },
          { id: 'rewards' as const, label: `المكافآت (${data.rewards.length})`, icon: Gift },
          { id: 'ledger' as const, label: `السجل (${data.ledger.length})`, icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] h-auto px-2 py-2.5 rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 border min-w-0 overflow-hidden transition cursor-pointer ${
                active
                  ? 'bg-[#10F5A6]/15 border-[#10F5A6]/50 text-[#10F5A6]'
                  : 'bg-[#071124] border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="tl-glass-card rounded-3xl p-4 space-y-2.5">
        {activeTab === 'invited' && (
          <>
            {data.invitedUsers.length === 0 ? (
              <div className="text-center py-8 space-y-2">
                <Users className="w-8 h-8 text-slate-500 mx-auto" />
                <p className="text-sm font-bold text-white">لم ينضم أي عميل عبر رابطك بعد</p>
                <p className="text-xs text-slate-400">
                  شارك رابط الإحالة الخاص بك مع أصدقائك؛ وعند تسجيلهم وتوثيق حسابهم ستربح مع كل
                  عملية شراء USDT يقومون بها.
                </p>
              </div>
            ) : (
              data.invitedUsers.map((inv) => {
                const isVerified = inv.kycStatus === 'verified';
                return (
                  <div
                    key={inv.id}
                    className="rounded-2xl bg-[#071124] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-white">{inv.displayName}</span>
                        <span className="text-[11px] font-mono text-slate-400" dir="ltr">
                          {inv.maskedPhone}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded-md border font-bold inline-flex items-center gap-1 ${
                            isVerified
                              ? 'bg-emerald-500/15 text-[#10F5A6] border-[#10F5A6]/35'
                              : 'bg-amber-500/15 text-amber-300 border-amber-400/35'
                          }`}
                        >
                          {isVerified ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          <span>{isVerified ? 'موثق ومؤهل للربح' : 'بانتظار توثيق الهوية (KYC)'}</span>
                        </span>
                        <span className="text-slate-400">
                          {formatTripoliDateTime(inv.createdAt)}
                        </span>
                      </div>
                    </div>

                    <div className="text-left shrink-0">
                      <div className="text-xs font-extrabold text-white tabular-nums">
                        {inv.cumulativeUsdtFormatted} USDT
                      </div>
                      <div className="text-[11px] font-bold text-[#10F5A6] tabular-nums">
                        أرباحك: ${inv.cumulativeRewardedUsd}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </>
        )}

        {activeTab === 'rewards' && (
          <>
            {data.rewards.length === 0 ? (
              <div className="text-center py-8 space-y-2">
                <Gift className="w-8 h-8 text-slate-500 mx-auto" />
                <p className="text-sm font-bold text-white">لا توجد مكافآت مسجلة بعد</p>
                <p className="text-xs text-slate-400">
                  تظهر هنا كل عملية شراء مكتملة للعملاء المحالين الموثقين وما نتج عنها من مكافآت.
                </p>
              </div>
            ) : (
              data.rewards.map((rw) => {
                const badge = REWARD_STATUS_MAP[rw.status] || REWARD_STATUS_MAP.pending;
                return (
                  <div
                    key={rw.id}
                    className="rounded-2xl bg-[#071124] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-white font-mono">
                          #{rw.orderNumber}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        شراء {rw.orderUsdtFormatted} USDT · التراكمي: {rw.cumulativeUsdtAfterFormatted}{' '}
                        USDT
                      </p>
                      <p className="text-[10px] text-slate-500">{formatTripoliDateTime(rw.createdAt)}</p>
                    </div>

                    <div className="text-left">
                      <div className="text-sm font-extrabold text-[#10F5A6] tabular-nums">
                        +${rw.rewardUsd}
                      </div>
                      {rw.lydFormatted && (
                        <div className="text-[11px] text-slate-300 tabular-nums">
                          {rw.lydFormatted} د.ل
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </>
        )}

        {activeTab === 'ledger' && (
          <>
            {data.ledger.length === 0 ? (
              <div className="text-center py-8 space-y-2">
                <History className="w-8 h-8 text-slate-500 mx-auto" />
                <p className="text-sm font-bold text-white">السجل المالي للإحالات فارغ</p>
                <p className="text-xs text-slate-400">
                  يتم توثيق كافة قيود المكافآت والاعتمادات والتحويلات بشكل دائم هنا.
                </p>
              </div>
            ) : (
              data.ledger.map((l) => (
                <div
                  key={l.id}
                  className="rounded-2xl bg-[#071124] border border-white/10 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-bold text-white leading-snug">{l.description}</p>
                    <p className="text-[10px] text-slate-400">
                      {l.entryType} · {formatTripoliDateTime(l.createdAt)}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <div
                      className={`text-xs font-extrabold font-mono tabular-nums ${
                        l.amountUsdCents >= 0 ? 'text-[#10F5A6]' : 'text-sky-300'
                      }`}
                    >
                      {l.amountUsdCents >= 0 ? '+' : ''}${l.amountUsdFormatted}
                    </div>
                    {l.amountLydFormatted && (
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        {l.amountLydFormatted} د.ل
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
}
