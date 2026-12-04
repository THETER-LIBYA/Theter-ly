'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Gift,
  History,
  Loader2,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Users,
  XCircle,
} from 'lucide-react';
import { formatTripoliDateTime } from '@/lib/format';
import { formatUsdFromCents } from '@/lib/referral-math';
import type { ReferralAuditLog, ReferralSettings } from '@/lib/types';

export interface EnrichedAdminAttribution {
  id: string;
  referrer_user_id: string;
  referred_user_id: string;
  referral_code: string;
  status: string;
  cumulative_eligible_micro_usdt: number;
  cumulative_rewarded_cents: number;
  cumulative_usdt_formatted: string;
  cumulative_rewarded_usd: string;
  is_suspicious: boolean;
  suspicious_reasons: string[];
  signup_ip: string | null;
  referrer_name: string;
  referrer_phone: string;
  referred_name: string;
  referred_phone: string;
  referred_kyc_status: string;
  created_at: string;
}

export interface EnrichedAdminReferralReward {
  id: string;
  attribution_id: string;
  referrer_user_id: string;
  referred_user_id: string;
  order_id: string;
  order_number: string;
  order_usdt_formatted: string;
  cumulative_usdt_after_formatted: string;
  reward_cents: number;
  reward_usd: string;
  status: string;
  exchange_rate_applied: number | null;
  lyd_formatted: string | null;
  referrer_name: string;
  referrer_phone: string;
  referred_name: string;
  referred_phone: string;
  referred_kyc_status: string;
  admin_note: string | null;
  created_at: string;
}

export interface EnrichedAdminReferralLedger {
  id: string;
  referrer_user_id: string;
  entry_type: string;
  amount_usd_cents: number;
  amount_usd_formatted: string;
  exchange_rate_applied: number | null;
  amount_lyd_formatted: string | null;
  balance_after_approved_cents: number;
  referrer_name: string;
  referrer_phone: string;
  referred_name: string | null;
  description: string;
  created_at: string;
}

export interface AdminReferralsDataPayload {
  settings: ReferralSettings;
  currentUsdLydRate: number;
  campaignStats: {
    totalAttributions: number;
    qualifiedCount: number;
    pendingKycCount: number;
    suspiciousCount: number;
    totalEligibleUsdtFormatted: string;
    pendingRewardsCount: number;
    pendingCents: number;
    pendingUsd: string;
    approvedCents: number;
    approvedUsd: string;
    paidCents: number;
    paidUsd: string;
    reversedCents: number;
    reversedUsd: string;
  };
  attributions: EnrichedAdminAttribution[];
  rewards: EnrichedAdminReferralReward[];
  ledger: EnrichedAdminReferralLedger[];
  auditLogs: ReferralAuditLog[];
}

