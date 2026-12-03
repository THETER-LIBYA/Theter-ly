'use client';

import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Eye,
  FileCheck2,
  Loader2,
  Wallet,
} from 'lucide-react';
import { formatTripoliDateTime } from '@/lib/format';
import type { EnrichedWalletTopupRequest, WalletTopupStatus } from '@/lib/types';
import { AdminDocumentViewerModal, type ViewerDocument } from './AdminDocumentViewerModal';

const STATUS_OPTS: Array<{ value: WalletTopupStatus; label: string }> = [
  { value: 'pending_review', label: 'قيد المراجعة' },
  { value: 'under_review', label: 'تحت التدقيق' },
  { value: 'needs_edit', label: 'يتطلب تعديل' },
  { value: 'completed', label: 'مكتمل (شحن الرصيد)' },
  { value: 'rejected', label: 'مرفوض' },
];

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  onepay: 'ون باي (OnePay)',
  lypay: 'لي باي (LYPay)',
  bank_transfer: 'تحويل مصرفي مباشر',
};

export function AdminWalletTopupsTab({
  topups,
  stats,
  initialTopupId,
  onReload,
}: {
  topups: EnrichedWalletTopupRequest[];
  stats?: {
    pendingTopupsCount: number;
    completedTopupsTotalLyd: number;
    totalUserBalancesLyd: number;
  };
  initialTopupId?: string;
  onReload: () => void;
}) {
  const [filterStatus, setFilterStatus] = useState<'all' | WalletTopupStatus>('all');
  const [selectedId, setSelectedId] = useState<string>(initialTopupId || topups[0]?.id || '');
  const [prevInitialId, setPrevInitialId] = useState<string | undefined>(initialTopupId);
  const [feedback, setFeedback] = useState('');

  if (initialTopupId !== prevInitialId) {
    setPrevInitialId(initialTopupId);
    if (initialTopupId) {
      setSelectedId(initialTopupId);
      setFilterStatus('all');
      setFeedback('');
    }
  }

  const filtered = topups.filter((t) =>
    filterStatus === 'all' ? true : t.status === filterStatus
  );
  const effectiveId = selectedId || initialTopupId || '';
  const selected = topups.find((t) => t.id === effectiveId) || filtered[0] || null;

  return (
    <div className="space-y-4">
      {/* Top Wallet KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-[#081226] border border-white/10 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">طلبات شحن بانتظار المراجعة</div>
            <div className="text-2xl font-extrabold text-amber-300 tabular-nums mt-0.5">
              {stats?.pendingTopupsCount ?? 0}
            </div>
          </div>
          <Coins className="w-7 h-7 text-amber-300/80" />
        </div>
        <div className="rounded-2xl bg-[#081226] border border-white/10 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">إجمالي الشحنات المعتمدة</div>
            <div className="text-2xl font-extrabold text-[#10F5A6] tabular-nums mt-0.5">
              {Number(stats?.completedTopupsTotalLyd ?? 0).toFixed(2)} د.ل
            </div>
          </div>
          <CheckCircle2 className="w-7 h-7 text-[#10F5A6]/80" />
        </div>
        <div className="rounded-2xl bg-[#081226] border border-white/10 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">إجمالي أرصدة العملاء الحالية</div>
            <div className="text-2xl font-extrabold text-sky-300 tabular-nums mt-0.5">
              {Number(stats?.totalUserBalancesLyd ?? 0).toFixed(2)} د.ل
            </div>
          </div>
          <Wallet className="w-7 h-7 text-sky-300/80" />
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm sm:text-base font-extrabold text-white">
          مراجعة طلبات شحن المحافظ ({filtered.length})
        </h2>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'all' | WalletTopupStatus)}
          className="rounded-xl bg-[#081226] border border-white/15 px-3 py-2 text-xs text-white"
        >
          <option value="all">جميع الحالات</option>
          {STATUS_OPTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Top-ups List */}
        <div className="lg:col-span-5 space-y-2 max-h-[680px] overflow-y-auto pl-1">
          {filtered.length === 0 ? (
            <div className="rounded-2xl bg-[#081226] border border-white/10 p-6 text-center text-xs text-slate-400">
              لا توجد طلبات شحن محفظة مطابقة حالياً.
            </div>
          ) : (
            filtered.map((t) => {
              const statusLabel = STATUS_OPTS.find((s) => s.value === t.status)?.label || t.status;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(t.id);
                    setFeedback('');
                  }}
                  className={`w-full text-right rounded-2xl p-3.5 border transition flex items-center justify-between gap-3 cursor-pointer ${
                    selected?.id === t.id
                      ? 'bg-emerald-500/10 border-[#10F5A6]'
                      : 'bg-[#081226] border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-sky-500/15 text-sky-300 uppercase">
                        {t.payment_method}
                      </span>
                      <span className="font-mono text-slate-200">#{t.request_number}</span>
                      <span className="text-[10px] text-slate-400 font-normal">{statusLabel}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {t.user?.full_name || t.sender_name} · <span dir="ltr">+{t.user?.phone || '—'}</span>
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <div className="text-xs font-extrabold text-[#10F5A6] tabular-nums">
                      +{Number(t.amount_lyd).toFixed(3)} د.ل
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      {formatTripoliDateTime(t.created_at)}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Review Panel */}
        <div className="lg:col-span-7">
          {selected ? (
            <TopupReviewPanel
              key={`${selected.id}:${selected.updated_at}`}
              topup={selected}
              feedback={feedback}
              setFeedback={setFeedback}
              onReload={onReload}
            />
          ) : (
            <div className="rounded-2xl bg-[#081226] border border-white/10 p-6 text-center text-xs text-slate-400">
              اختر طلب شحن من القائمة لمراجعته وشحن رصيد العميل.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CopyableTopupValue({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };
  return (
    <div className="rounded-xl bg-[#040B1A] border border-white/10 p-3 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400">{label}</span>
        <button
          type="button"
          onClick={copy}
          className="text-[10px] text-sky-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-[#10F5A6]" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
        </button>
      </div>
      <div dir={mono ? 'ltr' : undefined} className={`text-xs font-bold break-all ${mono ? 'font-mono text-left' : ''} text-white`}>
        {value}
      </div>
    </div>
  );
}

function TopupReviewPanel({
  topup,
  feedback,
  setFeedback,
  onReload,
}: {
  topup: EnrichedWalletTopupRequest;
  feedback: string;
  setFeedback: (msg: string) => void;
  onReload: () => void;
}) {
  const [nextStatus, setNextStatus] = useState<WalletTopupStatus>(topup.status);
  const [adminNotes, setAdminNotes] = useState(topup.admin_notes || '');
  const [saving, setSaving] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);

  const docs: ViewerDocument[] = topup.receipt_url
    ? [
        {
          title: `إيصال شحن المحفظة #${topup.request_number}`,
          subtitle: `${topup.sender_name} · ${topup.transfer_reference}`,
          url: topup.receipt_url,
        },
      ]
    : [];

  const isPdf = topup.receipt_url?.toLowerCase().split('?')[0].endsWith('.pdf');

  const submitReview = async (targetStatus: WalletTopupStatus) => {
    setSaving(true);
    setFeedback('');
    try {
      const res = await fetch(`/api/admin/wallet/topups/${topup.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: targetStatus,
          adminNotes,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        newlyCredited?: boolean;
        balanceAfterLyd?: number;
        error?: string;
      };
      if (!res.ok) {
        setFeedback(data.error || 'تعذر حفظ تحديث طلب الشحن');
        return;
      }
      setFeedback(
        data.newlyCredited
          ? `تم اعتماد الشحن وإضافة ${Number(topup.amount_lyd).toFixed(3)} د.ل لمحفظة العميل بنجاح (الرصيد الآن: ${Number(data.balanceAfterLyd ?? 0).toFixed(3)} د.ل).`
          : 'تم تحديث حالة طلب شحن المحفظة وإشعار العميل بنجاح.'
      );
      onReload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="rounded-2xl bg-[#081226] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-sky-500/15 text-sky-300">
                شحن محفظة LYD
              </span>
              <h3 className="text-sm sm:text-base font-extrabold text-white font-mono">
                #{topup.request_number}
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              {topup.user?.full_name || topup.sender_name} ·{' '}
              <span dir="ltr" className="font-mono text-slate-300">
                +{topup.user?.phone || '—'}
              </span>{' '}
              · {formatTripoliDateTime(topup.created_at)}
            </p>
          </div>

          <div className="rounded-xl bg-[#040B1A] border border-[#10F5A6]/30 px-3.5 py-2 text-left">
            <div className="text-base font-extrabold text-[#10F5A6] tabular-nums">
              +{Number(topup.amount_lyd).toFixed(3)} د.ل
            </div>
            {topup.credited_at && (
              <div className="text-[10px] text-emerald-300 font-bold">
                مضاف للرصيد ✓
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-[#040B1A] border border-white/10 p-3 space-y-0.5">
            <div className="text-[11px] text-slate-400">وسيلة الدفع</div>
            <div className="font-bold text-white">
              {PAYMENT_METHOD_LABELS[topup.payment_method] || topup.payment_method}
            </div>
          </div>

          {topup.bank_account && (
            <div className="rounded-xl bg-[#040B1A] border border-white/10 p-3 space-y-0.5">
              <div className="text-[11px] text-slate-400">الحساب المستقبِل بالمنصة</div>
              <div className="font-bold text-sky-300">
                {topup.bank_account.bank_name} ({topup.bank_account.account_number})
              </div>
            </div>
          )}

          <div className="rounded-xl bg-[#040B1A] border border-white/10 p-3 space-y-0.5">
            <div className="text-[11px] text-slate-400">اسم المحوّل</div>
            <div className="font-bold text-white">{topup.sender_name}</div>
          </div>

          <div className="rounded-xl bg-[#040B1A] border border-white/10 p-3 space-y-0.5">
            <div className="text-[11px] text-slate-400">المصرف المرسِل</div>
            <div className="font-bold text-white">{topup.sender_bank}</div>
          </div>

          <div className="sm:col-span-2">
            <CopyableTopupValue label="رقم مرجع التحويل" value={topup.transfer_reference} mono />
          </div>
        </div>

        {topup.receipt_url && (
          <div className="rounded-2xl bg-[#040B1A] border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {!isPdf ? (
                <button
                  type="button"
                  onClick={() => setViewerOpen(true)}
                  className="w-16 h-16 rounded-xl overflow-hidden border border-white/15 bg-[#081226] shrink-0 cursor-pointer"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={topup.receipt_url}
                    alt="إيصال شحن المحفظة"
                    className="w-full h-full object-cover"
                  />
                </button>
              ) : (
                <div className="w-14 h-14 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
                  <FileCheck2 className="w-6 h-6" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white">إيصال شحن المحفظة المرفق</div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  افحص الإيصال للتأكد من تطابق المبلغ ({Number(topup.amount_lyd).toFixed(3)} د.ل) والمرجع قبل شحن المحفظة.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setViewerOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-300 font-bold text-xs inline-flex items-center justify-center gap-1.5 transition shrink-0 cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              <span>معاينة الإيصال</span>
            </button>
          </div>
        )}

        {feedback && (
          <div className="rounded-xl bg-emerald-500/15 border border-[#10F5A6]/35 p-3 text-xs text-[#10F5A6] flex items-center gap-2 font-bold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        <div>
          <label className="block text-xs text-slate-300 mb-1">
            ملاحظات إدارية للعميل (تظهر عند طلب التعديل أو الرفض)
          </label>
          <textarea
            rows={2}
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            className="w-full rounded-xl bg-[#040B1A] border border-white/15 px-3 py-2 text-xs text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-300 mb-1">تحديث الحالة</label>
            <select
              value={nextStatus}
              disabled={topup.status === 'completed'}
              onChange={(e) => setNextStatus(e.target.value as WalletTopupStatus)}
              className="w-full rounded-xl bg-[#040B1A] border border-white/15 px-3 py-2.5 text-xs text-white disabled:opacity-60"
            >
              {STATUS_OPTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={saving || topup.status === 'completed'}
            onClick={() => void submitReview(nextStatus)}
            className="py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'جاري الحفظ...' : 'حفظ الحالة المختارة'}
          </button>
        </div>

        {topup.status !== 'completed' && topup.status !== 'rejected' && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              disabled={saving}
              onClick={() => void submitReview('completed')}
              className="flex-1 min-w-[200px] py-3 px-4 rounded-xl bg-[#10F5A6] hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>اعتماد وشحن محفظة العميل (+{Number(topup.amount_lyd).toFixed(3)} د.ل)</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void submitReview('rejected')}
              className="px-4 py-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-rose-300 font-extrabold text-xs cursor-pointer"
            >
              رفض الطلب
            </button>
          </div>
        )}
      </div>

      <AdminDocumentViewerModal
        documents={docs}
        initialIndex={0}
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
      />
    </>
  );
}
