'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDown,
  BadgeCheck,
  Building2,
  Check,
  Copy,
  CreditCard,
  Gauge,
  Loader2,
  PlusCircle,
  ShieldCheck,
  Upload,
  Wallet,
} from 'lucide-react';
import type {
  CryptoNetwork,
  DailyLimitSummary,
  ExchangeRates,
  NetworkControlSettings,
  PaymentAccount,
  User,
  WalletBalanceRecord,
  WalletControlSettings,
} from '@/lib/types';

export function BuyOrderForm({
  rates,
  paymentAccounts,
  user,
  dailyLimit,
  walletBalance,
  walletSettings,
  networkSettings,
}: {
  rates: ExchangeRates;
  paymentAccounts: PaymentAccount[];
  user: User;
  dailyLimit?: DailyLimitSummary;
  walletBalance: WalletBalanceRecord;
  walletSettings: WalletControlSettings;
  networkSettings: NetworkControlSettings;
}) {
  const router = useRouter();
  const [syncedRates, setSyncedRates] = useState<ExchangeRates | null>(null);
  const [syncedWalletBalance, setSyncedWalletBalance] = useState<WalletBalanceRecord | null>(null);

  const liveRates = syncedRates ?? rates;
  const liveWalletBalance = syncedWalletBalance ?? walletBalance;

  useEffect(() => {
    let active = true;
    const syncLive = async () => {
      try {
        const [ratesRes, walletRes] = await Promise.all([
          fetch('/api/rates', { cache: 'no-store' }),
          fetch('/api/wallet', { cache: 'no-store' }),
        ]);
        if (!active) return;
        if (ratesRes.ok) {
          const rData = (await ratesRes.json()) as { rates?: ExchangeRates };
          if (active && rData.rates) setSyncedRates(rData.rates);
        }
        if (walletRes.ok) {
          const wData = (await walletRes.json()) as { wallet?: WalletBalanceRecord };
          if (active && wData.wallet) setSyncedWalletBalance(wData.wallet);
        }
      } catch {
        // Ignore transient background refresh errors
      }
    };

    void syncLive();
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncLive();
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

  const maxAffordableUsdt =
    Number(liveRates.buy_rate) > 0
      ? Math.floor((liveWalletBalance.balance_lyd / Number(liveRates.buy_rate)) * 100) / 100
      : 0;

  const initialSuggestedUsdt = useMemo(() => {
    const cap = dailyLimit ? Math.floor(dailyLimit.remainingUsdt) : rates.max_order_usdt;
    const initialAffordable =
      Number(rates.buy_rate) > 0
        ? Math.floor((walletBalance.balance_lyd / Number(rates.buy_rate)) * 100) / 100
        : 0;
    if (walletSettings.wallet_buy_only && initialAffordable >= rates.min_order_usdt) {
      return Math.max(rates.min_order_usdt, Math.min(100, cap, Math.floor(initialAffordable)));
    }
    return Math.max(rates.min_order_usdt, Math.min(100, cap || rates.min_order_usdt));
  }, [dailyLimit, rates.buy_rate, rates.max_order_usdt, rates.min_order_usdt, walletBalance.balance_lyd, walletSettings.wallet_buy_only]);

  const [usdtAmount, setUsdtAmount] = useState(String(initialSuggestedUsdt));
  const [payMode, setPayMode] = useState<'wallet_lyd' | 'direct_bank'>('wallet_lyd');

  // Direct bank fallback states (only used if Admin disables wallet_buy_only and user picks direct_bank)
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
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const enabledNetworks = useMemo<CryptoNetwork[]>(() => {
    const list: CryptoNetwork[] = [];
    if (networkSettings.bep20_enabled) list.push('BEP20');
    if (networkSettings.trc20_enabled) list.push('TRC20');
    return list;
  }, [networkSettings.bep20_enabled, networkSettings.trc20_enabled]);

  const initialNetwork: CryptoNetwork = useMemo(() => {
    if (networkSettings.default_network === 'BEP20' && networkSettings.bep20_enabled) return 'BEP20';
    if (networkSettings.default_network === 'TRC20' && networkSettings.trc20_enabled) return 'TRC20';
    return enabledNetworks[0] || 'BEP20';
  }, [enabledNetworks, networkSettings]);

  const [customerWalletAddress, setCustomerWalletAddress] = useState('');
  const [network, setNetwork] = useState<CryptoNetwork>(initialNetwork);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const noNetworksEnabled = enabledNetworks.length === 0;
  const usingWallet = walletSettings.wallet_buy_only || payMode === 'wallet_lyd';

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

  const numericUsdt = parseFloat(usdtAmount) || 0;
  const calculatedLyd = Math.round(numericUsdt * Number(liveRates.buy_rate) * 1000) / 1000;
  const exceedsDailyLimit = dailyLimit ? numericUsdt > dailyLimit.remainingUsdt : false;
  const insufficientWallet =
    usingWallet && (liveWalletBalance.balance_lyd <= 0 || calculatedLyd > liveWalletBalance.balance_lyd);
  const shortfallLyd = Math.max(0, Math.round((calculatedLyd - liveWalletBalance.balance_lyd) * 1000) / 1000);

  const copyValue = async (key: string, val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', 'receipts');
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const data = (await res.json()) as { ok?: boolean; url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error || 'فشل رفع الإيصال');
        return;
      }
      setReceiptUrl(data.url);
    } catch {
      setError('حدث خطأ أثناء رفع الإيصال');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!liveRates.buy_enabled) {
      setError('خدمة شراء USDT متوقفة مؤقتاً');
      return;
    }
    if (noNetworksEnabled) {
      setError('جميع شبكات التحويل متوقفة مؤقتاً من قبل الإدارة');
      return;
    }
    const cleanWallet = customerWalletAddress.trim();
    const isValidWallet =
      network === 'BEP20'
        ? /^0x[a-fA-F0-9]{40}$/.test(cleanWallet)
        : /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(cleanWallet);
    if (!isValidWallet) {
      setError(
        network === 'BEP20'
          ? 'عنوان محفظة BNB Smart Chain (BEP20) غير صالح — يجب أن يبدأ بـ 0x ويتكون من 42 خانة'
          : 'عنوان محفظة TRON (TRC20) غير صالح — يجب أن يبدأ بحرف T ويتكون من 34 خانة'
      );
      return;
    }
    if (dailyLimit && numericUsdt > dailyLimit.remainingUsdt) {
      setError(
        dailyLimit.isVerified
          ? `تجاوزت الحد اليومي المتاح (${dailyLimit.remainingUsdt.toFixed(2)} USDT).`
          : `تجاوزت الحد اليومي المتاح للحساب غير الموثق (${dailyLimit.remainingUsdt.toFixed(2)} USDT). يمكنك توثيق حسابك لرفع الحد إلى ${dailyLimit.verifiedLimitUsdt} USDT يومياً.`
      );
      return;
    }
    if (usingWallet && insufficientWallet) {
      setError(
        `رصيد محفظتك الحالي (${liveWalletBalance.balance_lyd.toFixed(3)} د.ل) غير كافٍ. يرجى شحن المحفظة بمبلغ ${shortfallLyd.toFixed(3)} د.ل أولاً.`
      );
      return;
    }
    if (!usingWallet && !receiptUrl) {
      setError('يرجى رفع إيصال الدفع أولاً');
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `buy-${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await fetch('/api/orders/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          usingWallet
            ? {
                usdtAmount: numericUsdt,
                paymentMethod: 'wallet_lyd',
                customerWalletAddress,
                network,
                idempotencyKey,
              }
            : {
                usdtAmount: numericUsdt,
                paymentMethod: selectedMethod,
                bankAccountId: activeAccount?.id,
                senderName,
                senderBank,
                transferReference,
                receiptUrl,
                customerWalletAddress,
                network,
                idempotencyKey,
              }
        ),
      });
      const data = (await res.json()) as { ok?: boolean; order?: { id: string }; error?: string };
      if (!res.ok || !data.order) {
        setError(data.error || 'تعذر إرسال طلب الشراء');
        return;
      }
      router.push(`/orders/${data.order.id}`);
    } catch {
      setError('حدث خطأ في الاتصال بالخادم');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Page Title Card */}
      <div className="tl-buy-card rounded-3xl p-5 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-white">شراء USDT</h1>
          <p className="text-xs text-emerald-50 mt-1">
            {walletSettings.wallet_buy_only
              ? 'اشترِ USDT مباشرة من رصيد محفظتك في ثوانٍ واستلم على الشبكة التي تختارها'
              : 'اشترِ USDT من رصيد محفظتك أو عبر التحويل المباشر'}
          </p>
        </div>
        <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-white shrink-0">
          <ArrowDown className="w-6 h-6" />
        </div>
      </div>

      {/* Wallet Balance Card */}
      <div className="tl-glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border border-emerald-400/25">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-[#10F5A6]/35 flex items-center justify-center text-[#10F5A6] shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-slate-300 font-semibold">رصيد محفظتك المتاح للشراء</div>
            <div className="text-lg font-extrabold text-white tabular-nums mt-0.5">
              {Number(liveWalletBalance.balance_lyd).toFixed(3)}{' '}
              <span className="text-xs text-[#10F5A6]">د.ل</span>
              <span className="text-xs font-normal text-slate-400 mx-2">
                (يكفي ≈ {maxAffordableUsdt.toFixed(2)} USDT)
              </span>
            </div>
          </div>
        </div>

        <Link
          href={shortfallLyd > 0 ? `/wallet?amount=${Math.ceil(shortfallLyd)}` : '/wallet'}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-300 font-bold text-xs inline-flex items-center gap-1.5 transition shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          <span>شحن المحفظة</span>
        </Link>
      </div>

      {/* Daily Limit Progress Card */}
      {dailyLimit && (
        <div className="tl-glass-card rounded-2xl p-4 space-y-2.5 border border-white/10">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-white">
              <Gauge className="w-4 h-4 text-[#10F5A6]" />
              <span>حدك اليومي:</span>
              <span className="tabular-nums text-[#10F5A6]">
                {dailyLimit.remainingUsdt.toFixed(2)} / {dailyLimit.dailyLimitUsdt} USDT
              </span>
            </div>
            {dailyLimit.isVerified ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#10F5A6] font-bold">
                <BadgeCheck className="w-3.5 h-3.5" />
                <span>حساب موثق</span>
              </span>
            ) : (
              <Link
                href="/account?tab=settings&section=kyc"
                className="text-[11px] font-bold text-sky-400 hover:underline inline-flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>وثّق لرفع الحد إلى {dailyLimit.verifiedLimitUsdt} USDT</span>
              </Link>
            )}
          </div>
          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                dailyLimit.progressPercent >= 90
                  ? 'bg-rose-400'
                  : dailyLimit.progressPercent >= 70
                    ? 'bg-amber-400'
                    : 'bg-[#10F5A6]'
              }`}
              style={{ width: `${Math.min(100, dailyLimit.progressPercent)}%` }}
            />
          </div>
        </div>
      )}

      {/* Optional mode switcher when Admin enables direct bank pay fallback */}
      {!walletSettings.wallet_buy_only && (
        <div className="grid grid-cols-2 gap-2 bg-[#071124] p-1.5 rounded-2xl border border-white/10">
          <button
            type="button"
            onClick={() => setPayMode('wallet_lyd')}
            className={`min-h-[42px] rounded-xl text-xs font-extrabold transition cursor-pointer ${
              payMode === 'wallet_lyd'
                ? 'bg-[#10F5A6] text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            الشراء من رصيد المحفظة
          </button>
          <button
            type="button"
            onClick={() => setPayMode('direct_bank')}
            className={`min-h-[42px] rounded-xl text-xs font-extrabold transition cursor-pointer ${
              payMode === 'direct_bank'
                ? 'bg-sky-500 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            دفع مباشر (LYPay / OnePay)
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="tl-glass-card rounded-3xl p-5 space-y-5">
        {error && (
          <div className="rounded-2xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-200 font-semibold">
            {error}
          </div>
        )}

        {/* Step 1: USDT Amount */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white">1. مبلغ الشراء (USDT)</span>
            <span className="text-slate-400 tabular-nums">
              الحد: {liveRates.min_order_usdt} – {liveRates.max_order_usdt} USDT
            </span>
          </div>

          <div
            dir="ltr"
            className="flex items-center justify-between gap-3 rounded-2xl bg-[#071124] border border-white/15 px-4 focus-within:border-[#10F5A6] transition"
          >
            <input
              type="number"
              step="0.01"
              min={liveRates.min_order_usdt}
              max={liveRates.max_order_usdt}
              required
              value={usdtAmount}
              onChange={(e) => setUsdtAmount(e.target.value)}
              className="w-full min-w-0 bg-transparent py-3.5 text-xl font-extrabold text-white tabular-nums outline-none"
            />
            <span className="text-xs font-extrabold text-[#10F5A6] shrink-0 select-none">
              USDT
            </span>
          </div>

          {usingWallet && maxAffordableUsdt >= liveRates.min_order_usdt && (
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>يمكنك استخدام كامل رصيد محفظتك المتاح</span>
              <button
                type="button"
                onClick={() => {
                  const cap = dailyLimit
                    ? Math.min(maxAffordableUsdt, dailyLimit.remainingUsdt, liveRates.max_order_usdt)
                    : Math.min(maxAffordableUsdt, liveRates.max_order_usdt);
                  setUsdtAmount(String(Math.floor(cap * 100) / 100));
                }}
                className="text-[#10F5A6] font-bold hover:underline cursor-pointer"
              >
                شراء بالحد المتاح ({maxAffordableUsdt.toFixed(2)} USDT)
              </button>
            </div>
          )}

          {exceedsDailyLimit && dailyLimit && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 px-3.5 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2">
              <span>
                المبلغ المطلوب يتجاوز المتبقي من حدك اليومي ({dailyLimit.remainingUsdt.toFixed(2)} USDT).
              </span>
              {!dailyLimit.isVerified && (
                <Link href="/account?tab=settings&section=kyc" className="font-extrabold text-[#10F5A6] underline shrink-0">
                  توثيق الحساب
                </Link>
              )}
            </div>
          )}

          <div className="rounded-2xl bg-[#071124] border border-white/10 p-3.5 flex items-center justify-between text-xs sm:text-sm">
            <span className="text-slate-300">
              {usingWallet ? 'المبلغ الذي سيُخصم من محفظتك:' : 'المبلغ المطلوب تحويله:'}
            </span>
            <div className="text-left">
              <div className="font-extrabold text-[#10F5A6] tabular-nums">
                {calculatedLyd.toFixed(3)} د.ل
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                بسعر {Number(liveRates.buy_rate).toFixed(3)} د.ل
              </div>
            </div>
          </div>

          {/* Insufficient Wallet Balance Guard Banner */}
          {insufficientWallet && (
            <div className="rounded-2xl bg-amber-500/15 border border-amber-400/45 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-extrabold text-amber-200">
                    {liveWalletBalance.balance_lyd <= 0
                      ? 'محفظتك فارغة حالياً — يرجى شحن المحفظة قبل الشراء'
                      : 'رصيد محفظتك غير كافٍ لإتمام هذه العملية'}
                  </p>
                  <p className="text-amber-100/90 leading-relaxed tabular-nums">
                    المطلوب للشراء: <strong>{calculatedLyd.toFixed(3)} د.ل</strong> · رصيدك الحالي:{' '}
                    <strong>{liveWalletBalance.balance_lyd.toFixed(3)} د.ل</strong> · ينقصك:{' '}
                    <strong className="text-white">{shortfallLyd.toFixed(3)} د.ل</strong>
                  </p>
                </div>
              </div>
              <Link
                href={`/wallet?amount=${Math.ceil(shortfallLyd)}`}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 transition"
              >
                <PlusCircle className="w-4 h-4" />
                <span>اشحن المحفظة الآن ({Math.ceil(shortfallLyd)} د.ل)</span>
              </Link>
            </div>
          )}
        </div>

        {/* Direct Bank Transfer Fields (Only shown when Admin disabled wallet_buy_only & user picked direct_bank) */}
        {!usingWallet && (
          <>
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <CreditCard className="w-4 h-4 text-sky-400" />
                <span>2. اختر وسيلة الدفع</span>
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
                    className={`rounded-2xl p-3 border text-center transition ${
                      selectedMethod === method
                        ? 'bg-emerald-500/15 border-[#10F5A6] text-[#10F5A6]'
                        : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs sm:text-sm font-extrabold uppercase">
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
                    <span>بيانات الحساب المستقبِل — {activeAccount.bank_name}</span>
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
                      className="inline-flex items-center gap-1.5 font-mono font-bold text-[#10F5A6] hover:underline"
                    >
                      <span>{activeAccount.account_number}</span>
                      {copiedField === 'acc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  {activeAccount.phone_or_id && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">رقم/معرف الخدمة:</span>
                      <button
                        type="button"
                        onClick={() => copyValue('pid', activeAccount.phone_or_id!)}
                        className="inline-flex items-center gap-1.5 font-mono font-bold text-white hover:underline"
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

            <div className="space-y-3 pt-2 border-t border-white/10">
              <h2 className="text-xs font-bold text-white">3. إثبات الدفع</h2>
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
                  <label className="block text-xs text-slate-300 mb-1">المصرف المرسِل</label>
                  <input
                    type="text"
                    required
                    value={senderBank}
                    onChange={(e) => setSenderBank(e.target.value)}
                    placeholder="مثال: مصرف الجمهورية"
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
                <label className="block text-xs text-slate-300 mb-1.5">رفع إيصال الدفع (صورة أو PDF)</label>
                <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-sky-400/35 bg-[#071124] p-4 cursor-pointer hover:border-[#10F5A6]/60 transition text-center">
                  <Upload className="w-6 h-6 text-[#10F5A6] mb-1.5" />
                  <span className="text-xs font-semibold text-white">
                    {uploading
                      ? 'جاري رفع الإيصال...'
                      : receiptUrl
                        ? 'تم رفع الإيصال بنجاح ✓ (اضغط للتغيير)'
                        : 'اضغط لاختيار ملف الإيصال'}
                  </span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleReceiptUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </>
        )}

        {/* Step 2 / 4: Receiving Network & Wallet Address */}
        <div className="space-y-3 pt-2 border-t border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-[#10F5A6]" />
              <span>{usingWallet ? '2. اختيار الشبكة وعنوان الاستلام' : '4. اختيار الشبكة وعنوان محفظتك'}</span>
            </span>
            {!noNetworksEnabled && (
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                  network === 'BEP20'
                    ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                    : 'bg-emerald-500/15 border-[#10F5A6]/35 text-[#10F5A6]'
                }`}
              >
                {network === 'BEP20' ? 'BNB Smart Chain (BEP20)' : 'TRON (TRC20)'}
              </span>
            )}
          </div>

          {noNetworksEnabled ? (
            <div className="rounded-2xl bg-rose-500/15 border border-rose-400/35 p-3.5 text-xs text-rose-200 font-semibold">
              جميع شبكات الاستلام متوقفة مؤقتاً من قبل الإدارة. يرجى المحاولة لاحقاً.
            </div>
          ) : (
            <>
              <div className={`grid gap-2.5 ${enabledNetworks.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                {enabledNetworks.includes('BEP20') && (
                  <button
                    type="button"
                    onClick={() => setNetwork('BEP20')}
                    className={`rounded-2xl p-3 border text-right transition cursor-pointer ${
                      network === 'BEP20'
                        ? 'bg-amber-500/15 border-amber-400 text-white'
                        : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-extrabold">BNB Smart Chain</span>
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-[#10F5A6]/15 text-[#10F5A6] border border-[#10F5A6]/30">
                        موصى بها · رسوم شبه مجانية
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 font-mono" dir="ltr">
                      BEP20 · يبدأ بـ 0x
                    </div>
                  </button>
                )}

                {enabledNetworks.includes('TRC20') && (
                  <button
                    type="button"
                    onClick={() => setNetwork('TRC20')}
                    className={`rounded-2xl p-3 border text-right transition cursor-pointer ${
                      network === 'TRC20'
                        ? 'bg-emerald-500/15 border-[#10F5A6] text-white'
                        : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-extrabold">TRON Network</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/10 text-slate-300">
                        TRC20
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 font-mono" dir="ltr">
                      TRC20 · يبدأ بحرف T
                    </div>
                  </button>
                )}
              </div>

              <input
                type="text"
                required
                dir="ltr"
                value={customerWalletAddress}
                onChange={(e) => setCustomerWalletAddress(e.target.value)}
                placeholder={
                  network === 'BEP20'
                    ? '0x... (عنوان BEP20 يبدأ بـ 0x من 42 خانة)'
                    : 'T... (عنوان TRC20 يبدأ بحرف T من 34 خانة)'
                }
                className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-3 text-sm text-white font-mono"
              />

              <div className="flex items-center gap-2 text-[11px] text-amber-300">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {network === 'BEP20'
                    ? 'تأكد من أن العنوان على شبكة BNB Smart Chain (BEP20) فقط لتفادي فقدان الأموال.'
                    : 'تأكد من أن العنوان على شبكة TRON (TRC20) فقط لتفادي فقدان الأموال.'}
                </span>
              </div>
            </>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || uploading || exceedsDailyLimit || insufficientWallet || noNetworksEnabled}
          className="w-full min-h-[48px] py-3.5 rounded-2xl bg-[#10F5A6] hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition shadow-lg cursor-pointer"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>
            {usingWallet
              ? `تأكيد الشراء من المحفظة (${calculatedLyd.toFixed(3)} د.ل)`
              : `إرسال طلب الشراء (${calculatedLyd.toFixed(3)} د.ل)`}
          </span>
        </button>
      </form>
    </div>
  );
}