export function AdminReferralsTab({
  data,
  onReload,
}: {
  data: AdminReferralsDataPayload | null;
  onReload: () => void;
}) {
  const [subTab, setSubTab] = useState<'rewards' | 'attributions' | 'ledger' | 'settings' | 'audit'>(
    'rewards'
  );
  const [rewardFilter, setRewardFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Reason modal state
  const [reasonModal, setReasonModal] = useState<{
    title: string;
    action: 'reject_reward' | 'reverse_reward' | 'resolve_attribution';
    targetId: string;
    decision?: 'clear_to_qualified' | 'reject';
  } | null>(null);
  const [reasonInput, setReasonInput] = useState('');

  // Settings form state
  const [isEnabled, setIsEnabled] = useState(data?.settings.is_enabled ?? true);
  const [requireKyc, setRequireKyc] = useState(data?.settings.require_kyc_verified ?? true);
  const [autoApprove, setAutoApprove] = useState(data?.settings.auto_approve_rewards ?? false);
  const [rewardCents, setRewardCents] = useState(String(data?.settings.reward_cents ?? 10));
  const [qualifyingUsdt, setQualifyingUsdt] = useState(String(data?.settings.qualifying_usdt ?? 25));
  const [minWithdrawalCents, setMinWithdrawalCents] = useState(
    String(data?.settings.min_withdrawal_cents ?? 500)
  );
  const [maxRewardPerUserCents, setMaxRewardPerUserCents] = useState(
    data?.settings.max_reward_per_user_cents ? String(data.settings.max_reward_per_user_cents) : ''
  );

  // Manual Balance Adjustment
  const [adjReferrerId, setAdjReferrerId] = useState('');
  const [adjCents, setAdjCents] = useState('');
  const [adjReason, setAdjReason] = useState('');

  if (!data) {
    return (
      <div className="rounded-2xl bg-[#081226] border border-white/10 p-8 text-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#0D8BFF] mx-auto" />
      </div>
    );
  }

  const runAction = async (payload: Record<string, unknown>, idKey: string, okText: string) => {
    setBusyId(idKey);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/referrals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setMsg({ type: 'err', text: json.error || 'تعذر تنفيذ العملية' });
        return false;
      }
      setMsg({ type: 'ok', text: okText });
      onReload();
      return true;
    } catch {
      setMsg({ type: 'err', text: 'حدث خطأ أثناء الاتصال بالخادم' });
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(
      {
        action: 'update_settings',
        is_enabled: isEnabled,
        require_kyc_verified: requireKyc,
        auto_approve_rewards: autoApprove,
        reward_cents: Number(rewardCents),
        qualifying_usdt: Number(qualifyingUsdt),
        min_withdrawal_cents: Number(minWithdrawalCents),
        max_reward_per_user_cents: maxRewardPerUserCents.trim()
          ? Number(maxRewardPerUserCents)
          : null,
      },
      'settings',
      'تم حفظ إعدادات برنامج الإحالات بنجاح.'
    );
  };

  const handleConfirmReasonAction = async () => {
    if (!reasonModal) return;
    const ok = await runAction(
      reasonModal.action === 'resolve_attribution'
        ? {
            action: 'resolve_attribution',
            attributionId: reasonModal.targetId,
            decision: reasonModal.decision,
            reason: reasonInput,
          }
        : {
            action: reasonModal.action,
            rewardId: reasonModal.targetId,
            reason: reasonInput,
          },
      reasonModal.targetId,
      'تم تنفيذ القرار الإداري وتوثيقه في سجل التدقيق.'
    );
    if (ok) {
      setReasonModal(null);
      setReasonInput('');
    }
  };

  const handleManualAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(
      {
        action: 'adjust_balance',
        referrerUserId: adjReferrerId,
        amountUsdCents: Number(adjCents),
        reason: adjReason,
      },
      'adjust',
      'تم تسجيل التعديل المالي في السجل غير القابل للتعديل.'
    );
    setAdjCents('');
    setAdjReason('');
  };

  const uniqueReferrers = Array.from(
    new Map(
      data.attributions.map((a) => [
        a.referrer_user_id,
        { id: a.referrer_user_id, name: a.referrer_name, phone: a.referrer_phone },
      ])
    ).values()
  );

  const filteredRewards = data.rewards.filter((r) =>
    rewardFilter === 'all' ? true : r.status === rewardFilter
  );

  return (
    <div className="space-y-4">
      {/* Header + CSV Export */}
      <div className="rounded-2xl bg-[#081226] border border-white/10 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-white flex items-center gap-2">
            <Gift className="w-5 h-5 text-[#10F5A6]" />
            <span>إدارة برنامج الإحالات والمكافآت (Viral Profit Engine)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            القاعدة الحالية: ${formatUsdFromCents(data.settings.reward_cents)} لكل{' '}
            {data.settings.qualifying_usdt} USDT شراء مكتمل · شرط التوثيق (KYC):{' '}
            <strong className={data.settings.require_kyc_verified ? 'text-[#10F5A6]' : 'text-amber-300'}>
              {data.settings.require_kyc_verified ? 'إلزامي' : 'اختياري'}
            </strong>
          </p>
        </div>

        <a
          href="/api/admin/referrals?format=csv"
          className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-[#10F5A6]/40 text-[#10F5A6] text-xs font-extrabold inline-flex items-center gap-1.5 hover:bg-emerald-500/25 transition"
        >
          <Download className="w-4 h-4" />
          <span>تصدير تقرير CSV</span>
        </a>
      </div>

      {/* Campaign KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
        <div className="rounded-2xl bg-[#081226] border border-white/10 p-3.5">
          <div className="text-slate-400">إجمالي الإحالات</div>
          <div className="text-xl font-extrabold text-white mt-1 tabular-nums">
            {data.campaignStats.totalAttributions}
          </div>
          <div className="text-[11px] text-[#10F5A6] mt-0.5">
            موثّقة: {data.campaignStats.qualifiedCount} · غير موثّقة:{' '}
            {data.campaignStats.pendingKycCount}
          </div>
        </div>

        <div className="rounded-2xl bg-[#081226] border border-white/10 p-3.5">
          <div className="text-slate-400">حجم الشراء المؤهل</div>
          <div className="text-xl font-extrabold text-white mt-1 tabular-nums">
            {data.campaignStats.totalEligibleUsdtFormatted}{' '}
            <span className="text-xs text-[#10F5A6]">USDT</span>
          </div>
        </div>

        <div className="rounded-2xl bg-[#081226] border border-amber-400/25 p-3.5">
          <div className="text-amber-300">مكافآت معلقة</div>
          <div className="text-xl font-extrabold text-amber-300 mt-1 tabular-nums">
            ${data.campaignStats.pendingUsd}
          </div>
          <div className="text-[11px] text-slate-400">
            عدد العمليات: {data.campaignStats.pendingRewardsCount}
          </div>
        </div>

        <div className="rounded-2xl bg-[#081226] border border-[#10F5A6]/25 p-3.5">
          <div className="text-[#10F5A6]">معتمدة / مدفوعة</div>
          <div className="text-xl font-extrabold text-[#10F5A6] mt-1 tabular-nums">
            ${data.campaignStats.approvedUsd} / ${data.campaignStats.paidUsd}
          </div>
          <div className="text-[11px] text-slate-400">معتمدة للتحويل / محوّلة</div>
        </div>

        <div className="rounded-2xl bg-[#081226] border border-rose-400/25 p-3.5">
          <div className="text-rose-300">إحالات مشبوهة / معكوسة</div>
          <div className="text-xl font-extrabold text-rose-300 mt-1 tabular-nums">
            {data.campaignStats.suspiciousCount} · ${data.campaignStats.reversedUsd}
          </div>
        </div>
      </div>

      {msg && (
        <div
          className={`rounded-xl p-3 text-xs font-bold border ${
            msg.type === 'ok'
              ? 'bg-emerald-500/15 border-[#10F5A6]/40 text-[#10F5A6]'
              : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          {
            id: 'rewards' as const,
            label: `المكافآت والطلبات (${data.rewards.length})`,
            icon: Gift,
          },
          {
            id: 'attributions' as const,
            label: `العملاء والمشبوهة (${data.attributions.length})`,
            icon: Users,
          },
          { id: 'ledger' as const, label: `السجل المالي والتعديل`, icon: History },
          { id: 'settings' as const, label: `إعدادات البرنامج`, icon: Sliders },
          { id: 'audit' as const, label: `سجل التدقيق (${data.auditLogs.length})`, icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                active
                  ? 'bg-[#0D8BFF]/20 border-[#0D8BFF]/50 text-white'
                  : 'bg-[#081226] border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Rewards Management */}
      {subTab === 'rewards' && (
        <div className="rounded-2xl bg-[#081226] border border-white/10 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {['all', 'pending', 'approved', 'paid', 'reversed', 'rejected'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setRewardFilter(st)}
                className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                  rewardFilter === st
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-[#040B1A] border-white/10 text-slate-400'
                }`}
              >
                {st === 'all' ? 'الكل' : st}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto">
            {filteredRewards.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">لا توجد مكافآت مطابقة.</p>
            ) : (
              filteredRewards.map((rw) => (
                <div
                  key={rw.id}
                  className="rounded-xl bg-[#040B1A] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-white">#{rw.order_number}</span>
                      <span className="px-2 py-0.5 rounded bg-white/5 text-sky-300 font-bold">
                        {rw.status}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          rw.referred_kyc_status === 'verified'
                            ? 'bg-emerald-500/15 text-[#10F5A6]'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        KYC: {rw.referred_kyc_status}
                      </span>
                    </div>
                    <p className="text-slate-300">
                      المحيل: <strong className="text-white">{rw.referrer_name}</strong> ({rw.referrer_phone}) ← العميل:{' '}
                      <strong className="text-white">{rw.referred_name}</strong> ({rw.referred_phone})
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      كمية الطلب: {rw.order_usdt_formatted} USDT · التراكمي: {rw.cumulative_usdt_after_formatted} USDT ·{' '}
                      {formatTripoliDateTime(rw.created_at)}
                    </p>
                    {rw.admin_note && <p className="text-[11px] text-slate-300">ملاحظة: {rw.admin_note}</p>}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="text-left ml-2">
                      <div className="text-sm font-extrabold text-[#10F5A6] tabular-nums">
                        ${rw.reward_usd}
                      </div>
                      {rw.lyd_formatted && (
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {rw.lyd_formatted} د.ل
                        </div>
                      )}
                    </div>

                    {rw.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === rw.id}
                          onClick={() =>
                            void runAction(
                              { action: 'approve_reward', rewardId: rw.id },
                              rw.id,
                              'تم اعتماد المكافأة وتثبيت سعر الصرف.'
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#10F5A6] text-slate-950 font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>اعتماد</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReasonInput('');
                            setReasonModal({
                              title: `رفض المكافأة #${rw.order_number}`,
                              action: 'reject_reward',
                              targetId: rw.id,
                            });
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/35 text-rose-300 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>رفض</span>
                        </button>
                      </>
                    )}

                    {(rw.status === 'approved' || rw.status === 'paid') && (
                      <button
                        type="button"
                        onClick={() => {
                          setReasonInput('');
                          setReasonModal({
                            title: `عكس المكافأة #${rw.order_number}`,
                            action: 'reverse_reward',
                            targetId: rw.id,
                          });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/35 text-amber-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>عكس (Reverse)</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Attributions & Fraud Review */}
      {subTab === 'attributions' && (
        <div className="rounded-2xl bg-[#081226] border border-white/10 p-4 space-y-2.5 max-h-[560px] overflow-y-auto text-xs">
          {data.attributions.length === 0 ? (
            <p className="text-slate-400 text-center py-6">لا توجد إحالات مسجلة بعد.</p>
          ) : (
            data.attributions.map((attr) => (
              <div
                key={attr.id}
                className={`rounded-xl bg-[#040B1A] border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                  attr.is_suspicious || attr.status === 'flagged'
                    ? 'border-amber-400/40'
                    : 'border-white/10'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#10F5A6]">{attr.referral_code}</span>
                    <span className="px-2 py-0.5 rounded bg-white/5 text-slate-200 font-bold">
                      {attr.status}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-bold ${
                        attr.referred_kyc_status === 'verified'
                          ? 'bg-emerald-500/15 text-[#10F5A6]'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      KYC المحال: {attr.referred_kyc_status}
                    </span>
                    {attr.is_suspicious && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold inline-flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3" />
                        <span>مشبوه: {attr.suspicious_reasons.join(', ')}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-slate-300">
                    المحيل: <strong className="text-white">{attr.referrer_name}</strong> ({attr.referrer_phone}) ← العميل:{' '}
                    <strong className="text-white">{attr.referred_name}</strong> ({attr.referred_phone})
                  </p>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    التراكمي: {attr.cumulative_usdt_formatted} USDT · الأرباح المحسوبة: $
                    {attr.cumulative_rewarded_usd} · IP: {attr.signup_ip || '—'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {(attr.is_suspicious || attr.status === 'flagged') && (
                    <button
                      type="button"
                      onClick={() => {
                        setReasonInput('');
                        setReasonModal({
                          title: `تبرئة وتأهيل الإحالة (${attr.referred_name})`,
                          action: 'resolve_attribution',
                          targetId: attr.id,
                          decision: 'clear_to_qualified',
                        });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-[#10F5A6]/40 text-[#10F5A6] font-bold cursor-pointer"
                    >
                      إزالة الاشتباه
                    </button>
                  )}
                  {attr.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => {
                        setReasonInput('');
                        setReasonModal({
                          title: `تعطيل / رفض الإحالة (${attr.referred_name})`,
                          action: 'resolve_attribution',
                          targetId: attr.id,
                          decision: 'reject',
                        });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-300 font-bold cursor-pointer"
                    >
                      رفض الإحالة
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Ledger & Manual Adjustment */}
      {subTab === 'ledger' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-2xl bg-[#081226] border border-white/10 p-4 space-y-2.5 max-h-[520px] overflow-y-auto text-xs">
            <h3 className="text-sm font-extrabold text-white pb-1">
              السجل المالي للإحالات (Immutable Referral Ledger)
            </h3>
            {data.ledger.length === 0 ? (
              <p className="text-slate-400 py-4">لا توجد قيود مسجلة بعد.</p>
            ) : (
              data.ledger.map((l) => (
                <div
                  key={l.id}
                  className="rounded-xl bg-[#040B1A] border border-white/10 p-3 flex items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-white">{l.description}</p>
                    <p className="text-[11px] text-slate-400">
                      {l.referrer_name} · {l.entry_type} · {formatTripoliDateTime(l.created_at)}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <div
                      className={`font-mono font-extrabold ${
                        l.amount_usd_cents >= 0 ? 'text-[#10F5A6]' : 'text-rose-300'
                      }`}
                    >
                      {l.amount_usd_cents >= 0 ? '+' : ''}${l.amount_usd_formatted}
                    </div>
                    {l.amount_lyd_formatted && (
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        {l.amount_lyd_formatted} د.ل
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => void handleManualAdjustment(e)}
            className="rounded-2xl bg-[#081226] border border-white/10 p-4 space-y-3 text-xs h-fit"
          >
            <h3 className="text-sm font-extrabold text-white">تعديل رصيد إداري (Adjustment)</h3>
            <p className="text-[11px] text-slate-400">
              يضيف أو يخصم بالسنت (مثال: 100 = +1.00$، -100 = -1.00$) مع توثيق السبب إلزامياً.
            </p>
            <div>
              <label className="block text-slate-300 font-bold mb-1">المحيل</label>
              <select
                required
                value={adjReferrerId}
                onChange={(e) => setAdjReferrerId(e.target.value)}
                className="w-full rounded-xl bg-[#040B1A] border border-white/15 px-3 py-2 text-white"
              >
                <option value="">اختر المحيل...</option>
                {uniqueReferrers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.phone})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-300 font-bold mb-1">المبلغ بالسنت (USD Cents)</label>
              <input
                type="number"
                required
                value={adjCents}
                onChange={(e) => setAdjCents(e.target.value)}
                placeholder="مثال: 100 أو -50"
                className="w-full rounded-xl bg-[#040B1A] border border-white/15 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-bold mb-1">السبب (إلزامي)</label>
              <textarea
                required
                rows={2}
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="اكتب سبب التعديل الإداري..."
                className="w-full rounded-xl bg-[#040B1A] border border-white/15 px-3 py-2 text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busyId === 'adjust'}
              className="w-full py-2.5 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold cursor-pointer disabled:opacity-50"
            >
              {busyId === 'adjust' ? 'جاري التنفيذ...' : 'تنفيذ التعديل'}
            </button>
          </form>
        </div>
      )}

      {/* Settings */}
      {subTab === 'settings' && (
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="rounded-2xl bg-[#081226] border border-white/10 p-5 space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="rounded-xl bg-[#040B1A] border border-white/10 p-3 flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-bold text-white">تفعيل برنامج الإحالات</span>
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#10F5A6]"
              />
            </label>

            <label className="rounded-xl bg-[#040B1A] border border-white/10 p-3 flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-bold text-white">اشتراط توثيق المحال (KYC Verified)</span>
              <input
                type="checkbox"
                checked={requireKyc}
                onChange={(e) => setRequireKyc(e.target.checked)}
                className="w-4 h-4 accent-[#10F5A6]"
              />
            </label>

            <label className="rounded-xl bg-[#040B1A] border border-white/10 p-3 flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-bold text-white">اعتماد المكافآت تلقائياً (غير المشبوهة)</span>
              <input
                type="checkbox"
                checked={autoApprove}
                onChange={(e) => setAutoApprove(e.target.checked)}
                className="w-4 h-4 accent-[#10F5A6]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-slate-300 font-bold mb-1">حجم الشراء المؤهل (USDT)</label>
              <input
                type="number"
                min={1}
                step="1"
                value={qualifyingUsdt}
                onChange={(e) => setQualifyingUsdt(e.target.value)}
                className="w-full rounded-xl bg-[#040B1A] border border-white/15 px-3 py-2 text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">المكافأة بالسنت (USD Cents)</label>
              <input
                type="number"
                min={0}
                step="1"
                value={rewardCents}
                onChange={(e) => setRewardCents(e.target.value)}
                className="w-full rounded-xl bg-[#040B1A] border border-white/15 px-3 py-2 text-white font-mono"
              />
              <span className="text-[10px] text-slate-400">10 = $0.10</span>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">الحد الأدنى للسحب (سنت)</label>
              <input
                type="number"
                min={0}
                step="1"
                value={minWithdrawalCents}
                onChange={(e) => setMinWithdrawalCents(e.target.value)}
                className="w-full rounded-xl bg-[#040B1A] border border-white/15 px-3 py-2 text-white font-mono"
              />
              <span className="text-[10px] text-slate-400">500 = $5.00</span>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">الحد الأقصى لكل محيل (سنت)</label>
              <input
                type="number"
                min={0}
                step="1"
                value={maxRewardPerUserCents}
                onChange={(e) => setMaxRewardPerUserCents(e.target.value)}
                placeholder="فارغ = غير محدود"
                className="w-full rounded-xl bg-[#040B1A] border border-white/15 px-3 py-2 text-white font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busyId === 'settings'}
            className="px-5 py-2.5 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{busyId === 'settings' ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
          </button>
        </form>
      )}

      {/* Audit Logs */}
      {subTab === 'audit' && (
        <div className="rounded-2xl bg-[#081226] border border-white/10 p-4 space-y-2 max-h-[520px] overflow-y-auto text-xs">
          {data.auditLogs.length === 0 ? (
            <p className="text-slate-400 text-center py-6">لا توجد سجلات تدقيق إحالات بعد.</p>
          ) : (
            data.auditLogs.map((log) => (
              <div key={log.id} className="rounded-xl bg-[#040B1A] border border-white/10 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sky-300">{log.action}</span>
                  <span className="text-[10px] text-slate-400">{formatTripoliDateTime(log.created_at)}</span>
                </div>
                <p className="text-slate-300 mt-1">
                  {log.actor_role} · {log.target_type} ({log.target_id.slice(0, 10)})
                  {log.reason ? ` — السبب: ${log.reason}` : ''}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Reason Modal */}
      {reasonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#071124] border border-sky-400/35 p-5 space-y-4">
            <div className="flex items-center gap-2 text-amber-300">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-sm font-extrabold text-white">{reasonModal.title}</h3>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                السبب الإداري (إلزامي للتوثيق في سجل التدقيق)
              </label>
              <textarea
                rows={3}
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="اكتب السبب بوضوح..."
                className="w-full rounded-xl bg-[#040B1A] border border-white/15 p-3 text-xs text-white"
              />
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setReasonModal(null)}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={reasonInput.trim().length < 3 || busyId === reasonModal.targetId}
                onClick={() => void handleConfirmReasonAction()}
                className="px-4 py-2 rounded-xl bg-[#10F5A6] text-slate-950 text-xs font-extrabold disabled:opacity-50 cursor-pointer"
              >
                تأكيد التنفيذ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
