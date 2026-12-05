'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  History,
  Loader2,
  PauseCircle,
  PlusCircle,
  Upload,
  Wallet,
  XCircle,
} from 'lucide-react';
import { formatTripoliDateTime } from '@/lib/format';
import type {
  PaymentAccount,
  User,
  WalletBalanceRecord,
  WalletControlSettings,
  WalletTopupRequest,
  WalletTransaction,
} from '@/lib/types';

const TOPUP_STATUS_META: Record<
  WalletTopupRequest['status'],
  { label: string; cls: string }
> = {
  pending_review: {
    label: 'قيد المراجعة',
    cls: 'bg-amber-500/15 border-amber-400/35 text-amber-300',
  },
  under_review: {
    label: 'تحت التدقيق',
    cls: 'bg-sky-500/15 border-sky-400/35 text-sky-300',
  },
  needs_edit: {
    label: 'يتطلب تعديل',
    cls: 'bg-orange-500/15 border-orange-400/40 text-orange-300',
  },
  completed: {
    label: 'مكتمل ومضاف للرصيد',
    cls: 'bg-emerald-500/15 border-[#10F5A6]/40 text-[#10F5A6]',
  },
  rejected: {
    label: 'مرفوض',
    cls: 'bg-rose-500/15 border-rose-400/40 text-rose-300',
  },
};

