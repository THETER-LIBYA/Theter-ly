'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  CandlestickChart,
  CheckCircle2,
  ChevronLeft,
  Clock,
  FileText,
  Headphones,
  History,
  Info,
  PauseCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  User as UserIcon,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { AppShell } from './AppShell';
import { PlatformLogo } from './PlatformLogo';
import { formatNumberEn, formatTripoliDateParts } from '@/lib/format';
import { buildDefaultTradingPlatforms, parsePlatformOrderMeta } from '@/lib/platforms';
import { isWalletFundedBuyOrder } from '@/lib/wallet';
import type {
  DailyLimitSummary,
  ExchangeRates,
  Order,
  SiteContent,
  TradingPlatform,
  User,
} from '@/lib/types';

interface HomeDashboardProps {
  initialRates: ExchangeRates;
  siteContent: SiteContent;
  user: User | null;
  recentOrders: Order[];
  unreadNotifications: number;
  dailyLimit?: DailyLimitSummary;
  walletBalanceLyd?: number;
  platforms?: TradingPlatform[];
  isGuest?: boolean;
}

const ORDER_STATUS_META: Record<
  string,
  { label: string; bg: string; text: string; border: string }
> = {
  completed: {
    label: 'مكتملة',
    bg: 'bg-[#064E3B]/80',
    text: 'text-[#10F5A6]',
    border: 'border-[#10F5A6]/35',
  },
  approved: {
    label: 'معتمد',
    bg: 'bg-sky-950/80',
    text: 'text-sky-300',
    border: 'border-sky-400/35',
  },
  under_review: {
    label: 'تحت المراجعة',
    bg: 'bg-amber-950/80',
    text: 'text-amber-300',
    border: 'border-amber-400/35',
  },
  pending_review: {
    label: 'قيد المراجعة',
    bg: 'bg-amber-950/70',
    text: 'text-amber-300',
    border: 'border-amber-400/30',
  },
  needs_edit: {
    label: 'يتطلب تعديل',
    bg: 'bg-orange-950/80',
    text: 'text-orange-300',
    border: 'border-orange-400/35',
  },
  rejected: {
    label: 'مرفوضة',
    bg: 'bg-rose-950/80',
    text: 'text-rose-300',
    border: 'border-rose-400/35',
  },
  cancelled: {
    label: 'ملغاة',
    bg: 'bg-slate-800/80',
    text: 'text-slate-300',
    border: 'border-slate-600/40',
  },
};

function formatOrderDate(iso: string) {
  return formatTripoliDateParts(iso);
}

function formatMethodLabel(order: Order) {
  const meta = parsePlatformOrderMeta(order);
  if (order.type === 'sell') {
    return order.network === 'BEP20' ? 'سحب أرباح · BEP20' : 'سحب أرباح · TRC20';
  }
  const destHint = meta.deliveryMode === 'uid' ? 'UID' : order.network;
  if (meta.platformName) {
    return `${meta.platformName} · ${destHint}`;
  }
  if (isWalletFundedBuyOrder(order)) return `من المحفظة · ${destHint}`;
  if (order.payment_method === 'lypay') return 'LYPay';
  if (order.payment_method === 'onepay') return 'OnePay';
  return 'تحويل مصرفي';
}

