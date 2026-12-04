'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Eye,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Search,
  Send,
  ShieldBan,
  ShieldCheck,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { formatTripoliDateParts, formatTripoliDateTime } from '@/lib/format';
import type {
  AdminSupportChatThread,
  AppNotification,
  KycStatus,
  NotificationTemplate,
  Order,
  SupportMessage,
  User,
} from '@/lib/types';
import { AdminDocumentViewerModal, type ViewerDocument } from './AdminDocumentViewerModal';

export interface NotificationRecipient {
  id: string;
  full_name: string;
  phone: string;
}

export interface EnrichedAdminUser extends User {
  ordersCount: number;
  recentOrders: Order[];
  walletBalanceLyd?: number;
  totalDepositedLyd?: number;
}

export function AdminUsersTab({
  users,
  onReload,
}: {
  users: EnrichedAdminUser[];
  onReload: () => void;
}) {
  const [query, setQuery] = useState('');
  const [msg, setMsg] = useState('');
  const [reverifyUserId, setReverifyUserId] = useState<string | null>(null);
  const [reverifyNote, setReverifyNote] = useState('');
  const [walletAdjustUserId, setWalletAdjustUserId] = useState<string | null>(null);
  const [walletAdjustAction, setWalletAdjustAction] = useState<'credit' | 'debit'>('credit');
  const [walletAdjustAmount, setWalletAdjustAmount] = useState('');
  const [walletAdjustReason, setWalletAdjustReason] = useState('');
  const [walletAdjustBusy, setWalletAdjustBusy] = useState(false);
  const [walletAdjustError, setWalletAdjustError] = useState('');
  const [viewerDocs, setViewerDocs] = useState<ViewerDocument[]>([]);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);

  const openKycModal = (u: EnrichedAdminUser, initialDoc: 'passport' | 'birth') => {
    const docs: ViewerDocument[] = [];
    const displayName =
      u.first_name && u.last_name ? `${u.first_name} ${u.last_name}` : u.full_name;
    if (u.passport_image_url) {
      docs.push({
        title: `جواز السفر — ${displayName}`,
        subtitle: `+${u.phone} · ${u.city_area || 'ليبيا'}`,
        url: u.passport_image_url,
      });
    }
    if (u.birth_cert_image_url) {
      docs.push({
        title: `شهادة الميلاد — ${displayName}`,
        subtitle: `+${u.phone} · ${u.city_area || 'ليبيا'}`,
        url: u.birth_cert_image_url,
      });
    }
    if (docs.length === 0) return;
    const idx =
      initialDoc === 'birth' && u.passport_image_url && u.birth_cert_image_url ? 1 : 0;
    setViewerDocs(docs);
    setViewerIndex(idx);
    setViewerOpen(true);
  };

  const filtered = users.filter((u) => {
    const q = query.trim();
    if (!q) return true;
    return (
      u.phone.includes(q) ||
      u.full_name.includes(q) ||
      (u.first_name || '').includes(q) ||
      (u.last_name || '').includes(q) ||
      (u.city_area || '').includes(q)
    );
  });

  const updateUserField = async (
    userId: string,
    patch: { is_banned?: boolean; kyc_status?: KycStatus; kyc_note?: string | null }
  ) => {
    setMsg('');
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, ...patch }),
    });
    if (res.ok) {
      setMsg('تم تحديث بيانات العميل وإرسال التنبيه اللازم بنجاح.');
      setReverifyUserId(null);
      setReverifyNote('');
      onReload();
    }
  };

  const submitWalletAdjust = async (userId: string) => {
    const parsedAmount = Number(walletAdjustAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setWalletAdjustError('أدخل مبلغاً صحيحاً بالدينار الليبي.');
      return;
    }
    if (!walletAdjustReason.trim()) {
      setWalletAdjustError('يرجى إدخال سبب التعديل المالي.');
      return;
    }

    setWalletAdjustBusy(true);
    setWalletAdjustError('');
    setMsg('');
    try {
      const res = await fetch('/api/admin/wallet/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          action: walletAdjustAction,
          amountLyd: parsedAmount,
          reason: walletAdjustReason.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string; balance?: { balance_lyd: number } };
      if (!res.ok) {
        setWalletAdjustError(data.error || 'تعذر تعديل رصيد المحفظة.');
        return;
      }
      setMsg(
        `تم ${walletAdjustAction === 'credit' ? 'شحن' : 'خصم'} ${parsedAmount.toFixed(3)} د.ل — الرصيد الحالي: ${Number(data.balance?.balance_lyd ?? 0).toFixed(3)} د.ل.`
      );
      setWalletAdjustUserId(null);
      setWalletAdjustAmount('');
      setWalletAdjustReason('');
      onReload();
    } catch {
      setWalletAdjustError('تعذر الاتصال بالخادم لتعديل رصيد المحفظة.');
    } finally {
      setWalletAdjustBusy(false);
    }
  };

  return (
    <div className="tl-glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-extrabold text-white">إدارة المستخدمين وتوثيق الهوية ({users.length})</h2>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث برقم الهاتف أو الاسم أو المدينة..."
            className="w-full rounded-xl bg-[#071124] border border-white/15 pr-9 pl-3 py-2 text-xs text-white"
          />
        </div>
      </div>

      {msg && <p className="text-xs text-[#10F5A6] font-semibold">{msg}</p>}

      {filtered.length === 0 ? (
        <p className="text-xs text-slate-400 text-center py-6">لا يوجد مستخدمون مطابقون لنتيجة البحث.</p>
      ) : (
        <div className="space-y-3">
          {filtered.map((u) => (
            <div
              key={u.id}
              className="rounded-2xl bg-[#071124] border border-white/10 p-4 text-xs space-y-3"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="font-bold text-white flex flex-wrap items-center gap-2">
                    <span>
                      {u.first_name && u.last_name ? `${u.first_name} ${u.last_name}` : u.full_name}
                    </span>
                    {u.is_banned && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">محظور</span>
                    )}
                    {u.terms_accepted_at && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-[#10F5A6] text-[10px] inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        <span>وافق على الشروط</span>
                      </span>
                    )}
                    {u.kyc_status === 'needs_reverification' && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
                        بانتظار إعادة التوثيق
                      </span>
                    )}
                  </div>

                  <div className="text-slate-400 tabular-nums flex flex-wrap items-center gap-2">
                    <span dir="ltr">+{u.phone}</span>
                    {u.city_area && (
                      <span className="inline-flex items-center gap-1 text-sky-300">
                        <MapPin className="w-3 h-3" />
                        <span>{u.city_area}</span>
                      </span>
                    )}
                    <span>· العمليات: {u.ordersCount}</span>
                    <span>· الحجم: {Number(u.total_volume_usdt).toFixed(2)} USDT</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/25 text-[#10F5A6] font-extrabold">
                      <Wallet className="w-3 h-3" />
                      <span>رصيد المحفظة: {Number(u.walletBalanceLyd || 0).toFixed(3)} د.ل</span>
                    </span>
                    {Number(u.totalDepositedLyd || 0) > 0 && (
                      <span className="text-slate-400">
                        · إجمالي الشحن: {Number(u.totalDepositedLyd || 0).toFixed(3)} د.ل
                      </span>
                    )}
                  </div>

                  {(u.passport_image_url || u.birth_cert_image_url) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {u.passport_image_url && (
                        <button
                          type="button"
                          onClick={() => openKycModal(u, 'passport')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 hover:bg-sky-500/25 font-semibold text-[11px] transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة جواز السفر</span>
                        </button>
                      )}
                      {u.birth_cert_image_url && (
                        <button
                          type="button"
                          onClick={() => openKycModal(u, 'birth')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-[#10F5A6] hover:bg-emerald-500/25 font-semibold text-[11px] transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة شهادة الميلاد</span>
                        </button>
                      )}
                    </div>
                  )}

                  {u.kyc_note && (
                    <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-lg px-2.5 py-1.5">
                      ملاحظة التوثيق: {u.kyc_note}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={u.kyc_status}
                    onChange={(e) => {
                      const next = e.target.value as KycStatus;
                      if (next === 'needs_reverification') {
                        setReverifyUserId(u.id);
                        setReverifyNote(u.kyc_note || '');
                      } else {
                        updateUserField(u.id, { kyc_status: next });
                      }
                    }}
                    className="rounded-lg bg-[#0B1730] border border-white/15 px-2.5 py-1.5 text-[11px] text-white"
                  >
                    <option value="unverified">غير موثق</option>
                    <option value="pending">قيد المراجعة</option>
                    <option value="verified">موثق بالكامل</option>
                    <option value="needs_reverification">مطلوب إعادة التوثيق</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      setReverifyUserId(reverifyUserId === u.id ? null : u.id);
                      setReverifyNote(u.kyc_note || '');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/30 text-amber-300 font-bold inline-flex items-center gap-1 text-[11px]"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>طلب إعادة توثيق</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setWalletAdjustUserId(walletAdjustUserId === u.id ? null : u.id);
                      setWalletAdjustError('');
                      setWalletAdjustAmount('');
                      setWalletAdjustReason('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-[#10F5A6] font-bold inline-flex items-center gap-1 text-[11px] hover:bg-emerald-500/25 transition"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>تعديل المحفظة</span>
                  </button>

                  <span className="px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-slate-300 font-semibold">
                    حساب عميل
                  </span>

                  <button
                    type="button"
                    onClick={() => updateUserField(u.id, { is_banned: !u.is_banned })}
                    className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1 ${
                      u.is_banned
                        ? 'bg-emerald-500/20 text-[#10F5A6]'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {u.is_banned ? <UserCheck className="w-3.5 h-3.5" /> : <ShieldBan className="w-3.5 h-3.5" />}
                    <span>{u.is_banned ? 'إلغاء الحظر' : 'حظر'}</span>
                  </button>
                </div>
              </div>

              {walletAdjustUserId === u.id && (
                <div className="pt-2.5 border-t border-white/10 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-xl bg-[#0B1730] border border-white/15 p-0.5">
                      <button
                        type="button"
                        onClick={() => setWalletAdjustAction('credit')}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                          walletAdjustAction === 'credit'
                            ? 'bg-emerald-500/25 text-[#10F5A6]'
                            : 'text-slate-400'
                        }`}
                      >
                        + شحن رصيد
                      </button>
                      <button
                        type="button"
                        onClick={() => setWalletAdjustAction('debit')}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                          walletAdjustAction === 'debit'
                            ? 'bg-rose-500/25 text-rose-300'
                            : 'text-slate-400'
                        }`}
                      >
                        - خصم رصيد
                      </button>
                    </div>

                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      dir="ltr"
                      value={walletAdjustAmount}
                      onChange={(e) => setWalletAdjustAmount(e.target.value)}
                      placeholder="المبلغ د.ل"
                      className="w-32 rounded-xl bg-[#0B1730] border border-white/15 px-3 py-2 text-xs text-white text-left tabular-nums"
                    />

                    <input
                      type="text"
                      value={walletAdjustReason}
                      onChange={(e) => setWalletAdjustReason(e.target.value)}
                      placeholder="سبب التعديل المالي (مثال: تسوية تحويل مصرفي مباشر)..."
                      className="flex-1 min-w-[200px] rounded-xl bg-[#0B1730] border border-white/15 px-3 py-2 text-xs text-white"
                    />

                    <button
                      type="button"
                      disabled={walletAdjustBusy}
                      onClick={() => void submitWalletAdjust(u.id)}
                      className={`px-4 py-2 rounded-xl font-extrabold text-xs inline-flex items-center gap-1.5 disabled:opacity-50 ${
                        walletAdjustAction === 'credit'
                          ? 'bg-[#10F5A6] text-slate-950'
                          : 'bg-rose-500 text-white'
                      }`}
                    >
                      {walletAdjustBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{walletAdjustAction === 'credit' ? 'تنفيذ الشحن' : 'تنفيذ الخصم'}</span>
                    </button>
                  </div>
                  {walletAdjustError && (
                    <p className="text-[11px] text-rose-300 font-semibold">{walletAdjustError}</p>
                  )}
                </div>
              )}

              {reverifyUserId === u.id && (
                <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={reverifyNote}
                    onChange={(e) => setReverifyNote(e.target.value)}
                    placeholder="اكتب سبب طلب إعادة التوثيق (مثال: صورة جواز السفر غير واضحة أو شهادة الميلاد مقطوعة)..."
                    className="flex-1 min-w-[240px] rounded-xl bg-[#0B1730] border border-amber-400/35 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateUserField(u.id, {
                        kyc_status: 'needs_reverification',
                        kyc_note:
                          reverifyNote.trim() ||
                          'يرجى إعادة رفع صور واضحة ومكتملة لجواز السفر وشهادة الميلاد.',
                      })
                    }
                    className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-xs"
                  >
                    إرسال إشعار إعادة التوثيق
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <AdminDocumentViewerModal
        documents={viewerDocs}
        initialIndex={viewerIndex}
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
      />
    </div>
  );
}

export function AdminNotificationsTab({
  recipients,
  templates,
  logs,
  onReload,
}: {
  recipients: NotificationRecipient[];
  templates: NotificationTemplate[];
  logs: AppNotification[];
  onReload: () => void;
}) {
  const [targetUserId, setTargetUserId] = useState<'all' | string>('all');
  const [type, setType] = useState<'order_updates' | 'rate_alerts' | 'promotions'>('promotions');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [actionUrl, setActionUrl] = useState('/');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState('');

  const sendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setFeedback('');
    try {
      const res = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', targetUserId, type, title, body, actionUrl }),
      });
      const data = (await res.json()) as {
        sentCount?: number;
        pushCount?: number;
        failedCount?: number;
        subscribedDevices?: number;
        lastError?: string | null;
        error?: string;
      };
      if (res.ok) {
        setTitle('');
        setBody('');
        const subInfo =
          data.subscribedDevices === 0
            ? 'لا توجد أجهزة مفعّلة للإشعارات الخارجية حالياً لدى المستلمين'
            : `تم توصيل Web Push إلى ${data.pushCount || 0} من أصل ${data.subscribedDevices} جهاز${data.lastError ? ` (ملاحظة: ${data.lastError})` : ''}`;
        setFeedback(`تم حفظ الإشعار داخل التطبيق لـ ${data.sentCount || 0} مستخدم — ${subInfo}.`);
        onReload();
      } else {
        setFeedback(data.error || 'تعذر الإرسال');
      }
    } finally {
      setSending(false);
    }
  };

  const toggleTemplate = async (tpl: NotificationTemplate, field: 'is_enabled' | 'channel_push' | 'channel_in_app') => {
    await fetch('/api/admin/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_template',
        templateKey: tpl.key,
        templatePatch: { [field]: !tpl[field] },
      }),
    });
    onReload();
  };

  const updateTemplateText = async (tpl: NotificationTemplate, title_template: string, body_template: string) => {
    await fetch('/api/admin/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_template',
        templateKey: tpl.key,
        templatePatch: { title_template, body_template },
      }),
    });
    setFeedback(`تم تحديث قالب "${tpl.name_ar}"`);
    onReload();
  };

  return (
    <div className="space-y-5">
      {feedback && <p className="text-xs text-[#10F5A6] font-bold">{feedback}</p>}

      {/* Send Broadcast / Direct */}
      <form onSubmit={sendBroadcast} className="tl-glass-card rounded-2xl p-5 space-y-3">
        <h2 className="text-base font-extrabold text-white flex items-center gap-2">
          <Send className="w-4 h-4 text-[#10F5A6]" />
          <span>إرسال إشعار فوري (داخل التطبيق + Web Push)</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <select
            value={targetUserId}
            onChange={(e) => setTargetUserId(e.target.value)}
            className="rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-white"
          >
            <option value="all">جميع المستخدمين ({recipients.length})</option>
            {recipients.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name} (+{u.phone})
              </option>
            ))}
          </select>

          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'order_updates' | 'rate_alerts' | 'promotions')}
            className="rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-white"
          >
            <option value="promotions">عروض وتنبيهات عامة</option>
            <option value="rate_alerts">تنبيهات الأسعار</option>
            <option value="order_updates">تحديثات الطلبات</option>
          </select>

          <input
            type="text"
            dir="ltr"
            value={actionUrl}
            onChange={(e) => setActionUrl(e.target.value)}
            placeholder="رابط الانتقال (مثال: /buy)"
            className="rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-white text-left"
          />
        </div>

        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="عنوان الإشعار"
          className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-xs text-white"
        />
        <textarea
          required
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="نص الإشعار..."
          className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-xs text-white"
        />
        <button
          type="submit"
          disabled={sending}
          className="px-5 py-2.5 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold text-xs"
        >
          {sending ? 'جاري الإرسال...' : 'إرسال الإشعار الآن'}
        </button>
      </form>

      {/* Notification Templates */}
      <div className="tl-glass-card rounded-2xl p-5 space-y-3">
        <h2 className="text-base font-extrabold text-white flex items-center gap-2">
          <Bell className="w-4 h-4 text-sky-400" />
          <span>قوالب الإشعارات التلقائية</span>
        </h2>
        <div className="space-y-2.5">
          {templates.map((tpl) => (
            <TemplateRow
              key={`${tpl.id}:${tpl.title_template}:${tpl.body_template}`}
              tpl={tpl}
              onToggle={toggleTemplate}
              onSaveText={updateTemplateText}
            />
          ))}
        </div>
      </div>

      {/* Send Logs */}
      <div className="tl-glass-card rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-white">سجل الإشعارات المرسلة ({logs.length})</h2>
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {logs.slice(0, 30).map((log) => {
            const recipient = recipients.find((u) => u.id === log.user_id);
            return (
              <div key={log.id} className="rounded-xl bg-[#071124] border border-white/10 p-3 text-xs flex justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-white truncate">{log.title}</p>
                  <p className="text-slate-400 truncate">{log.body}</p>
                  {recipient && (
                    <p className="text-[10px] text-sky-300 mt-0.5 truncate">
                      المستلم: {recipient.full_name} (<span dir="ltr">+{recipient.phone}</span>)
                    </p>
                  )}
                </div>
                <div className="text-left shrink-0 text-[10px] text-slate-400 tabular-nums">
                  <div>{log.push_status}</div>
                  <div>{formatTripoliDateTime(log.created_at)}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function TemplateRow({
  tpl,
  onToggle,
  onSaveText,
}: {
  tpl: NotificationTemplate;
  onToggle: (tpl: NotificationTemplate, field: 'is_enabled' | 'channel_push' | 'channel_in_app') => void;
  onSaveText: (tpl: NotificationTemplate, title: string, body: string) => void;
}) {
  const [title, setTitle] = useState(tpl.title_template);
  const [body, setBody] = useState(tpl.body_template);

  return (
    <div className="rounded-2xl bg-[#071124] border border-white/10 p-3.5 text-xs space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-white">{tpl.name_ar}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggle(tpl, 'is_enabled')}
            className={`px-2 py-1 rounded ${tpl.is_enabled ? 'bg-emerald-500/20 text-[#10F5A6]' : 'bg-slate-800 text-slate-400'}`}
          >
            {tpl.is_enabled ? 'مفعّل' : 'معطّل'}
          </button>
          <button
            type="button"
            onClick={() => onToggle(tpl, 'channel_in_app')}
            className={`px-2 py-1 rounded ${tpl.channel_in_app ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}
          >
            In-App {tpl.channel_in_app ? '✓' : '✗'}
          </button>
          <button
            type="button"
            onClick={() => onToggle(tpl, 'channel_push')}
            className={`px-2 py-1 rounded ${tpl.channel_push ? 'bg-sky-500/20 text-sky-300' : 'bg-slate-800 text-slate-400'}`}
          >
            Push {tpl.channel_push ? '✓' : '✗'}
          </button>
        </div>
      </div>
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full rounded-lg bg-[#0B1730] border border-white/10 px-2.5 py-1.5 text-white"
      />
      <div className="flex gap-2">
        <input
          type="text"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="flex-1 rounded-lg bg-[#0B1730] border border-white/10 px-2.5 py-1.5 text-slate-200"
        />
        <button
          type="button"
          onClick={() => onSaveText(tpl, title, body)}
          className="px-3 py-1.5 rounded-lg bg-sky-500 text-white font-bold"
        >
          حفظ
        </button>
      </div>
    </div>
  );
}

export function AdminSupportMessagesTab({
  threads,
  onReload,
  onRefreshThreads,
}: {
  threads: AdminSupportChatThread[];
  onReload: () => void;
  onRefreshThreads?: () => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [replyDraft, setReplyDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const sortedThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...threads]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .filter((t) => {
        if (statusFilter === 'active' && t.status === 'resolved') return false;
        if (statusFilter === 'resolved' && t.status !== 'resolved') return false;
        if (!q) return true;
        return (
          t.name.toLowerCase().includes(q) ||
          t.phone.toLowerCase().includes(q) ||
          t.last_message.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q)
        );
      });
  }, [threads, search, statusFilter]);

  const activeThread = useMemo(() => {
    if (selectedId) {
      const found = threads.find((t) => t.id === selectedId);
      if (found) return found;
    }
    return sortedThreads[0] || null;
  }, [selectedId, threads, sortedThreads]);

  const activeTurnsLen = activeThread?.turns?.length ?? 0;
  useEffect(() => {
    if (!activeThread) return;
    const t = window.setTimeout(() => {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 60);
    return () => window.clearTimeout(t);
  }, [activeThread?.id, activeTurnsLen, activeThread]);

  const handleSelectThread = async (thread: AdminSupportChatThread) => {
    setSelectedId(thread.id);
    setFeedback('');
    setError('');
    if (thread.unread_by_admin > 0) {
      try {
        await fetch('/api/admin/support-messages', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: thread.id, markRead: true }),
        });
        if (onRefreshThreads) {
          await onRefreshThreads();
        } else {
          onReload();
        }
      } catch {
        // Non-critical read receipt update
      }
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || sending) return;
    const clean = replyDraft.trim();
    if (!clean) return;

    setSending(true);
    setError('');
    setFeedback('');
    try {
      const res = await fetch('/api/admin/support-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeThread.id,
          reply: clean,
          status: 'in_progress',
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || 'تعذر إرسال الرد');
        return;
      }
      setReplyDraft('');
      if (onRefreshThreads) {
        await onRefreshThreads();
      } else {
        onReload();
      }
    } catch {
      setError('حدث خطأ في الاتصال بالخادم');
    } finally {
      setSending(false);
    }
  };

  const handleStatusChange = async (
    threadId: string,
    status: SupportMessage['status']
  ) => {
    setUpdatingStatus(true);
    setError('');
    setFeedback('');
    try {
      const res = await fetch('/api/admin/support-messages', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: threadId, status, markRead: true }),
      });
      if (res.ok) {
        setFeedback(
          status === 'resolved'
            ? 'تم إغلاق المحادثة.'
            : status === 'in_progress'
              ? 'تم تحويل الحالة إلى قيد المتابعة.'
              : 'تم إعادة فتح المحادثة.'
        );
        if (onRefreshThreads) {
          await onRefreshThreads();
        } else {
          onReload();
        }
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  const totalUnread = threads.reduce((acc, t) => acc + (t.unread_by_admin || 0), 0);

  return (
    <div className="tl-glass-card rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-white flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#10F5A6]" />
            <span>محادثات الدعم الفني الخاصة ({threads.length})</span>
            {totalUnread > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-[11px] text-rose-200 font-bold tabular-nums">
                {totalUnread} غير مقروءة
              </span>
            )}
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            كل محادثة خاصة بصاحبها فقط ولا تظهر للعامة — يمكنك الرد الفوري هنا وتصل للعميل داخل فقاعة المحادثة.
          </p>
        </div>
        {feedback && <p className="text-xs text-[#10F5A6] font-bold">{feedback}</p>}
      </div>

      {threads.length === 0 ? (
        <p className="text-xs text-slate-400 text-center py-10">
          لا توجد محادثات أو رسائل دعم فني حتى الآن.
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Conversations List */}
          <div className="lg:col-span-4 rounded-2xl bg-[#071124] border border-white/10 p-3 flex flex-col gap-3 max-h-[560px]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالاسم أو الهاتف..."
                className="w-full rounded-xl bg-[#0B1730] border border-white/10 pr-8 pl-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#10F5A6]"
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'active', label: 'نشطة' },
                  { id: 'resolved', label: 'مغلقة' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`py-1.5 rounded-xl font-bold transition ${
                    statusFilter === f.id
                      ? 'bg-[#10F5A6] text-slate-950'
                      : 'bg-[#0B1730] text-slate-300 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
              {sortedThreads.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">لا توجد نتائج مطابقة.</p>
              ) : (
                sortedThreads.map((t) => {
                  const isActive = activeThread?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void handleSelectThread(t)}
                      className={`w-full text-right rounded-2xl p-3 border transition flex flex-col gap-1.5 ${
                        isActive
                          ? 'bg-[#0D2144] border-[#10F5A6]/50 shadow-md'
                          : 'bg-[#0B1730]/80 border-white/5 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-extrabold text-white truncate">
                            {t.name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                              t.is_registered
                                ? 'bg-emerald-500/15 text-[#10F5A6]'
                                : 'bg-sky-500/15 text-sky-300'
                            }`}
                          >
                            {t.is_registered ? 'عميل' : 'زائر'}
                          </span>
                        </div>
                        {t.unread_by_admin > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums shrink-0">
                            {t.unread_by_admin}
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-300 line-clamp-1">{t.last_message}</p>

                      <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                        <span dir="ltr" className="font-mono">
                          {t.phone}
                        </span>
                        <span
                          className={
                            t.status === 'resolved'
                              ? 'text-emerald-300'
                              : t.status === 'in_progress'
                                ? 'text-amber-300'
                                : 'text-sky-300'
                          }
                        >
                          {t.status === 'resolved'
                            ? 'مغلقة'
                            : t.status === 'in_progress'
                              ? 'قيد المتابعة'
                              : 'جديدة'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Conversation Pane */}
          <div className="lg:col-span-8 rounded-2xl bg-[#071124] border border-white/10 flex flex-col h-[560px] overflow-hidden">
            {!activeThread ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                اختر محادثة من القائمة لعرض الرسائل والرد عليها.
              </div>
            ) : (
              <>
                {/* Thread Header */}
                <div className="px-4 py-3 bg-[#0B1730] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-extrabold text-white truncate">
                        {activeThread.name}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          activeThread.is_registered
                            ? 'bg-emerald-500/15 text-[#10F5A6]'
                            : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {activeThread.is_registered ? 'حساب مسجل' : 'زائر'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                        <Lock className="w-3 h-3 text-[#10F5A6]" />
                        <span>خاصة</span>
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                      <span dir="ltr" className="font-mono text-slate-300">
                        {activeThread.phone}
                      </span>
                      <span>·</span>
                      <span className="tabular-nums">
                        {formatTripoliDateTime(activeThread.updated_at)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px]">
                    {activeThread.status !== 'in_progress' && (
                      <button
                        type="button"
                        disabled={updatingStatus}
                        onClick={() => void handleStatusChange(activeThread.id, 'in_progress')}
                        className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-300 font-bold hover:bg-amber-500/25 transition"
                      >
                        قيد المتابعة
                      </button>
                    )}
                    {activeThread.status !== 'resolved' ? (
                      <button
                        type="button"
                        disabled={updatingStatus}
                        onClick={() => void handleStatusChange(activeThread.id, 'resolved')}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-[#10F5A6]/35 text-[#10F5A6] font-bold inline-flex items-center gap-1 hover:bg-emerald-500/25 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>إغلاق المحادثة</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingStatus}
                        onClick={() => void handleStatusChange(activeThread.id, 'open')}
                        className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-300 font-bold hover:bg-sky-500/25 transition"
                      >
                        إعادة الفتح
                      </button>
                    )}
                  </div>
                </div>

                {/* Chat Bubbles */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#050C1B]/75">
                  {activeThread.turns.map((turn) => {
                    const isCustomer = turn.sender === 'user';
                    return (
                      <div
                        key={turn.id}
                        className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                            isCustomer
                              ? 'rounded-tr-sm bg-[#0E2042] border border-white/10 text-slate-100'
                              : turn.sender === 'welcome'
                                ? 'rounded-tl-sm bg-sky-500/10 border border-sky-400/25 text-sky-100'
                                : 'rounded-tl-sm bg-emerald-500/15 border border-[#10F5A6]/35 text-emerald-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[10px] mb-1">
                            <span
                              className={`font-bold ${
                                isCustomer
                                  ? 'text-sky-300'
                                  : turn.sender === 'welcome'
                                    ? 'text-sky-300'
                                    : 'text-[#10F5A6]'
                              }`}
                            >
                              {turn.sender_name}
                              {turn.sender === 'welcome' ? ' (ترحيب تلقائي)' : ''}
                            </span>
                            <span className="text-slate-400 tabular-nums">
                              {formatTripoliDateParts(turn.created_at).timeStr}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap break-words">{turn.text}</p>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={chatBottomRef} />
                </div>

                {/* Admin Reply Composer */}
                <form
                  onSubmit={handleSendReply}
                  className="p-3 bg-[#0B1730] border-t border-white/10 space-y-2 shrink-0"
                >
                  {error && <p className="text-xs text-rose-300 font-semibold">{error}</p>}
                  <div className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendReply(e);
                        }
                      }}
                      placeholder={`اكتب ردك الخاص إلى ${activeThread.name}...`}
                      className="flex-1 resize-none rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#10F5A6]"
                    />
                    <button
                      type="submit"
                      disabled={sending || !replyDraft.trim()}
                      className="px-4 py-3 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 hover:bg-emerald-400 disabled:opacity-50 transition shrink-0"
                    >
                      {sending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>إرسال</span>
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