export function WalletClient({
  user,
  initialBalance,
  initialSettings,
  initialTopups,
  initialTransactions,
  paymentAccounts,
  buyRate,
  suggestedAmountLyd,
}: {
  user: User;
  initialBalance: WalletBalanceRecord;
  initialSettings: WalletControlSettings;
  initialTopups: WalletTopupRequest[];
  initialTransactions: WalletTransaction[];
  paymentAccounts: PaymentAccount[];
  buyRate: number;
  suggestedAmountLyd?: number;
}) {
  const [balance, setBalance] = useState<WalletBalanceRecord>(initialBalance);
  const [settings, setSettings] = useState<WalletControlSettings>(initialSettings);
  const [topups, setTopups] = useState<WalletTopupRequest[]>(initialTopups);
  const [transactions, setTransactions] = useState<WalletTransaction[]>(initialTransactions);
  const [syncedBuyRate, setSyncedBuyRate] = useState<number | null>(null);
  const currentBuyRate = syncedBuyRate ?? buyRate;

  const defaultAmount =
    suggestedAmountLyd && suggestedAmountLyd >= initialSettings.min_topup_lyd
      ? String(Math.ceil(suggestedAmountLyd))
      : String(Math.max(100, initialSettings.min_topup_lyd));

  const [amountLyd, setAmountLyd] = useState(defaultAmount);
  const [selectedMethod, setSelectedMethod] = useState<'lypay' | 'onepay' | 'bank_transfer'>(
    paymentAccounts[0]?.method || 'lypay'
  );
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    paymentAccounts.find((a) => a.method === (paymentAccounts[0]?.method || 'lypay'))?.id || ''
  );
  const [senderName, setSenderName] = useState(user.full_name || '');
  const [senderBank, setSenderBank] = useState('');
  const [transferReference, setTransferReference] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [historyTab, setHistoryTab] = useState<'topups' | 'ledger'>('topups');

  // Inline edit state for needs_edit top-ups
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSenderName, setEditSenderName] = useState('');
  const [editSenderBank, setEditSenderBank] = useState('');
  const [editRef, setEditRef] = useState('');
  const [editReceiptUrl, setEditReceiptUrl] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const availableMethods = useMemo(() => {
    const methods = new Set(paymentAccounts.map((a) => a.method));
    return Array.from(methods);
  }, [paymentAccounts]);

  const accountsForMethod = useMemo(
    () => paymentAccounts.filter((a) => a.method === selectedMethod),
    [paymentAccounts, selectedMethod]
  );

  const activeAccount =
    accountsForMethod.find((a) => a.id === selectedAccountId) || accountsForMethod[0] || null;

  const numericAmount = parseFloat(amountLyd) || 0;
  const currentPowerUsdt = currentBuyRate > 0 ? balance.balance_lyd / currentBuyRate : 0;
  const pendingTopupsTotalLyd = topups
    .filter((t) => ['pending_review', 'under_review', 'needs_edit'].includes(t.status))
    .reduce((acc, t) => acc + Number(t.amount_lyd || 0), 0);

  const copyValue = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const refreshWalletData = useCallback(async () => {
    try {
      const res = await fetch('/api/wallet', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as {
          wallet: WalletBalanceRecord;
          settings: WalletControlSettings;
          topups: WalletTopupRequest[];
          transactions: WalletTransaction[];
          buyRate?: number;
        };
        setBalance(data.wallet);
        setSettings(data.settings);
        setTopups(data.topups);
        setTransactions(data.transactions);
        if (typeof data.buyRate === 'number' && data.buyRate > 0) {
          setSyncedBuyRate(data.buyRate);
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncWallet = async () => {
      try {
        const [walletRes, ratesRes] = await Promise.all([
          fetch('/api/wallet', { cache: 'no-store' }),
          fetch('/api/rates', { cache: 'no-store' }),
        ]);
        if (!active) return;
        if (walletRes.ok) {
          const data = (await walletRes.json()) as {
            wallet: WalletBalanceRecord;
            settings: WalletControlSettings;
            topups: WalletTopupRequest[];
            transactions: WalletTransaction[];
            buyRate?: number;
          };
          if (!active) return;
          setBalance(data.wallet);
          setSettings(data.settings);
          setTopups(data.topups);
          setTransactions(data.transactions);
          if (typeof data.buyRate === 'number' && data.buyRate > 0) {
            setSyncedBuyRate(data.buyRate);
          }
        }
        if (ratesRes.ok) {
          const rData = (await ratesRes.json()) as { rates?: { buy_rate?: number } };
          const nextRate = Number(rData.rates?.buy_rate);
          if (active && Number.isFinite(nextRate) && nextRate > 0) {
            setSyncedBuyRate(nextRate);
          }
        }
      } catch {
        // Ignore transient network errors
      }
    };

    void syncWallet();
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncWallet();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  const handleReceiptUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'new' | 'edit' = 'new'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'receipts');
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = (await res.json()) as { ok?: boolean; url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error || 'تعذر رفع الإيصال');
        return;
      }
      if (target === 'edit') {
        setEditReceiptUrl(data.url);
      } else {
        setReceiptUrl(data.url);
      }
    } catch {
      setError('حدث خطأ أثناء رفع ملف الإيصال');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!settings.wallet_topup_enabled) {
      setError('خدمة شحن المحفظة متوقفة مؤقتاً من قبل الإدارة');
      return;
    }
    if (numericAmount < settings.min_topup_lyd || numericAmount > settings.max_topup_lyd) {
      setError(`مبلغ الشحن يجب أن يكون بين ${settings.min_topup_lyd} و ${settings.max_topup_lyd} د.ل`);
      return;
    }
    if (!receiptUrl) {
      setError('يرجى رفع صورة إيصال التحويل المصرفي أولاً');
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `topup-${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountLyd: numericAmount,
          paymentMethod: selectedMethod,
          bankAccountId: activeAccount?.id,
          senderName,
          senderBank,
          transferReference,
          receiptUrl,
          idempotencyKey,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; topup?: WalletTopupRequest; error?: string };
      if (!res.ok || !data.topup) {
        setError(data.error || 'تعذر إرسال طلب شحن المحفظة');
        return;
      }

      setSuccessMsg(
        `تم إرسال طلب شحن المحفظة #${data.topup.request_number} بنجاح، وسيتم إضافة الرصيد فور مراجعة الإيصال من الإدارة.`
      );
      setTransferReference('');
      setReceiptUrl('');
      setHistoryTab('topups');
      await refreshWalletData();
    } catch {
      setError('تعذر الاتصال بالخادم');
    } finally {
      setSubmitting(false);
    }
  };

  const startEditingTopup = (t: WalletTopupRequest) => {
    setEditingId(t.id);
    setEditSenderName(t.sender_name);
    setEditSenderBank(t.sender_bank);
    setEditRef(t.transfer_reference);
    setEditReceiptUrl(t.receipt_url);
    setError('');
  };

  const handleResubmitTopup = async (topupId: string) => {
    setSavingEdit(true);
    setError('');
    try {
      const res = await fetch(`/api/wallet/topups/${topupId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderName: editSenderName,
          senderBank: editSenderBank,
          transferReference: editRef,
          receiptUrl: editReceiptUrl,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error || 'تعذر حفظ التعديلات');
        return;
      }
      setEditingId(null);
      setSuccessMsg('تم تحديث بيانات الشحن وإعادة إرسال الطلب للمراجعة بنجاح.');
      await refreshWalletData();
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Wallet Balance Hero Card */}
      <section className="tl-rate-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#10F5A6]">
              <Wallet className="w-4 h-4 shrink-0" />
              <span>محفظة ZarnixPay بالدينار الليبي</span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums font-[family-name:var(--font-latin)]">
                {Number(balance.balance_lyd).toFixed(3)}
              </span>
              <span className="text-base font-bold text-[#F5B731]">د.ل</span>
            </div>
            <p className="text-xs text-slate-300 mt-1 tabular-nums">
              القدرة الشرائية التقريبية:{' '}
              <span className="text-white font-bold">{currentPowerUsdt.toFixed(2)} USDT</span>{' '}
              <span className="text-slate-400">(بسعر {currentBuyRate.toFixed(3)} د.ل)</span>
            </p>
          </div>

          <Link
            href="/platforms"
            className="min-h-[44px] h-auto px-4 py-2.5 rounded-2xl tl-gold-btn font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-lg overflow-hidden transition shrink-0"
          >
            <span>شحن حساب تداول</span>
            <ArrowDownLeft className="w-4 h-4 shrink-0" />
          </Link>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/10 text-center">
          <div className="rounded-2xl bg-[#040B1A]/55 px-2 py-2.5 min-w-0">
            <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">إجمالي الشحن</div>
            <div className="text-xs sm:text-sm font-extrabold text-[#10F5A6] tabular-nums mt-0.5 truncate">
              {Number(balance.total_deposited_lyd).toFixed(2)} د.ل
            </div>
          </div>
          <div className="rounded-2xl bg-[#040B1A]/55 px-2 py-2.5 min-w-0">
            <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">شحن التداول</div>
            <div className="text-xs sm:text-sm font-extrabold text-white tabular-nums mt-0.5 truncate">
              {Number(balance.total_spent_lyd).toFixed(2)} د.ل
            </div>
          </div>
          <div className="rounded-2xl bg-[#040B1A]/55 px-2 py-2.5 min-w-0">
            <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">طلبات معلّقة</div>
            <div className="text-xs sm:text-sm font-extrabold text-amber-300 tabular-nums mt-0.5 truncate">
              {pendingTopupsTotalLyd.toFixed(2)} د.ل
            </div>
          </div>
        </div>
      </section>

      {suggestedAmountLyd && suggestedAmountLyd > 0 && (
        <div className="rounded-2xl bg-sky-500/15 border border-sky-400/40 p-3.5 text-xs text-sky-100 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
          <span>
            تم تعبئة مبلغ شحن مقترح (<strong>{Math.ceil(suggestedAmountLyd)} د.ل</strong>) لتغطية عملية شحن حساب التداول التي اخترتها. بعد اعتماد الشحن من الإدارة، عُد لاختيار منصتك وإتمام الشحن فوراً.
          </span>
        </div>
      )}

      {/* Top-Up Request Form */}
      {!settings.wallet_topup_enabled ? (
        <div className="tl-glass-card rounded-3xl p-6 text-center space-y-3 border border-rose-500/35">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-400/35 flex items-center justify-center text-rose-300 mx-auto">
            <PauseCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-extrabold text-white">شحن المحفظة متوقف مؤقتاً</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            تم إيقاف استقبال طلبات شحن المحفظة الجديدة مؤقتاً من قبل الإدارة. يمكنك استخدام رصيدك الحالي للشراء أو التواصل مع الدعم الفني.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmitTopup} className="tl-glass-card rounded-3xl p-5 space-y-5">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-[#10F5A6]" />
                <span>شحن المحفظة بالدينار الليبي</span>
              </h1>
              <p className="text-[11px] text-slate-400 mt-0.5">
                حوّل عبر LYPay أو OnePay وأرفق الإيصال لشحن رصيدك فوراً بعد المراجعة
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-2xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-200 font-semibold">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="rounded-2xl bg-emerald-500/15 border border-[#10F5A6]/40 p-3 text-xs text-[#10F5A6] font-semibold flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Step 1: LYD Amount */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white">1. مبلغ الشحن بالدينار الليبي (د.ل)</span>
              <span className="text-slate-400 tabular-nums">
                الحد: {settings.min_topup_lyd} – {settings.max_topup_lyd.toLocaleString('en-US')} د.ل
              </span>
            </div>

            <div
              dir="ltr"
              className="flex items-center justify-between gap-3 rounded-2xl bg-[#071124] border border-white/15 px-4 focus-within:border-[#10F5A6] transition"
            >
              <input
                type="number"
                step="0.01"
                min={settings.min_topup_lyd}
                max={settings.max_topup_lyd}
                required
                value={amountLyd}
                onChange={(e) => setAmountLyd(e.target.value)}
                className="w-full min-w-0 bg-transparent py-3.5 text-xl font-extrabold text-white tabular-nums outline-none"
              />
              <span className="text-xs font-extrabold text-[#10F5A6] shrink-0 select-none">
                LYD
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[250, 500, 1000, 2500]
                .filter((val) => val >= settings.min_topup_lyd && val <= settings.max_topup_lyd)
                .map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmountLyd(String(preset))}
                    className={`min-h-[42px] h-auto px-2 py-2 rounded-xl text-xs font-bold tabular-nums border overflow-hidden transition cursor-pointer ${
                      Number(amountLyd) === preset
                        ? 'bg-[#F5B731]/20 border-[#F5B731] text-[#F5B731]'
                        : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {preset} د.ل
                  </button>
                ))}
            </div>
          </div>

          {/* Step 2: Payment Method & Receiving Account */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <CreditCard className="w-4 h-4 text-[#F5B731]" />
              <span>2. اختر وسيلة الدفع المصرفية</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {availableMethods.map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => {
                    setSelectedMethod(method);
                    const firstAcc = paymentAccounts.find((a) => a.method === method);
                    if (firstAcc) setSelectedAccountId(firstAcc.id);
                  }}
                  className={`min-h-[46px] h-auto rounded-2xl p-3 border text-center overflow-hidden transition cursor-pointer ${
                    selectedMethod === method
                      ? 'bg-[#F5B731]/15 border-[#F5B731] text-[#F5B731]'
                      : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-extrabold uppercase truncate">
                    {method === 'lypay' ? 'LYPay' : method === 'onepay' ? 'OnePay' : 'تحويل مصرفي'}
                  </div>
                </button>
              ))}
            </div>

            {accountsForMethod.length > 1 && (
              <select
                value={activeAccount?.id || ''}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-sm text-white"
              >
                {accountsForMethod.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.bank_name} — {acc.account_number}
                  </option>
                ))}
              </select>
            )}

            {activeAccount && (
              <div className="rounded-2xl bg-[#071124] border border-sky-400/30 p-4 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 text-sky-300 font-bold">
                  <Building2 className="w-4 h-4" />
                  <span>بيانات الحساب المستقبِل للشحن — {activeAccount.bank_name}</span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">صاحب الحساب:</span>
                  <span className="font-bold text-white">{activeAccount.account_holder}</span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">رقم الحساب / المعرف:</span>
                  <button
                    type="button"
                    onClick={() => copyValue('acc', activeAccount.account_number)}
                    className="inline-flex items-center gap-1.5 font-mono font-bold text-[#10F5A6] hover:underline cursor-pointer"
                  >
                    <span>{activeAccount.account_number}</span>
                    {copiedField === 'acc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {activeAccount.phone_or_id && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">معرف LYPay / OnePay:</span>
                    <button
                      type="button"
                      onClick={() => copyValue('pid', activeAccount.phone_or_id!)}
                      className="inline-flex items-center gap-1.5 font-mono font-bold text-white hover:underline cursor-pointer"
                    >
                      <span>{activeAccount.phone_or_id}</span>
                      {copiedField === 'pid' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                )}

                {activeAccount.instructions && (
                  <p className="text-[11px] text-amber-200/90 bg-amber-500/10 rounded-xl p-2.5">
                    {activeAccount.instructions}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Step 3: Transfer Proof & Receipt */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <h2 className="text-xs font-bold text-white">3. إثبات التحويل المصرفي</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">اسم المحوّل</label>
                <input
                  type="text"
                  required
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">المصرف / المحفظة المرسِل منها</label>
                <input
                  type="text"
                  required
                  value={senderBank}
                  onChange={(e) => setSenderBank(e.target.value)}
                  placeholder="مثال: مصرف الجمهورية / لي باي"
                  className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">رقم التحويل / المرجع</label>
              <input
                type="text"
                required
                dir="ltr"
                value={transferReference}
                onChange={(e) => setTransferReference(e.target.value)}
                placeholder="مثال: 99402817"
                className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-sm text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">صورة أو PDF إيصال التحويل</label>
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-sky-400/35 bg-[#071124] p-4 cursor-pointer hover:border-[#10F5A6]/60 transition text-center">
                <Upload className="w-6 h-6 text-[#10F5A6] mb-1.5" />
                <span className="text-xs font-semibold text-white">
                  {uploading
                    ? 'جاري رفع الإيصال...'
                    : receiptUrl
                      ? 'تم رفع الإيصال بنجاح ✓ (اضغط للتغيير)'
                      : 'اضغط لاختيار صورة الإيصال (PNG / JPG / PDF)'}
                </span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => void handleReceiptUpload(e, 'new')}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || uploading}
            className="w-full min-h-[50px] h-auto py-3.5 px-4 rounded-2xl tl-gold-btn disabled:opacity-60 font-extrabold text-sm flex items-center justify-center gap-2 overflow-hidden transition shadow-lg cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
            <span className="truncate">إرسال طلب شحن المحفظة ({numericAmount.toFixed(2)} د.ل)</span>
          </button>
        </form>
      )}

      {/* History Tabs: Top-Up Requests & Wallet Transactions Ledger */}
      <section className="tl-glass-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#F5B731] shrink-0" />
            <h2 className="text-sm sm:text-base font-extrabold text-white">سجل المحفظة</h2>
          </div>

          <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto items-center gap-1.5 bg-[#071124] p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setHistoryTab('topups')}
              className={`min-h-[40px] h-auto px-3 py-2 rounded-lg text-xs font-bold min-w-0 overflow-hidden text-center transition cursor-pointer ${
                historyTab === 'topups' ? 'bg-[#F5B731] text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <span className="truncate block">طلبات الشحن ({topups.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('ledger')}
              className={`min-h-[40px] h-auto px-3 py-2 rounded-lg text-xs font-bold min-w-0 overflow-hidden text-center transition cursor-pointer ${
                historyTab === 'ledger' ? 'bg-[#F5B731] text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <span className="truncate block">حركات الرصيد ({transactions.length})</span>
            </button>
          </div>
        </div>

        {historyTab === 'topups' ? (
          topups.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">
              لا توجد طلبات شحن مسجلة في محفظتك بعد.
            </p>
          ) : (
            <div className="space-y-2.5">
              {topups.map((t) => {
                const badge = TOPUP_STATUS_META[t.status] || TOPUP_STATUS_META.pending_review;
                return (
                  <div
                    key={t.id}
                    className="rounded-2xl bg-[#071124] border border-white/10 p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-white">#{t.request_number}</span>
                          <span className="uppercase text-[11px] font-bold text-sky-300">
                            {t.payment_method}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums mt-0.5 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{formatTripoliDateTime(t.created_at)}</span>
                        </div>
                      </div>

                      <div className="text-left">
                        <div className="text-sm font-extrabold text-[#10F5A6] tabular-nums">
                          +{Number(t.amount_lyd).toFixed(3)} د.ل
                        </div>
                        <span className={`inline-block mt-1 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 border-t border-white/10 pt-2">
                      <span>مرجع التحويل: <span className="font-mono text-white">{t.transfer_reference}</span></span>
                      {t.receipt_url && (
                        <a
                          href={t.receipt_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-400 hover:underline font-bold"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>عرض الإيصال</span>
                        </a>
                      )}
                    </div>

                    {t.admin_notes && (
                      <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3 py-2 text-[11px] text-amber-200">
                        ملاحظة الإدارة: {t.admin_notes}
                      </div>
                    )}

                    {t.status === 'needs_edit' && (
                      <div className="pt-1">
                        {editingId === t.id ? (
                          <div className="space-y-2.5 rounded-xl bg-[#0B1730] border border-orange-400/35 p-3">
                            <input
                              type="text"
                              value={editSenderName}
                              onChange={(e) => setEditSenderName(e.target.value)}
                              placeholder="اسم المحوّل"
                              className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={editSenderBank}
                              onChange={(e) => setEditSenderBank(e.target.value)}
                              placeholder="المصرف"
                              className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-xs text-white"
                            />
                            <input
                              type="text"
                              dir="ltr"
                              value={editRef}
                              onChange={(e) => setEditRef(e.target.value)}
                              placeholder="رقم التحويل"
                              className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-xs font-mono text-white"
                            />
                            <label className="inline-flex items-center gap-1.5 text-xs text-sky-300 cursor-pointer">
                              <Upload className="w-3.5 h-3.5" />
                              <span>{uploading ? 'جاري الرفع...' : 'تحديث صورة الإيصال (اختياري)'}</span>
                              <input
                                type="file"
                                accept="image/*,application/pdf"
                                onChange={(e) => void handleReceiptUpload(e, 'edit')}
                                className="hidden"
                              />
                            </label>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={savingEdit || uploading}
                                onClick={() => void handleResubmitTopup(t.id)}
                                className="flex-1 min-h-[40px] h-auto px-3 py-2 rounded-xl bg-orange-400 text-slate-950 font-extrabold text-xs overflow-hidden cursor-pointer"
                              >
                                {savingEdit ? 'جاري الحفظ...' : 'إعادة إرسال للمراجعة'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="min-h-[40px] h-auto px-3 py-2 rounded-xl bg-white/10 text-slate-200 text-xs font-bold overflow-hidden cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditingTopup(t)}
                            className="min-h-[40px] h-auto px-3.5 py-2 rounded-xl bg-orange-500/20 border border-orange-400/40 text-orange-200 font-bold text-xs overflow-hidden cursor-pointer"
                          >
                            تعديل البيانات وإعادة الإرسال
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : transactions.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-6">
            لا توجد حركات مسجلة في رصيد المحفظة حتى الآن.
          </p>
        ) : (
          <div className="space-y-2">
            {transactions.map((tx) => {
              const isCredit =
                tx.type === 'topup_credit' ||
                tx.type === 'buy_refund' ||
                tx.type === 'admin_credit';
              return (
                <div
                  key={tx.id}
                  className="rounded-2xl bg-[#071124] border border-white/10 p-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isCredit
                          ? 'bg-emerald-500/15 text-[#10F5A6]'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : tx.type === 'buy_debit' ? (
                        <ArrowUpRight className="w-4 h-4" />
                      ) : (
                        <XCircle className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-white leading-snug">{tx.description}</p>
                      <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                        {formatTripoliDateTime(tx.created_at)}
                      </p>
                    </div>
                  </div>
                  <div className="text-left shrink-0 tabular-nums">
                    <div
                      className={`text-sm font-extrabold ${
                        isCredit ? 'text-[#10F5A6]' : 'text-rose-300'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {Number(tx.amount_lyd).toFixed(3)} د.ل
                    </div>
                    <div className="text-[10px] text-slate-400">
                      الرصيد: {Number(tx.balance_after_lyd).toFixed(3)} د.ل
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