export function HomeDashboard({
  initialRates,
  siteContent,
  user,
  recentOrders,
  unreadNotifications,
  dailyLimit,
  walletBalanceLyd = 0,
  platforms,
  isGuest = false,
}: HomeDashboardProps) {
  const [syncedRates, setSyncedRates] = useState<ExchangeRates | null>(null);
  const rates = syncedRates ?? initialRates;
  const setRates = setSyncedRates;
  const [refreshing, setRefreshing] = useState(false);
  const [pausedNotice, setPausedNotice] = useState<'buy' | 'sell' | 'maintenance' | null>(null);
  const [hoursModalOpen, setHoursModalOpen] = useState(false);

  const visiblePlatforms = useMemo(() => {
    const list =
      platforms && platforms.length > 0
        ? platforms.filter((p) => p.is_active)
        : buildDefaultTradingPlatforms();
    return list.slice(0, 8);
  }, [platforms]);

  useEffect(() => {
    if (!isGuest || user) return;
    try {
      document.cookie = 'tl_guest=1; path=/; SameSite=Lax';
    } catch {
      // Ignore cookie write errors
    }
  }, [isGuest, user]);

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

  const handleRefreshRates = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch('/api/rates?refresh=1');
      if (res.ok) {
        const data = (await res.json()) as { rates?: ExchangeRates };
        if (data.rates) setRates(data.rates);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const canBuy = rates.buy_enabled && !siteContent.maintenance_mode;
  const canSell = rates.sell_enabled && !siteContent.maintenance_mode;

  return (
    <AppShell
      siteContent={siteContent}
      user={user}
      unreadNotifications={unreadNotifications}
      allowGuestNav={Boolean(isGuest)}
    >
      {siteContent.maintenance_mode && (
        <div className="mb-4 rounded-2xl bg-amber-500/15 border border-amber-400/40 p-3.5 text-center text-xs sm:text-sm text-amber-200 font-semibold">
          {siteContent.maintenance_message}
        </div>
      )}

      {user?.kyc_status === 'needs_reverification' && (
        <Link
          href="/account?reverify=1"
          className="mb-4 rounded-2xl bg-rose-500/15 border border-rose-400/45 p-3.5 flex items-center justify-between gap-3 hover:bg-rose-500/20 transition"
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertTriangle className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-rose-200">
                تنبيه: مطلوب إعادة توثيق المستندات (جواز السفر / شهادة الميلاد)
              </p>
              <p className="text-[11px] text-rose-100/85 truncate mt-0.5">
                {user.kyc_note || 'اضغط هنا لإعادة رفع صور واضحة من ملفك الشخصي.'}
              </p>
            </div>
          </div>
          <span className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-500 text-white font-bold text-[11px] inline-flex items-center justify-center whitespace-nowrap shrink-0 overflow-hidden">
            تحديث الآن
          </span>
        </Link>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Primary Column matching Mockup 2 Left visual sequence */}
        <div className="lg:col-span-7 space-y-3.5">
          {/* 1. Main Wallet Card matching Mockup 2 Left */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            aria-label="رصيد محفظتك"
            className="tl-rate-card rounded-3xl p-4 sm:p-5 relative overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 sm:gap-4">
              {/* Right Side: Golden Wallet Monogram Badge */}
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#FDE047] via-[#F5B731] to-[#B46E04] p-[1.5px] shadow-[0_10px_25px_rgba(245,183,49,0.34)] shrink-0">
                <div className="w-full h-full rounded-[14px] bg-[#0B172F] flex flex-col items-center justify-center relative">
                  <Wallet className="w-7 h-7 text-[#F5B731]" />
                  <span className="text-[10px] font-black text-[#FDE047] font-[family-name:var(--font-latin)] -mt-0.5">
                    ZPAY
                  </span>
                </div>
              </div>

              {/* Left Side: LYD Wallet Balance */}
              <div className="flex-1 text-left min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-slate-300">رصيد محفظتك</p>
                <div className="mt-0.5 flex items-baseline justify-end gap-2" dir="ltr">
                  <span className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums tracking-tight font-[family-name:var(--font-latin)] truncate">
                    {user ? Number(walletBalanceLyd).toFixed(2) : '0.00'}
                  </span>
                  <span className="text-sm sm:text-base font-extrabold text-[#F5B731] font-[family-name:var(--font-latin)] shrink-0">
                    LYD
                  </span>
                </div>
                <div className="mt-1.5 inline-flex items-center justify-end gap-2 text-xs font-bold text-[#10F5A6]">
                  <span className="inline-flex items-center gap-1">
                    <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                    <span>متاح للشحن والسحب</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Live prices.ly Exchange Rates Bar */}
            <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-4 sm:gap-6 min-w-0">
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 block whitespace-nowrap">سعر الشحن</span>
                  <span className="text-sm sm:text-base font-extrabold text-[#F5B731] tabular-nums font-[family-name:var(--font-latin)] whitespace-nowrap">
                    {Number(rates.buy_rate).toFixed(3)}{' '}
                    <span className="text-[10px] text-slate-300">د.ل</span>
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-slate-400 block whitespace-nowrap">سحب الأرباح</span>
                  <span className="text-sm sm:text-base font-extrabold text-[#10F5A6] tabular-nums font-[family-name:var(--font-latin)] whitespace-nowrap">
                    {Number(rates.sell_rate).toFixed(3)}{' '}
                    <span className="text-[10px] text-slate-300">د.ل</span>
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRefreshRates}
                className="min-h-[38px] h-auto px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 text-[#F5B731] shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{rates.source === 'manual' ? 'السعر معتمد' : 'تحديث السعر'}</span>
              </button>
            </div>
          </motion.section>

          {/* 2. Two Primary Buttons matching Mockup 2 Left: Top Up Wallet + Operations History */}
          <div className="grid grid-cols-2 gap-3">
            <Link
              href="/wallet"
              className="tl-gold-btn min-h-[50px] h-auto rounded-2xl px-3 py-3 flex items-center justify-center gap-2 font-extrabold text-xs sm:text-sm text-center leading-snug transition active:scale-[0.98] hover:brightness-105"
            >
              <span className="w-5 h-5 rounded-full bg-[#071022] text-[#F5B731] flex items-center justify-center shrink-0">
                <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
              </span>
              <span>شحن المحفظة</span>
            </Link>

            <Link
              href="/orders"
              className="tl-glass-card min-h-[50px] h-auto rounded-2xl px-3 py-3 flex items-center justify-center gap-2 font-bold text-xs sm:text-sm text-white text-center leading-snug hover:border-[#F5B731]/40 transition active:scale-[0.98]"
            >
              <History className="w-4 h-4 text-[#F5B731] shrink-0" />
              <span>سجل العمليات</span>
            </Link>
          </div>

          {/* 3. Hero Trading Account Funding Banner matching Mockup 2 Left */}
          <div className="tl-gold-card rounded-3xl p-4 sm:p-5 relative overflow-hidden min-h-[146px] flex items-center justify-between gap-3">
            {/* Decorative CSS Candlestick Chart Pattern */}
            <div
              className="absolute left-3 bottom-0 top-0 flex items-end gap-2 opacity-30 pointer-events-none select-none"
              aria-hidden="true"
            >
              <span className="w-2 h-12 rounded-t bg-[#10F5A6]" />
              <span className="w-2 h-20 rounded-t bg-[#10F5A6]" />
              <span className="w-2 h-14 rounded-t bg-rose-400" />
              <span className="w-2 h-24 rounded-t bg-[#10F5A6]" />
              <span className="w-2 h-28 rounded-t bg-[#F5B731]" />
              <span className="w-2 h-16 rounded-t bg-[#10F5A6]" />
            </div>

            <div className="relative z-10 space-y-2.5 flex-1 min-w-0">
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white leading-tight">
                  {siteContent.promo_banner_title || 'اشحن حساب تداولك'}
                </h1>
                <p className="text-xs sm:text-sm font-bold text-[#F5B731] mt-1">
                  {siteContent.promo_banner_subtitle || 'وابدأ فرصتك في الأسواق العالمية'}
                </p>
              </div>

              {canBuy ? (
                <Link
                  href="/platforms"
                  className="tl-gold-btn min-h-[42px] h-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full font-extrabold text-xs sm:text-sm overflow-hidden transition active:scale-[0.98]"
                >
                  <span>ابدأ الآن</span>
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setPausedNotice(siteContent.maintenance_mode ? 'maintenance' : 'buy')
                  }
                  className="min-h-[42px] h-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-rose-500/20 border border-rose-400/45 text-rose-200 font-extrabold text-xs sm:text-sm overflow-hidden transition cursor-pointer"
                >
                  <span>الشحن متوقف مؤقتاً</span>
                </button>
              )}
            </div>

            <div className="relative z-10 w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-[#FDE047]/25 to-[#D9920F]/10 border border-[#F5B731]/45 flex items-center justify-center text-[#F5B731] shrink-0 shadow-[0_0_24px_rgba(245,183,49,0.24)]">
              <CandlestickChart className="w-9 h-9 sm:w-10 sm:h-10" />
            </div>
          </div>

          {/* 4. Supported Trading Platforms Grid (4x2 matching Mockup 2 Left) */}
          <section aria-label="المنصات المدعومة" className="space-y-3 pt-1">
            <div className="flex items-center gap-3 px-1">
              <span className="flex-1 h-px bg-gradient-to-r from-transparent to-[#F5B731]/50" />
              <h2 className="text-sm sm:text-base font-extrabold text-[#F5B731] whitespace-nowrap">
                المنصات المدعومة
              </h2>
              <span className="flex-1 h-px bg-gradient-to-l from-transparent to-[#F5B731]/50" />
            </div>

            <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
              {visiblePlatforms.map((platform) => (
                <Link
                  key={platform.id}
                  href={`/buy?platform=${encodeURIComponent(platform.slug)}`}
                  className="tl-platform-tile rounded-2xl py-3 px-1.5 sm:px-2 flex flex-col items-center justify-center gap-2 text-center hover:border-[#F5B731]/55 active:scale-[0.97] transition group min-h-[94px] min-w-0 overflow-hidden"
                >
                  <PlatformLogo platform={platform} size="md" />
                  <span className="text-[11px] font-extrabold text-slate-100 font-[family-name:var(--font-latin)] truncate w-full group-hover:text-[#F5B731] transition">
                    {platform.name}
                  </span>
                </Link>
              ))}
            </div>

            <Link
              href="/platforms"
              className="w-full min-h-[48px] h-auto px-4 py-3 rounded-full bg-[#09142B] border border-[#F5B731]/65 hover:bg-[#F5B731]/10 text-[#F5B731] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 overflow-hidden transition"
            >
              <span>عرض جميع المنصات</span>
              <ArrowLeft className="w-4 h-4 shrink-0" />
            </Link>
          </section>

          {/* 5. Quick Actions: Direct Platform Funding + Sell / Profit Withdrawal */}
          <div className="grid grid-cols-2 gap-3 pt-0.5">
            {canBuy ? (
              <Link
                href="/platforms"
                className="tl-glass-card min-h-[86px] h-auto rounded-2xl p-3.5 flex flex-col justify-between gap-2 border border-[#F5B731]/30 hover:border-[#F5B731]/65 min-w-0 transition active:scale-[0.98]"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="w-8 h-8 rounded-xl bg-[#F5B731]/15 text-[#F5B731] flex items-center justify-center shrink-0">
                    <Zap className="w-4 h-4" />
                  </span>
                  <ChevronLeft className="w-4 h-4 text-[#F5B731] shrink-0" />
                </div>
                <div className="w-full text-right space-y-0.5">
                  <div className="text-[13px] font-extrabold text-white leading-snug">
                    شحن حساب تداول
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    كريبتو وفوركس
                  </div>
                </div>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setPausedNotice(siteContent.maintenance_mode ? 'maintenance' : 'buy')
                }
                className="tl-glass-card min-h-[86px] h-auto rounded-2xl p-3.5 flex flex-col justify-between gap-2 opacity-80 min-w-0 transition cursor-pointer text-right"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="w-8 h-8 rounded-xl bg-rose-500/15 text-rose-300 flex items-center justify-center shrink-0">
                    <ArrowDown className="w-4 h-4" />
                  </span>
                  <ChevronLeft className="w-4 h-4 text-rose-300 shrink-0" />
                </div>
                <div className="w-full text-right space-y-0.5">
                  <div className="text-[13px] font-extrabold text-white leading-snug">
                    الشحن متوقف
                  </div>
                  <div className="text-[11px] text-rose-300 leading-snug">
                    اضغط للتفاصيل
                  </div>
                </div>
              </button>
            )}

            {canSell ? (
              <Link
                href="/sell"
                className="tl-sell-card min-h-[86px] h-auto rounded-2xl p-3.5 flex flex-col justify-between gap-2 hover:border-[#10F5A6]/60 min-w-0 transition active:scale-[0.98]"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="w-8 h-8 rounded-xl bg-[#10F5A6]/15 text-[#10F5A6] flex items-center justify-center shrink-0">
                    <ArrowUp className="w-4 h-4" />
                  </span>
                  <ChevronLeft className="w-4 h-4 text-[#10F5A6] shrink-0" />
                </div>
                <div className="w-full text-right space-y-0.5">
                  <div className="text-[13px] font-extrabold text-white leading-snug">
                    سحب أرباح / بيع
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    استلم بالدينار الليبي
                  </div>
                </div>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setPausedNotice(siteContent.maintenance_mode ? 'maintenance' : 'sell')
                }
                className="tl-sell-card min-h-[86px] h-auto rounded-2xl p-3.5 flex flex-col justify-between gap-2 opacity-80 min-w-0 transition cursor-pointer text-right"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="w-8 h-8 rounded-xl bg-rose-500/15 text-rose-300 flex items-center justify-center shrink-0">
                    <ArrowUpRight className="w-4 h-4" />
                  </span>
                  <ChevronLeft className="w-4 h-4 text-rose-300 shrink-0" />
                </div>
                <div className="w-full text-right space-y-0.5">
                  <div className="text-[13px] font-extrabold text-white leading-snug">
                    السحب متوقف
                  </div>
                  <div className="text-[11px] text-rose-300 leading-snug">
                    اضغط للتفاصيل
                  </div>
                </div>
              </button>
            )}
          </div>

          {/* 6. Account / KYC Status Strip */}
          <Link
            href={
              user
                ? user.kyc_status === 'verified'
                  ? '/account'
                  : '/account?tab=settings&section=kyc'
                : '/login'
            }
            className="tl-glass-card rounded-2xl px-4 py-3 flex items-center justify-between gap-3 hover:border-[#F5B731]/35 transition group"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#FDE047] to-[#D9920F] flex items-center justify-center text-[#071022] font-black shrink-0">
                <UserIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                    {user ? `مرحباً، ${user.full_name}` : 'تصفح كزائر — ZarnixPay'}
                  </span>
                  {user?.kyc_status === 'verified' && (
                    <CheckCircle2 className="w-4 h-4 text-[#10F5A6] shrink-0" />
                  )}
                </div>
                <p
                  className={`text-[11px] font-semibold truncate ${
                    user?.kyc_status === 'needs_reverification'
                      ? 'text-rose-300'
                      : user?.kyc_status === 'pending'
                        ? 'text-amber-300'
                        : 'text-[#10F5A6]'
                  }`}
                >
                  {user
                    ? user.kyc_status === 'verified'
                      ? `حساب موثق · المتاح اليوم ${dailyLimit ? `${dailyLimit.remainingUsdt.toFixed(0)}/${dailyLimit.dailyLimitUsdt}` : '1000'} USDT`
                      : user.kyc_status === 'pending'
                        ? `قيد المراجعة · المتاح اليوم ${dailyLimit ? `${dailyLimit.remainingUsdt.toFixed(0)}/${dailyLimit.dailyLimitUsdt}` : '100'} USDT`
                        : `الحد اليومي ${dailyLimit?.dailyLimitUsdt ?? 100} USDT · وثّق حسابك لرفع الحد`
                    : 'سجّل دخولك برقم الهاتف لشحن حسابات التداول في ثوانٍ'}
                </p>
              </div>
            </div>
            {user ? (
              <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:-translate-x-0.5 transition-transform shrink-0" />
            ) : (
              <span className="min-h-[36px] px-3 py-1.5 rounded-xl tl-gold-btn font-extrabold text-[11px] inline-flex items-center justify-center whitespace-nowrap shrink-0 overflow-hidden">
                دخول / تسجيل
              </span>
            )}
          </Link>

          {/* 7. Daily Working Hours Bar with Info Trigger */}
          <div className="tl-glass-card rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-[#F5B731]/12 border border-[#F5B731]/30 flex items-center justify-center text-[#F5B731] shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white leading-snug">
                  مواعيد العمل للشحن والسحب
                </p>
                <p className="text-[11px] sm:text-xs font-medium text-slate-300 leading-snug mt-0.5 tabular-nums">
                  يومياً من الساعة <span className="text-[#F5B731] font-bold">10 صباحاً</span> إلى{' '}
                  <span className="text-[#F5B731] font-bold">10 مساءً</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setHoursModalOpen(true)}
              aria-label="توضيح التعامل مع الطلبات خارج أوقات الدوام"
              title="توضيح الطلبات خارج أوقات الدوام"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-[#F5B731] flex items-center justify-center transition active:scale-95 shrink-0 cursor-pointer"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>

          {/* 8. Latest Operations (Refactored responsive 2-side card so text never overflows) */}
          <section aria-label="آخر العمليات" className="pt-1">
            <div className="flex items-center justify-between mb-2.5 px-1">
              <div className="flex items-center gap-2 text-white">
                <FileText className="w-4 h-4 text-[#F5B731]" />
                <h2 className="text-sm sm:text-base font-bold">آخر العمليات</h2>
              </div>
              <Link
                href="/orders"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#F5B731] hover:underline transition"
              >
                <span>عرض الكل</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </Link>
            </div>

            {recentOrders.length > 0 ? (
              <div className="space-y-2.5">
                {recentOrders.slice(0, 3).map((order) => {
                  const { dateStr, timeStr } = formatOrderDate(order.created_at);
                  const badge = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.pending_review;
                  const meta = parsePlatformOrderMeta(order);
                  return (
                    <Link
                      key={order.id}
                      href={`/orders/${order.id}`}
                      className="tl-glass-card rounded-2xl px-3.5 py-3 flex items-center justify-between gap-3 hover:border-[#F5B731]/40 transition overflow-hidden"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-full bg-[#F5B731]/12 border border-[#F5B731]/35 flex items-center justify-center text-[#F5B731] shrink-0">
                          {order.type === 'buy' ? (
                            <Zap className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4 text-[#10F5A6]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 text-right">
                          <div className="text-xs sm:text-sm font-bold text-white truncate">
                            {order.type === 'buy'
                              ? meta.platformName
                                ? `شحن ${meta.platformName}`
                                : 'شحن حساب تداول'
                              : 'سحب أرباح (بيع)'}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate mt-0.5 tabular-nums">
                            {formatMethodLabel(order)} · {dateStr} {timeStr}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0 text-left">
                        <div className="text-xs sm:text-sm font-extrabold text-[#F5B731] tabular-nums font-[family-name:var(--font-latin)] whitespace-nowrap">
                          {Number(order.usdt_amount).toFixed(2)} USDT
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${badge.bg} ${badge.text} ${badge.border}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="tl-glass-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">
                    {user ? 'لا توجد عمليات مسجلة بعد' : 'سجل دخولك لمتابعة عملياتك'}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {user
                      ? 'اشحن محفظتك بالدينار ثم اختر منصة التداول لبدء الشحن الفوري.'
                      : 'تحقق برقم هاتفك عبر رمز التحقق لإنشاء ومتابعة طلبات الشحن.'}
                  </p>
                </div>
                {!user ? (
                  <Link
                    href="/login"
                    className="min-h-[40px] px-4 py-2 rounded-xl tl-gold-btn font-bold text-xs inline-flex items-center justify-center whitespace-nowrap shrink-0 overflow-hidden"
                  >
                    تسجيل الدخول
                  </Link>
                ) : canBuy ? (
                  <Link
                    href="/platforms"
                    className="min-h-[40px] px-4 py-2 rounded-xl tl-gold-btn font-bold text-xs inline-flex items-center justify-center whitespace-nowrap shrink-0 overflow-hidden"
                  >
                    ابدأ الشحن
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setPausedNotice(siteContent.maintenance_mode ? 'maintenance' : 'buy')
                    }
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-white/10 text-slate-200 font-bold text-xs inline-flex items-center justify-center whitespace-nowrap shrink-0 hover:bg-white/15 transition overflow-hidden"
                  >
                    التفاصيل
                  </button>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Desktop Companion Panel */}
        <aside className="hidden lg:block lg:col-span-5 space-y-4">
          <div className="tl-glass-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#F5B731]/15 border border-[#F5B731]/35 flex items-center justify-center text-[#F5B731]">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-white">
                  تمويل حسابات التداول العالمية بسهولة
                </h2>
                <p className="text-[11px] text-[#F5B731] font-bold">
                  ZarnixPay — Trade Account Funding
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              اشحن محفظتك بالدينار الليبي عبر LYPay أو OnePay مرة واحدة، ثم اختر منصة العملات الرقمية أو الفوركس التي تتداول بها واشحن حسابك عبر معرّف الحساب (UID) أو عنوان المحفظة (BEP20 / TRC20) بأسعار محدثة لحظياً.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-2xl bg-[#071124] border border-white/10 p-3">
                <div className="text-[11px] text-slate-400">الحد الأدنى للشحن</div>
                <div className="text-base font-bold text-white tabular-nums mt-0.5">
                  {rates.min_order_usdt} USDT
                </div>
              </div>
              <div className="rounded-2xl bg-[#071124] border border-white/10 p-3">
                <div className="text-[11px] text-slate-400">الحد الأقصى للشحن</div>
                <div className="text-base font-bold text-white tabular-nums mt-0.5">
                  {formatNumberEn(rates.max_order_usdt)} USDT
                </div>
              </div>
            </div>
            <div className="border-t border-white/10 pt-3 flex flex-wrap gap-3 text-xs text-slate-300">
              {[
                { slug: 'how-it-works', label: 'آلية الشحن والسحب' },
                { slug: 'about', label: 'من نحن' },
                { slug: 'faq', label: 'الأسئلة الشائعة' },
                { slug: 'terms', label: 'الشروط والأحكام' },
                { slug: 'privacy', label: 'سياسة الخصوصية' },
                { slug: 'risk-disclosure', label: 'الإفصاحات والمخاطر' },
              ]
                .filter((p) => siteContent.public_pages_json?.[p.slug]?.is_visible !== false)
                .map((p, idx, arr) => (
                  <React.Fragment key={p.slug}>
                    <Link href={`/${p.slug}`} className="hover:text-[#F5B731] transition">
                      {p.label}
                    </Link>
                    {idx < arr.length - 1 && <span>·</span>}
                  </React.Fragment>
                ))}
            </div>
          </div>

          <div className="tl-glass-card rounded-3xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">روابط سريعة ومساعدة</h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <Link
                href="/platforms"
                className="min-h-[42px] rounded-xl bg-[#071124] border border-white/10 px-3 py-2.5 text-slate-200 hover:border-[#F5B731]/40 transition flex items-center justify-between gap-2 overflow-hidden"
              >
                <span className="truncate">جميع المنصات</span>
                <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
              </Link>
              <Link
                href="/contact"
                className="min-h-[42px] rounded-xl bg-[#071124] border border-white/10 px-3 py-2.5 text-slate-200 hover:border-[#F5B731]/40 transition flex items-center justify-between gap-2 overflow-hidden"
              >
                <span className="truncate">الدعم المباشر</span>
                <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
              </Link>
              <Link
                href="/referrals"
                className="min-h-[42px] rounded-xl bg-[#071124] border border-white/10 px-3 py-2.5 text-slate-200 hover:border-[#F5B731]/40 transition flex items-center justify-between gap-2 overflow-hidden"
              >
                <span className="truncate">برنامج الإحالات</span>
                <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
              </Link>
              <Link
                href="/stats"
                className="min-h-[42px] rounded-xl bg-[#071124] border border-white/10 px-3 py-2.5 text-slate-200 hover:border-[#F5B731]/40 transition flex items-center justify-between gap-2 overflow-hidden"
              >
                <span className="truncate">الإحصائيات المباشرة</span>
                <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
              </Link>
            </div>
          </div>
        </aside>
      </div>

      {/* Paused Trading / Maintenance Notice Modal */}
      {pausedNotice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="paused-notice-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-[#09152E] border border-rose-400/35 p-6 shadow-2xl space-y-4 text-center relative">
            <button
              type="button"
              onClick={() => setPausedNotice(null)}
              aria-label="إغلاق"
              className="absolute top-4 left-4 w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-400/35 flex items-center justify-center text-rose-300">
              <PauseCircle className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h3 id="paused-notice-title" className="text-base font-extrabold text-white">
                {pausedNotice === 'maintenance'
                  ? 'المنصة في وضع الصيانة حالياً'
                  : pausedNotice === 'buy'
                    ? 'عمليات الشحن متوقفة مؤقتاً'
                    : 'عمليات السحب متوقفة مؤقتاً'}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {pausedNotice === 'maintenance'
                  ? siteContent.maintenance_message ||
                    'يجري العمل حالياً على صيانة المنصة وتحديث الخدمات، يرجى المحاولة لاحقاً.'
                  : pausedNotice === 'buy'
                    ? 'عذراً، تم إيقاف استقبال طلبات شحن حسابات التداول مؤقتاً من قبل إدارة ZarnixPay. يرجى المحاولة لاحقاً أو متابعة الإشعارات.'
                    : 'عذراً، تم إيقاف استقبال طلبات سحب الأرباح (بيع USDT) مؤقتاً من قبل إدارة ZarnixPay. يرجى المحاولة لاحقاً.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPausedNotice(null)}
                className="flex-1 min-h-[42px] py-2.5 px-4 rounded-xl tl-gold-btn font-extrabold text-xs overflow-hidden"
              >
                حسناً، فهمت
              </button>
              <Link
                href="/contact"
                onClick={() => setPausedNotice(null)}
                className="flex-1 min-h-[42px] py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 overflow-hidden transition"
              >
                <Headphones className="w-3.5 h-3.5 shrink-0" />
                <span>الدعم الفني</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Working Hours & Out-of-Hours Order Protection Modal */}
      {hoursModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="working-hours-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHoursModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.16 }}
            className="w-full max-w-sm rounded-3xl bg-[#09152E] border border-[#F5B731]/35 p-6 shadow-2xl space-y-4 text-center relative"
          >
            <button
              type="button"
              onClick={() => setHoursModalOpen(false)}
              aria-label="إغلاق"
              className="absolute top-3 left-3 min-h-[44px] min-w-[44px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F5B731]/15 border border-[#F5B731]/35 flex items-center justify-center text-[#F5B731]">
              <Clock className="w-7 h-7" />
            </div>

            <div className="space-y-2.5">
              <h3 id="working-hours-modal-title" className="text-base font-extrabold text-white">
                مواعيد العمل والطلبات خارج الدوام
              </h3>
              <p className="text-xs font-semibold text-[#F5B731] tabular-nums">
                يومياً من الساعة 10:00 صباحاً حتى 10:00 مساءً
              </p>
              <p className="text-xs text-slate-200 leading-relaxed">
                حتى في حال قيامك بطلب شحن أو سحب خارج أوقات الدوام المحددة،{' '}
                <span className="text-white font-bold">لن تفقد مالك أبداً</span>؛ يتم تسجيل طلبك وحفظه بأمان في النظام، وسيتم مراجعته وتنفيذه فور بدء الدوام.
              </p>
              <p className="text-xs font-semibold text-[#10F5A6] pt-1">
                شكراً لثقتكم بنا — فريق ZarnixPay
              </p>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setHoursModalOpen(false)}
                className="w-full min-h-[44px] py-2.5 px-5 rounded-xl tl-gold-btn font-extrabold text-xs cursor-pointer overflow-hidden"
              >
                حسناً، فهمت
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AppShell>
  );
}
