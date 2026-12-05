'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  CreditCard,
  DollarSign,
  Gauge,
  Hash,
  Headphones,
  Loader2,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Upload,
  UserCheck,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { PlatformLogo } from './PlatformLogo';
import {
  TRADING_PLATFORM_CATEGORY_LABELS,
  buildDefaultTradingPlatforms,
  isValidAccountUid,
} from '@/lib/platforms';
import type {
  CryptoNetwork,
  DailyLimitSummary,
  ExchangeRates,
  NetworkControlSettings,
  PaymentAccount,
  PlatformDeliveryMode,
  TradingPlatform,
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
  platforms,
  initialPlatformSlug = '',
}: {
  rates: ExchangeRates;
  paymentAccounts: PaymentAccount[];
  user: User;
  dailyLimit?: DailyLimitSummary;
  walletBalance: WalletBalanceRecord;
  walletSettings: WalletControlSettings;
  networkSettings: NetworkControlSettings;
  platforms?: TradingPlatform[];
  initialPlatformSlug?: string;
}) {
  const router = useRouter();
  const [syncedRates, setSyncedRates] = useState<ExchangeRates | null>(null);
  const [syncedWalletBalance, setSyncedWalletBalance] = useState<WalletBalanceRecord | null>(null);

  const liveRates = syncedRates ?? rates;
  const liveWalletBalance = syncedWalletBalance ?? walletBalance;

  const activePlatforms = useMemo(() => {
    const list =
      platforms && platforms.length > 0
        ? platforms.filter((p) => p.is_active)
        : buildDefaultTradingPlatforms();
    return list;
  }, [platforms]);

  const initialPlatform = useMemo(() => {
    const cleanSlug = initialPlatformSlug.trim().toLowerCase();
    if (cleanSlug) {
      const matched = activePlatforms.find(
        (p) => p.slug.toLowerCase() === cleanSlug || p.id === cleanSlug
      );
      if (matched) return matched;
    }
    return activePlatforms[0];
  }, [activePlatforms, initialPlatformSlug]);

  const [selectedPlatform, setSelectedPlatform] = useState<TradingPlatform>(initialPlatform);
  const [platformPickerOpen, setPlatformPickerOpen] = useState(false);
  const [networkDropdownOpen, setNetworkDropdownOpen] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState<PlatformDeliveryMode>(
    initialPlatform.default_delivery_mode
  );
  const [accountUid, setAccountUid] = useState('');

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
  }, [
    dailyLimit,
    rates.buy_rate,
    rates.max_order_usdt,
    rates.min_order_usdt,
    walletBalance.balance_lyd,
    walletSettings.wallet_buy_only,
  ]);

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

  const noNetworksEnabled = deliveryMode === 'wallet' && enabledNetworks.length === 0;
  const usingWallet = walletSettings.wallet_buy_only || payMode === 'wallet_lyd';

  const handleSelectPlatform = (plat: TradingPlatform) => {
    setSelectedPlatform(plat);
    setDeliveryMode(
      plat.default_delivery_mode === 'uid' && plat.supports_uid
        ? 'uid'
        : plat.supports_wallet
          ? 'wallet'
          : 'uid'
    );
    setPlatformPickerOpen(false);
    setError('');
  };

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
  const shortfallLyd = Math.max(
    0,
    Math.round((calculatedLyd - liveWalletBalance.balance_lyd) * 1000) / 1000
  );

  // Stepper state calculation
  const isDestinationFilled =
    deliveryMode === 'uid' ? isValidAccountUid(accountUid) : customerWalletAddress.trim().length > 10;
  const isAmountValid = numericUsdt >= liveRates.min_order_usdt && !exceedsDailyLimit;
  const activeStep = isDestinationFilled && isAmountValid ? 3 : isDestinationFilled ? 2 : 1;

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
      setError('خدمة شحن حسابات التداول متوقفة مؤقتاً');
      return;
    }

    if (deliveryMode === 'uid') {
      if (!selectedPlatform.supports_uid) {
        setError('هذه المنصة تقبل الشحن عبر عنوان المحفظة فقط');
        return;
      }
      if (!isValidAccountUid(accountUid)) {
        setError('يرجى إدخال معرّف حساب التداول (UID / Account ID) بشكل صحيح (3 إلى 64 خانة)');
        return;
      }
    } else {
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
                platformId: selectedPlatform.id,
                platformSlug: selectedPlatform.slug,
                deliveryMode,
                accountUid: deliveryMode === 'uid' ? accountUid.trim() : undefined,
                customerWalletAddress: deliveryMode === 'wallet' ? customerWalletAddress.trim() : undefined,
                network: deliveryMode === 'wallet' ? network : undefined,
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
                platformId: selectedPlatform.id,
                platformSlug: selectedPlatform.slug,
                deliveryMode,
                accountUid: deliveryMode === 'uid' ? accountUid.trim() : undefined,
                customerWalletAddress: deliveryMode === 'wallet' ? customerWalletAddress.trim() : undefined,
                network: deliveryMode === 'wallet' ? network : undefined,
                idempotencyKey,
              }
        ),
      });
      const data = (await res.json()) as { ok?: boolean; order?: { id: string }; error?: string };
      if (!res.ok || !data.order) {
        setError(data.error || 'تعذر إرسال طلب الشحن');
        return;
      }
      router.push(`/orders/${data.order.id}`);
    } catch {
      setError('حدث خطأ في الاتصال بالخادم');
    } finally {
      setSubmitting(false);
    }
  };

  const groupedPlatforms = useMemo(() => {
    return {
      crypto: activePlatforms.filter((p) => p.category === 'crypto'),
      forex: activePlatforms.filter((p) => p.category === 'forex'),
      other: activePlatforms.filter((p) => p.category === 'other'),
    };
  }, [activePlatforms]);

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Top Bar matching Mockup 1 */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/platforms"
          aria-label="العودة لاختيار المنصة"
          className="w-10 h-10 rounded-full bg-[#0B172F] border border-white/10 flex items-center justify-center text-[#F5B731] hover:border-[#F5B731]/50 transition shrink-0"
        >
          <ArrowRight className="w-4 h-4" />
        </Link>
        <h1 className="text-lg sm:text-xl font-extrabold text-white truncate">شحن حساب التداول</h1>
        <Link
          href="/contact"
          aria-label="الدعم الفني"
          className="w-10 h-10 rounded-full bg-[#0B172F] border border-[#F5B731]/35 flex items-center justify-center text-[#F5B731] hover:bg-[#F5B731]/10 transition shrink-0"
        >
          <Headphones className="w-4 h-4" />
        </Link>
      </div>

      {/* Selected Platform Hero Banner matching Mockup 1 */}
      <div className="tl-gold-card rounded-3xl p-4 sm:p-5 relative overflow-hidden flex items-center justify-between gap-4">
        <div
          className="absolute inset-0 bg-gradient-to-l from-[#F5B731]/18 via-transparent to-[#F5B731]/8 pointer-events-none"
          aria-hidden="true"
        />
        {/* Decorative CSS Candlestick Chart Lines */}
        <div
          className="absolute left-4 bottom-0 top-0 flex items-end gap-1.5 opacity-25 pointer-events-none select-none"
          aria-hidden="true"
        >
          <span className="w-1.5 h-8 rounded-t bg-[#10F5A6]" />
          <span className="w-1.5 h-14 rounded-t bg-[#10F5A6]" />
          <span className="w-1.5 h-10 rounded-t bg-rose-400" />
          <span className="w-1.5 h-16 rounded-t bg-[#10F5A6]" />
          <span className="w-1.5 h-20 rounded-t bg-[#F5B731]" />
        </div>

        <div className="relative z-10 flex items-center gap-3.5 min-w-0 flex-1">
          <PlatformLogo platform={selectedPlatform} size="lg" />
          <div className="min-w-0">
            <div className="text-xl sm:text-2xl font-black tracking-wide text-[#F5B731] uppercase font-[family-name:var(--font-latin)] truncate">
              {selectedPlatform.name}
            </div>
            <p className="text-xs sm:text-sm font-semibold text-slate-200 mt-0.5 line-clamp-1">
              {selectedPlatform.subtitle_ar}
            </p>
          </div>
        </div>

        <div className="relative z-10 hidden sm:flex w-16 h-16 rounded-full bg-gradient-to-br from-[#FDE047]/30 via-[#F5B731]/15 to-[#B46E04]/25 border border-[#F5B731]/65 items-center justify-center shrink-0 shadow-[0_0_24px_rgba(245,183,49,0.28)]">
          <PlatformLogo platform={selectedPlatform} size="md" />
        </div>
      </div>

      {/* 3-Step Horizontal Stepper matching Mockup 1 */}
      <div className="px-2 py-1">
        <div className="grid grid-cols-3 items-start gap-2 relative">
          <div className="absolute top-3.5 right-[16%] left-[16%] h-px bg-white/15 pointer-events-none" />
          {[
            { num: 1, label: 'اختيار المنصة' },
            { num: 2, label: 'تحديد المبلغ' },
            { num: 3, label: 'تأكيد الطلب' },
          ].map((step) => {
            const isCurrent = activeStep === step.num;
            const isDone = activeStep > step.num;
            return (
              <div key={step.num} className="relative z-10 flex flex-col items-center text-center">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold transition ${
                    isCurrent || isDone
                      ? 'bg-[#F5B731] text-[#071022] shadow-[0_0_16px_rgba(245,183,49,0.5)]'
                      : 'bg-[#09152B] border border-white/25 text-slate-300'
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : step.num}
                </div>
                <span
                  className={`text-[11px] font-bold mt-1.5 ${
                    isCurrent || isDone ? 'text-[#F5B731]' : 'text-slate-400'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Platform Selector Bar matching Mockup 1 */}
      <div className="tl-glass-card rounded-2xl px-3.5 py-3 flex items-center justify-between gap-2.5 border border-white/12">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <PlatformLogo platform={selectedPlatform} size="md" />
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-white truncate">
              {selectedPlatform.name_ar}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {selectedPlatform.banner_tagline_ar}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPlatformPickerOpen(true)}
          className="min-h-[40px] h-auto px-3 py-2 rounded-full border border-[#F5B731]/75 bg-[#F5B731]/10 hover:bg-[#F5B731]/20 text-[#F5B731] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 overflow-hidden transition cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
          <span>تغيير المنصة</span>
        </button>
      </div>

      {/* Main Form */}
      <form onSubmit={handleSubmit} className="tl-glass-card rounded-3xl p-4 sm:p-5 space-y-5">
        {error && (
          <div className="rounded-2xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-200 font-semibold">
            {error}
          </div>
        )}

        {/* Dual Delivery Method Switcher (UID vs Wallet Address) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-[#F5B731] shrink-0" />
              <span>طريقة الاستلام في {selectedPlatform.name}</span>
            </span>
            <span className="text-[10px] font-bold text-slate-400">
              {selectedPlatform.supports_wallet && selectedPlatform.supports_uid
                ? 'اختر المعرّف أو المحفظة'
                : deliveryMode === 'uid'
                  ? 'عبر معرّف الحساب'
                  : 'عبر عنوان المحفظة'}
            </span>
          </div>

          {selectedPlatform.supports_wallet && selectedPlatform.supports_uid && (
            <div className="grid grid-cols-2 gap-2 bg-[#071124] p-1.5 rounded-2xl border border-white/10">
              <button
                type="button"
                onClick={() => setDeliveryMode('uid')}
                className={`min-h-[44px] h-auto px-2 py-2 rounded-xl text-[11px] sm:text-xs font-extrabold flex items-center justify-center gap-1.5 min-w-0 overflow-hidden text-center leading-snug transition cursor-pointer ${
                  deliveryMode === 'uid'
                    ? 'tl-gold-btn'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Hash className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">معرّف الحساب (UID)</span>
              </button>
              <button
                type="button"
                onClick={() => setDeliveryMode('wallet')}
                className={`min-h-[44px] h-auto px-2 py-2 rounded-xl text-[11px] sm:text-xs font-extrabold flex items-center justify-center gap-1.5 min-w-0 overflow-hidden text-center leading-snug transition cursor-pointer ${
                  deliveryMode === 'wallet'
                    ? 'tl-gold-btn'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">عنوان المحفظة</span>
              </button>
            </div>
          )}

          {/* Mode A: Account UID / ID Input */}
          {deliveryMode === 'uid' ? (
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-200">
                {selectedPlatform.uid_label_ar}
              </label>
              <div
                dir="ltr"
                className="flex items-center gap-2 rounded-2xl bg-[#071124] border border-white/15 px-3.5 focus-within:border-[#F5B731] transition"
              >
                <Hash className="w-4 h-4 text-[#F5B731] shrink-0" />
                <input
                  type="text"
                  required
                  value={accountUid}
                  onChange={(e) => setAccountUid(e.target.value)}
                  placeholder={selectedPlatform.uid_placeholder_ar}
                  className="w-full min-w-0 bg-transparent py-3 text-sm text-white font-mono outline-none placeholder:text-slate-500 text-right"
                />
              </div>
              <p className="text-[11px] text-slate-400">
                تأكد من نسخ رقم حسابك (UID / Account ID) داخل {selectedPlatform.name} بدقة لتصل الدفعة فوراً.
              </p>
            </div>
          ) : (
            /* Mode B: Mockup-1 Currency / Network Selector Bar + Wallet Address Input */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-[#F5B731] shrink-0" />
                  <span>اختر العملة</span>
                </span>
                {!noNetworksEnabled && (
                  <span className="text-[11px] text-slate-400">
                    الشبكة المفعّلة: {network}
                  </span>
                )}
              </div>

              {noNetworksEnabled ? (
                <div className="rounded-2xl bg-rose-500/15 border border-rose-400/35 p-3.5 text-xs text-rose-200 font-semibold">
                  جميع شبكات الاستلام متوقفة مؤقتاً من قبل الإدارة. يرجى استخدام معرّف الحساب (UID) أو المحاولة لاحقاً.
                </div>
              ) : (
                <>
                  {/* Mockup-1 Single Row Currency/Network Selector */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (enabledNetworks.length > 1) {
                          setNetworkDropdownOpen((v) => !v);
                        }
                      }}
                      className="w-full min-h-[50px] h-auto rounded-2xl bg-[#071124] border border-white/15 hover:border-[#F5B731]/55 px-4 py-2.5 flex items-center justify-between gap-3 overflow-hidden transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-full bg-[#26A17B] text-white font-black text-xs flex items-center justify-center shrink-0">
                          ₮
                        </span>
                        <span
                          dir="ltr"
                          className="text-sm font-extrabold text-white font-[family-name:var(--font-latin)] truncate"
                        >
                          USDT ({network})
                        </span>
                        {network === 'BEP20' && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-[#10F5A6]/15 text-[#10F5A6] shrink-0">
                            رسوم أقل
                          </span>
                        )}
                      </div>

                      {enabledNetworks.length > 1 && (
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#F5B731] shrink-0">
                          <span>تبديل الشبكة</span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${
                              networkDropdownOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </div>
                      )}
                    </button>

                    {enabledNetworks.length > 1 && networkDropdownOpen && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
                        {enabledNetworks.includes('TRC20') && (
                          <button
                            type="button"
                            onClick={() => {
                              setNetwork('TRC20');
                              setNetworkDropdownOpen(false);
                            }}
                            className={`min-h-[54px] h-auto rounded-2xl px-3.5 py-2.5 border text-right flex items-center justify-between gap-2 min-w-0 overflow-hidden transition cursor-pointer ${
                              network === 'TRC20'
                                ? 'bg-[#10F5A6]/15 border-[#10F5A6] text-white'
                                : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold truncate">USDT (TRC20)</div>
                              <div className="text-[10px] text-slate-400 font-mono truncate" dir="ltr">
                                TRON · T...
                              </div>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 text-slate-300 shrink-0">
                              TRON
                            </span>
                          </button>
                        )}

                        {enabledNetworks.includes('BEP20') && (
                          <button
                            type="button"
                            onClick={() => {
                              setNetwork('BEP20');
                              setNetworkDropdownOpen(false);
                            }}
                            className={`min-h-[54px] h-auto rounded-2xl px-3.5 py-2.5 border text-right flex items-center justify-between gap-2 min-w-0 overflow-hidden transition cursor-pointer ${
                              network === 'BEP20'
                                ? 'bg-[#F5B731]/15 border-[#F5B731] text-white'
                                : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold truncate">USDT (BEP20)</div>
                              <div className="text-[10px] text-slate-400 font-mono truncate" dir="ltr">
                                BNB Chain · 0x...
                              </div>
                            </div>
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-[#10F5A6]/15 text-[#10F5A6] shrink-0">
                              رسوم أقل
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-200">
                      عنوان محفظة الإيداع في {selectedPlatform.name}
                    </label>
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
                      className="w-full rounded-2xl bg-[#071124] border border-white/15 px-3.5 py-3 text-sm text-white font-mono focus:border-[#F5B731] outline-none"
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Amount Input matching Mockup 1 */}
        <div className="space-y-3 pt-2 border-t border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-white flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-[#F5B731] shrink-0" />
              <span>مبلغ الشحن</span>
            </span>
            <span className="text-slate-400 tabular-nums">
              الحد: {liveRates.min_order_usdt} – {liveRates.max_order_usdt} USDT
            </span>
          </div>

          <div
            dir="ltr"
            className="flex items-center justify-between gap-3 rounded-2xl bg-[#071124] border border-white/15 px-4 focus-within:border-[#F5B731] transition"
          >
            <span className="text-xs font-extrabold text-slate-400 shrink-0 select-none">USDT</span>
            <input
              type="number"
              step="0.01"
              min={liveRates.min_order_usdt}
              max={liveRates.max_order_usdt}
              required
              value={usdtAmount}
              onChange={(e) => setUsdtAmount(e.target.value)}
              placeholder="أدخل المبلغ بالـ USDT"
              className="w-full min-w-0 bg-transparent py-3 text-xl font-extrabold text-white tabular-nums outline-none text-right"
            />
          </div>

          {/* Quick Amount Presets */}
          <div className="flex flex-wrap items-center gap-2">
            {[25, 50, 100, 250, 500].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setUsdtAmount(String(preset))}
                className={`min-h-[38px] h-auto px-3 py-1.5 rounded-xl text-xs font-extrabold tabular-nums border overflow-hidden transition cursor-pointer ${
                  Number(usdtAmount) === preset
                    ? 'bg-[#F5B731]/20 border-[#F5B731] text-[#F5B731]'
                    : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                {preset} USDT
              </button>
            ))}
          </div>

          {usingWallet && maxAffordableUsdt >= liveRates.min_order_usdt && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>يمكنك الشحن بكامل رصيد محفظتك المتاح</span>
              <button
                type="button"
                onClick={() => {
                  const cap = dailyLimit
                    ? Math.min(maxAffordableUsdt, dailyLimit.remainingUsdt, liveRates.max_order_usdt)
                    : Math.min(maxAffordableUsdt, liveRates.max_order_usdt);
                  setUsdtAmount(String(Math.floor(cap * 100) / 100));
                }}
                className="text-[#F5B731] font-bold hover:underline cursor-pointer"
              >
                استخدام المتاح ({maxAffordableUsdt.toFixed(2)} USDT)
              </button>
            </div>
          )}

          {/* Gold-bordered Live Rate Summary Card matching Mockup 1 (preserving prices.ly system) */}
          <div className="rounded-2xl bg-[#071124] border border-[#F5B731]/65 p-3.5 grid grid-cols-3 divide-x divide-x-reverse divide-[#F5B731]/25 text-center shadow-[0_0_22px_-8px_rgba(245,183,49,0.22)]">
            <div className="px-1.5 min-w-0">
              <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">مبلغ الشحن</div>
              <div className="text-xs sm:text-sm font-extrabold text-white tabular-nums mt-1 font-[family-name:var(--font-latin)] truncate">
                {numericUsdt.toFixed(2)} USDT
              </div>
            </div>
            <div className="px-1.5 min-w-0">
              <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">سعر الصرف الحي</div>
              <div className="text-xs sm:text-sm font-extrabold text-slate-100 tabular-nums mt-1 font-[family-name:var(--font-latin)] truncate">
                {Number(liveRates.buy_rate).toFixed(3)} د.ل
              </div>
            </div>
            <div className="px-1.5 min-w-0">
              <div className="text-[10px] sm:text-[11px] text-[#F5B731] font-bold truncate">الإجمالي المطلوب</div>
              <div className="text-xs sm:text-sm font-black text-[#F5B731] tabular-nums mt-1 font-[family-name:var(--font-latin)] truncate">
                {calculatedLyd.toFixed(3)} د.ل
              </div>
            </div>
          </div>

          {/* Daily Limit Bar */}
          {dailyLimit && (
            <div className="rounded-2xl bg-[#071124] border border-white/10 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 font-bold text-white">
                  <Gauge className="w-3.5 h-3.5 text-[#F5B731] shrink-0" />
                  <span>الحد اليومي المتاح:</span>
                  <span className="tabular-nums text-[#F5B731]">
                    {dailyLimit.remainingUsdt.toFixed(2)} / {dailyLimit.dailyLimitUsdt} USDT
                  </span>
                </div>
                {dailyLimit.isVerified ? (
                  <span className="inline-flex items-center gap-1 text-[#10F5A6] font-bold">
                    <BadgeCheck className="w-3.5 h-3.5" />
                    <span>موثق</span>
                  </span>
                ) : (
                  <Link
                    href="/account?tab=settings&section=kyc"
                    className="font-bold text-sky-400 hover:underline inline-flex items-center gap-1"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>وثّق لرفع الحد ({dailyLimit.verifiedLimitUsdt} USDT)</span>
                  </Link>
                )}
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    dailyLimit.progressPercent >= 90
                      ? 'bg-rose-400'
                      : dailyLimit.progressPercent >= 70
                        ? 'bg-amber-400'
                        : 'bg-[#F5B731]'
                  }`}
                  style={{ width: `${Math.min(100, dailyLimit.progressPercent)}%` }}
                />
              </div>
            </div>
          )}

          {exceedsDailyLimit && dailyLimit && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 px-3.5 py-2.5 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
              <span>
                المبلغ المطلوب يتجاوز المتبقي من حدك اليومي ({dailyLimit.remainingUsdt.toFixed(2)} USDT).
              </span>
              {!dailyLimit.isVerified && (
                <Link
                  href="/account?tab=settings&section=kyc"
                  className="font-extrabold text-[#F5B731] underline shrink-0"
                >
                  توثيق الحساب
                </Link>
              )}
            </div>
          )}

          {/* Insufficient Wallet Guard */}
          {insufficientWallet && (
            <div className="rounded-2xl bg-amber-500/15 border border-amber-400/45 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-extrabold text-amber-200">
                    {liveWalletBalance.balance_lyd <= 0
                      ? 'محفظتك فارغة حالياً — يرجى شحن المحفظة أولاً'
                      : 'رصيد محفظتك غير كافٍ لإتمام هذه العملية'}
                  </p>
                  <p className="text-amber-100/90 leading-relaxed tabular-nums">
                    المطلوب: <strong>{calculatedLyd.toFixed(3)} د.ل</strong> · رصيدك:{' '}
                    <strong>{liveWalletBalance.balance_lyd.toFixed(3)} د.ل</strong> · ينقصك:{' '}
                    <strong className="text-white">{shortfallLyd.toFixed(3)} د.ل</strong>
                  </p>
                </div>
              </div>
              <Link
                href={`/wallet?amount=${Math.ceil(shortfallLyd)}`}
                className="w-full min-h-[44px] h-auto py-2.5 px-4 rounded-xl tl-gold-btn font-extrabold text-xs flex items-center justify-center gap-2 overflow-hidden transition"
              >
                <PlusCircle className="w-4 h-4 shrink-0" />
                <span>اشحن المحفظة الآن ({Math.ceil(shortfallLyd)} د.ل)</span>
              </Link>
            </div>
          )}
        </div>

        {/* Payment Method Section matching Mockup 1 */}
        <div className="space-y-3 pt-2 border-t border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-white flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-[#F5B731] shrink-0" />
              <span>طريقة الدفع</span>
            </span>
            {!walletSettings.wallet_buy_only && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPayMode('wallet_lyd')}
                  className={`min-h-[34px] px-3 py-1.5 rounded-lg text-[11px] font-bold overflow-hidden cursor-pointer ${
                    payMode === 'wallet_lyd'
                      ? 'bg-[#F5B731] text-[#071022]'
                      : 'bg-white/5 text-slate-300'
                  }`}
                >
                  المحفظة
                </button>
                <button
                  type="button"
                  onClick={() => setPayMode('direct_bank')}
                  className={`min-h-[34px] px-3 py-1.5 rounded-lg text-[11px] font-bold overflow-hidden cursor-pointer ${
                    payMode === 'direct_bank'
                      ? 'bg-sky-500 text-white'
                      : 'bg-white/5 text-slate-300'
                  }`}
                >
                  تحويل مباشر
                </button>
              </div>
            )}
          </div>

          {usingWallet ? (
            <div className="rounded-2xl bg-gradient-to-l from-[#1A2540] to-[#0A152C] border border-[#F5B731]/55 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#FDE047] to-[#D9920F] flex items-center justify-center text-[#071022] shrink-0 shadow-md">
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-white">
                    من محفظة ZarnixPay فقط
                  </div>
                  <div className="text-[11px] text-slate-300 truncate mt-0.5 tabular-nums">
                    سيتم خصم {calculatedLyd.toFixed(3)} د.ل (متاح: {Number(liveWalletBalance.balance_lyd).toFixed(2)} د.ل)
                  </div>
                </div>
              </div>
              <span className="w-6 h-6 rounded-full bg-[#F5B731] text-[#071022] flex items-center justify-center shrink-0">
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
            </div>
          ) : (
            /* Direct Bank Fallback when Admin disables wallet_buy_only */
            <div className="space-y-4">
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
                    className={`min-h-[44px] h-auto rounded-2xl p-3 border text-center overflow-hidden transition ${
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
                    <Building2 className="w-4 h-4 shrink-0" />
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
                      {copiedField === 'acc' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              )}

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
                <label className="block text-xs text-slate-300 mb-1.5">
                  رفع إيصال الدفع (صورة أو PDF)
                </label>
                <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#F5B731]/35 bg-[#071124] p-4 cursor-pointer hover:border-[#F5B731]/65 transition text-center">
                  <Upload className="w-6 h-6 text-[#F5B731] mb-1.5" />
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
          )}
        </div>

        {/* Gold Primary Submit CTA + Trust Footer matching Mockup 1 */}
        <div className="space-y-3 pt-1">
          <button
            type="submit"
            disabled={
              submitting || uploading || exceedsDailyLimit || insufficientWallet || noNetworksEnabled
            }
            className="w-full min-h-[54px] h-auto px-6 py-3.5 rounded-full tl-gold-btn disabled:opacity-50 font-black text-base flex items-center justify-center gap-2 overflow-hidden transition cursor-pointer active:scale-[0.99]"
          >
            {submitting ? (
              <Loader2 className="w-5 h-5 animate-spin shrink-0" />
            ) : (
              <Zap className="w-5 h-5 fill-current shrink-0" />
            )}
            <span>تأكيد الشحن</span>
          </button>

          <div className="flex items-center justify-center gap-2 text-xs font-bold text-[#10F5A6]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>عملية آمنة ومضمونة</span>
          </div>
        </div>
      </form>

      {/* In-Form Platform Switcher Modal */}
      {platformPickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تغيير منصة التداول"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPlatformPickerOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
        >
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#09152B] border border-[#F5B731]/35 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <h2 className="text-base font-extrabold text-white">اختر منصة التداول</h2>
              <button
                type="button"
                onClick={() => setPlatformPickerOpen(false)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(['crypto', 'forex', 'other'] as const).map((cat) => {
              const items = groupedPlatforms[cat];
              if (items.length === 0) return null;
              return (
                <div key={cat} className="space-y-2.5">
                  <div className="text-xs font-extrabold text-[#F5B731]">
                    {TRADING_PLATFORM_CATEGORY_LABELS[cat]}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {items.map((plat) => {
                      const active = plat.id === selectedPlatform.id;
                      return (
                        <button
                          key={plat.id}
                          type="button"
                          onClick={() => handleSelectPlatform(plat)}
                          className={`min-h-[56px] h-auto rounded-2xl p-3 border flex items-center gap-2.5 text-right min-w-0 overflow-hidden transition cursor-pointer ${
                            active
                              ? 'bg-[#F5B731]/15 border-[#F5B731] text-white'
                              : 'bg-[#071124] border-white/10 text-slate-200 hover:border-[#F5B731]/40'
                          }`}
                        >
                          <PlatformLogo platform={plat} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold truncate font-[family-name:var(--font-latin)]">
                              {plat.name}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {plat.default_delivery_mode === 'uid' ? 'UID / محفظة' : 'محفظة / UID'}
                            </div>
                          </div>
                          {active && <CheckCircle2 className="w-4 h-4 text-[#F5B731] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
