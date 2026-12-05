'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  BadgeCheck,
  Check,
  Copy,
  Gauge,
  Hash,
  Landmark,
  Loader2,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import type {
  CryptoNetwork,
  DailyLimitSummary,
  ExchangeRates,
  NetworkControlSettings,
  PlatformWallet,
  User,
} from '@/lib/types';

export function SellOrderForm({
  rates,
  wallets,
  user,
  dailyLimit,
  networkSettings,
}: {
  rates: ExchangeRates;
  wallets: PlatformWallet[];
  user: User;
  dailyLimit?: DailyLimitSummary;
  networkSettings: NetworkControlSettings;
}) {
  const router = useRouter();
  const [syncedRates, setSyncedRates] = useState<ExchangeRates | null>(null);
  const liveRates = syncedRates ?? rates;

  useEffect(() => {
    let active = true;
    const syncRates = async () => {
      try {
        const res = await fetch('/api/rates', { cache: 'no-store' });
        if (!active || !res.ok) return;
        const data = (await res.json()) as { rates?: ExchangeRates };
        if (active && data.rates) setSyncedRates(data.rates);
      } catch {
        // Ignore transient background refresh errors
      }
    };
    void syncRates();
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncRates();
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

  const enabledNetworks = useMemo<CryptoNetwork[]>(() => {
    const list: CryptoNetwork[] = [];
    if (networkSettings.bep20_enabled) list.push('BEP20');
    if (networkSettings.trc20_enabled) list.push('TRC20');
    return list;
  }, [networkSettings.bep20_enabled, networkSettings.trc20_enabled]);

  const initialNetwork: CryptoNetwork = useMemo(() => {
    const hasWallet = (net: CryptoNetwork) => wallets.some((w) => w.network === net);
    if (networkSettings.default_network === 'BEP20' && networkSettings.bep20_enabled && hasWallet('BEP20')) {
      return 'BEP20';
    }
    if (networkSettings.default_network === 'TRC20' && networkSettings.trc20_enabled && hasWallet('TRC20')) {
      return 'TRC20';
    }
    const enabledWithWallet = enabledNetworks.find((net) => hasWallet(net));
    return enabledWithWallet || enabledNetworks[0] || 'TRC20';
  }, [enabledNetworks, networkSettings, wallets]);

  const [network, setNetwork] = useState<CryptoNetwork>(initialNetwork);
  const networkWallets = useMemo(
    () => wallets.filter((w) => w.network === network),
    [wallets, network]
  );

  const defaultAmount = dailyLimit
    ? Math.max(rates.min_order_usdt, Math.min(100, Math.floor(dailyLimit.remainingUsdt) || rates.min_order_usdt))
    : 100;
  const [usdtAmount, setUsdtAmount] = useState(String(defaultAmount));
  const [selectedWalletId, setSelectedWalletId] = useState(
    () => wallets.find((w) => w.network === initialNetwork)?.id || ''
  );
  const [txHash, setTxHash] = useState('');
  const [recipientFullName, setRecipientFullName] = useState(user.full_name || '');
  const [recipientBank, setRecipientBank] = useState('');
  const [recipientAccountNumber, setRecipientAccountNumber] = useState('');
  const [needsIban, setNeedsIban] = useState(false);
  const [recipientIban, setRecipientIban] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const noNetworksEnabled = enabledNetworks.length === 0;
  const activeWallet =
    networkWallets.find((w) => w.id === selectedWalletId) || networkWallets[0] || null;
  const numericUsdt = parseFloat(usdtAmount) || 0;
  const calculatedLyd = Math.round(numericUsdt * Number(liveRates.sell_rate) * 1000) / 1000;
  const exceedsDailyLimit = dailyLimit ? numericUsdt > dailyLimit.remainingUsdt : false;

  const copyAddress = async () => {
    if (!activeWallet) return;
    await navigator.clipboard.writeText(activeWallet.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!liveRates.sell_enabled) {
      setError('خدمة بيع USDT متوقفة مؤقتاً');
      return;
    }
    if (noNetworksEnabled) {
      setError('جميع شبكات الاستقبال متوقفة مؤقتاً من قبل الإدارة');
      return;
    }
    if (!activeWallet) {
      setError(`لا توجد محفظة استقبال نشطة على شبكة ${network} حالياً`);
      return;
    }
    const cleanHash = txHash.trim();
    const validHash =
      network === 'BEP20' ? /^(0x)?[a-fA-F0-9]{64}$/.test(cleanHash) : /^[a-fA-F0-9]{64}$/.test(cleanHash);
    if (!validHash) {
      setError(
        network === 'BEP20'
          ? 'معرف المعاملة (TX Hash) على شبكة BEP20 غير صالح — يبدأ بـ 0x ويتكون من 64 خانة ست عشرية'
          : 'معرف المعاملة (Transaction Hash) على شبكة TRON غير صالح — يجب أن يتكون من 64 خانة ست عشرية'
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

    setSubmitting(true);
    try {
      const idempotencyKey = `sell-${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await fetch('/api/orders/sell', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usdtAmount: numericUsdt,
          network,
          platformWalletId: activeWallet.id,
          txHash: cleanHash,
          recipientFullName,
          recipientBank,
          recipientAccountNumber,
          recipientIban: needsIban ? recipientIban : '',
          idempotencyKey,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; order?: { id: string }; error?: string };
      if (!res.ok || !data.order) {
        setError(data.error || 'تعذر إرسال طلب البيع');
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
      <div className="tl-sell-card rounded-3xl p-5 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-white">سحب الأرباح وبيع USDT</h1>
          <p className="text-xs text-emerald-100/90 mt-1">
            اسحب أرباحك أو رصيد USDT من منصات التداول عبر BEP20 أو TRC20 واستلم المقابل بالدينار في حسابك المصرفي
          </p>
        </div>
        <div className="w-12 h-12 rounded-2xl bg-[#10F5A6] text-[#071022] flex items-center justify-center shrink-0 shadow-lg">
          <ArrowUpRight className="w-6 h-6 stroke-[2.5]" />
        </div>
      </div>

      {/* Daily Limit Summary Banner */}
      {dailyLimit && (
        <div className="tl-glass-card rounded-2xl p-4 space-y-2.5 border border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-white flex items-center gap-1.5">
              <Gauge className="w-4 h-4 text-sky-400" />
              <span>
                {dailyLimit.isVerified ? 'الحد اليومي (حساب موثق)' : 'الحد اليومي (حساب غير موثق)'}
              </span>
            </span>
            <span className="tabular-nums font-extrabold text-sky-300">
              المتاح اليوم: {dailyLimit.remainingUsdt.toFixed(2)} / {dailyLimit.dailyLimitUsdt} USDT
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#071124] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#0E8BFF] to-[#10F5A6]"
              style={{ width: `${dailyLimit.progressPercent}%` }}
            />
          </div>
          {!dailyLimit.isVerified && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>
                وثّق حسابك لرفع الحد اليومي إلى {dailyLimit.verifiedLimitUsdt} USDT
              </span>
              <Link
                href="/account?tab=settings&section=kyc"
                className="inline-flex items-center gap-1 text-[#10F5A6] font-bold hover:underline"
              >
                <BadgeCheck className="w-3.5 h-3.5" />
                <span>توثيق الحساب</span>
              </Link>
            </div>
          )}
        </div>
      )}

      {!liveRates.sell_enabled && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/40 p-4 text-xs text-amber-200 font-semibold">
          خدمة بيع USDT متوقفة مؤقتاً من قبل الإدارة.
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-400/40 p-4 text-xs text-rose-200 font-semibold">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Step 1: USDT Quantity & LYD */}
        <div className="tl-glass-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">1. كمية البيع</h2>
            <span className="text-xs text-sky-300 font-semibold tabular-nums">
              سعر البيع: {Number(liveRates.sell_rate).toFixed(3)} د.ل
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">كمية USDT المرسلة</label>
              <input
                type="number"
                step="0.01"
                min={liveRates.min_order_usdt}
                max={
                  dailyLimit
                    ? Math.min(liveRates.max_order_usdt, dailyLimit.dailyLimitUsdt)
                    : liveRates.max_order_usdt
                }
                required
                dir="ltr"
                value={usdtAmount}
                onChange={(e) => setUsdtAmount(e.target.value)}
                className={`w-full rounded-xl bg-[#071124] border px-3.5 py-3 text-lg font-extrabold text-sky-300 tabular-nums focus:outline-none ${
                  exceedsDailyLimit
                    ? 'border-rose-400 focus:border-rose-400'
                    : 'border-white/15 focus:border-sky-400'
                }`}
              />
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                الحد المسموح للطلب: {liveRates.min_order_usdt} –{' '}
                {dailyLimit ? Math.min(liveRates.max_order_usdt, dailyLimit.remainingUsdt) : liveRates.max_order_usdt} USDT
              </p>
              {exceedsDailyLimit && dailyLimit && (
                <p className="text-[11px] text-rose-300 font-bold mt-1">
                  الكمية تتجاوز الحد اليومي المتبقي ({dailyLimit.remainingUsdt.toFixed(2)} USDT)
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">المبلغ المستحق بالدينار (د.ل)</label>
              <div className="w-full rounded-xl bg-[#071124]/80 border border-sky-400/30 px-3.5 py-3 text-lg font-extrabold text-white tabular-nums flex items-center justify-between">
                <span>{calculatedLyd.toFixed(3)}</span>
                <span className="text-xs text-slate-300">د.ل</span>
              </div>
            </div>
          </div>
        </div>

        {/* Step 2: Network Selection + Platform Wallet & QR Code */}
        <div className="tl-glass-card rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#10F5A6]" />
              <span>2. اختيار الشبكة ومحفظة المنصة</span>
            </h2>
            {!noNetworksEnabled && (
              <span
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                  network === 'BEP20'
                    ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                    : 'bg-emerald-500/15 border-[#10F5A6]/35 text-[#10F5A6]'
                }`}
              >
                {network === 'BEP20' ? 'شبكة BNB (BEP20)' : 'شبكة TRON (TRC20)'}
              </span>
            )}
          </div>

          {noNetworksEnabled ? (
            <div className="rounded-2xl bg-rose-500/15 border border-rose-400/35 p-3.5 text-xs text-rose-200 font-semibold">
              جميع شبكات الاستقبال متوقفة مؤقتاً من قبل الإدارة. يرجى المحاولة لاحقاً.
            </div>
          ) : (
            <>
              <div className={`grid gap-2.5 ${enabledNetworks.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                {enabledNetworks.includes('BEP20') && (
                  <button
                    type="button"
                    onClick={() => {
                      setNetwork('BEP20');
                      const nextW = wallets.find((w) => w.network === 'BEP20');
                      setSelectedWalletId(nextW?.id || '');
                    }}
                    className={`min-h-[60px] h-auto rounded-2xl p-3 border text-right overflow-hidden transition cursor-pointer ${
                      network === 'BEP20'
                        ? 'bg-amber-500/15 border-amber-400 text-white'
                        : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-xs sm:text-sm font-extrabold">BNB Smart Chain</span>
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-[#10F5A6]/15 text-[#10F5A6] border border-[#10F5A6]/30 shrink-0">
                        موصى بها · رسوم أقل
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 font-mono truncate" dir="ltr">
                      BEP20 · العنوان يبدأ بـ 0x
                    </div>
                  </button>
                )}

                {enabledNetworks.includes('TRC20') && (
                  <button
                    type="button"
                    onClick={() => {
                      setNetwork('TRC20');
                      const nextW = wallets.find((w) => w.network === 'TRC20');
                      setSelectedWalletId(nextW?.id || '');
                    }}
                    className={`min-h-[60px] h-auto rounded-2xl p-3 border text-right overflow-hidden transition cursor-pointer ${
                      network === 'TRC20'
                        ? 'bg-emerald-500/15 border-[#10F5A6] text-white'
                        : 'bg-[#071124] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-xs sm:text-sm font-extrabold">TRON Network</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/10 text-slate-300 shrink-0">
                        TRC20
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 font-mono truncate" dir="ltr">
                      TRC20 · العنوان يبدأ بحرف T
                    </div>
                  </button>
                )}
              </div>

              {networkWallets.length > 1 && (
                <select
                  value={activeWallet?.id || ''}
                  onChange={(e) => setSelectedWalletId(e.target.value)}
                  className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-xs text-white"
                >
                  {networkWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </select>
              )}

              {activeWallet ? (
                <div className="flex flex-col sm:flex-row items-center gap-4 rounded-2xl bg-[#071124] border border-sky-400/25 p-4">
                  {activeWallet.qr_code_url && (
                    <div className="p-2 rounded-2xl bg-white shrink-0">
                      <img
                        src={activeWallet.qr_code_url}
                        alt={`QR محفظة ${activeWallet.label}`}
                        className="w-32 h-32 object-contain"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-2 text-center sm:text-right">
                    <p className="text-xs font-bold text-sky-300">{activeWallet.label}</p>
                    <div
                      dir="ltr"
                      data-copyable="true"
                      className="p-2.5 rounded-xl bg-[#0B1730] border border-white/10 font-mono text-xs text-white break-all"
                    >
                      {activeWallet.address}
                    </div>
                    <button
                      type="button"
                      onClick={copyAddress}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-500/20 border border-sky-400/35 text-xs font-bold text-sky-200 hover:bg-sky-500/30 transition cursor-pointer"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-[#10F5A6]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'تم نسخ العنوان' : 'نسخ عنوان المحفظة'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-amber-300 rounded-xl bg-amber-500/10 border border-amber-400/30 p-3">
                  لا توجد محفظة استقبال نشطة على شبكة {network} حالياً.
                </p>
              )}
            </>
          )}
        </div>

        {/* Step 3: TX Hash & Libyan Bank Recipient */}
        <div className="tl-glass-card rounded-3xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Landmark className="w-4 h-4 text-sky-400" />
            <span>3. بيانات التحويل والحساب المستلم</span>
          </h2>

          <div>
            <label className="block text-xs text-slate-300 mb-1.5">
              {network === 'BEP20'
                ? 'معرف المعاملة (BEP20 TX Hash - يبدأ بـ 0x) *'
                : 'معرف المعاملة (TRON TX Hash - 64 خانة) *'}
            </label>
            <div className="relative">
              <Hash className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
              <input
                type="text"
                required
                dir="ltr"
                value={txHash}
                onChange={(e) => setTxHash(e.target.value.trim())}
                placeholder={
                  network === 'BEP20'
                    ? '0x... (66-character BSC TX Hash)'
                    : '64-character TRON TX Hash'
                }
                className="w-full rounded-xl bg-[#071124] border border-white/15 pl-10 pr-3.5 py-2.5 text-xs font-mono text-white text-left focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">الاسم الثلاثي لصاحب الحساب *</label>
              <input
                type="text"
                required
                value={recipientFullName}
                onChange={(e) => setRecipientFullName(e.target.value)}
                placeholder="الاسم الثلاثي كما في المصرف"
                className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-sky-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">المصرف *</label>
              <input
                type="text"
                required
                value={recipientBank}
                onChange={(e) => setRecipientBank(e.target.value)}
                placeholder="مثال: مصرف التجارة والتنمية"
                className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1.5">رقم الحساب المصرفي *</label>
            <input
              type="text"
              required
              dir="ltr"
              value={recipientAccountNumber}
              onChange={(e) => setRecipientAccountNumber(e.target.value)}
              placeholder="00123456789"
              className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white font-mono text-left focus:outline-none focus:border-sky-400"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              id="needs-iban"
              type="checkbox"
              checked={needsIban}
              onChange={(e) => setNeedsIban(e.target.checked)}
              className="w-4 h-4 rounded accent-sky-500"
            />
            <label htmlFor="needs-iban" className="text-xs text-slate-300 cursor-pointer">
              إضافة رقم IBAN (عند الحاجة للتحويل بين المصارف)
            </label>
          </div>

          {needsIban && (
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">رقم الآيبان (IBAN)</label>
              <input
                type="text"
                dir="ltr"
                value={recipientIban}
                onChange={(e) => setRecipientIban(e.target.value.toUpperCase())}
                placeholder="LY..."
                className="w-full rounded-xl bg-[#071124] border border-white/15 px-3.5 py-2.5 text-sm text-white font-mono text-left focus:outline-none focus:border-sky-400"
              />
            </div>
          )}

          <div className="rounded-xl bg-[#071124] border border-white/10 p-3 flex items-center gap-2.5 text-xs text-slate-300">
            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
            <span>
              يتم التحقق من وصول المعاملة على شبكة {network === 'BEP20' ? 'BNB Smart Chain (BEP20)' : 'TRON (TRC20)'} يدوياً بواسطة المشرفين ثم تحويل الدينار الليبي لحسابك المصرفي.
            </span>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || !liveRates.sell_enabled || noNetworksEnabled || !activeWallet}
          className="w-full min-h-[54px] h-auto px-4 py-3.5 rounded-2xl bg-gradient-to-r from-[#0E8BFF] to-[#0043BD] text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-xl hover:brightness-105 disabled:opacity-60 overflow-hidden transition cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              <span>جاري إرسال طلب السحب...</span>
            </>
          ) : (
            <span>إرسال طلب سحب الأرباح للمراجعة</span>
          )}
        </button>
      </form>
    </div>
  );
}
