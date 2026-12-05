'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  BarChart2,
  Bell,
  CheckCircle2,
  Clock,
  Coins,
  Database,
  Eye,
  Gift,
  Handshake,
  Layers,
  Loader2,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { formatNumberEn } from '@/lib/format';
import { formatUsdFromCents } from '@/lib/referral-math';
import type { CryptoNetwork, NetworkControlSettings, Order, WalletControlSettings } from '@/lib/types';

export interface DailyActivityPoint {
  date: string;
  label: string;
  buyCount: number;
  sellCount: number;
  usdt: number;
  count: number;
  profitLyd: number;
}

export interface AdminOverviewData {
  kpis: {
    totalUsers: number;
    buyOrdersCount: number;
    sellOrdersCount: number;
    pendingOrdersCount: number;
    completedOrdersCount: number;
    rejectedOrdersCount: number;
    totalVolumeUsdt: number;
    totalVolumeLyd: number;
    totalMarginProfitLyd: number;
    pendingTopupsCount?: number;
    totalUserBalancesLyd?: number;
  };
  rates?: {
    buy_enabled: boolean;
    sell_enabled: boolean;
    buy_rate: number;
    sell_rate: number;
    source: string;
  };
  walletSettings?: WalletControlSettings;
  networkSettings?: NetworkControlSettings;
  activeWalletNetworks?: { BEP20: boolean; TRC20: boolean };
  referralsSummary?: {
    isEnabled: boolean;
    requireKycVerified: boolean;
    autoApproveRewards: boolean;
    rewardCents: number;
    qualifyingUsdt: number;
    totalInvited: number;
    pendingRewardsCount: number;
    pendingUsdFormatted: string;
    approvedUsdFormatted: string;
    suspiciousCount: number;
    schemaReady: boolean;
  };
  dailyActivity90d?: DailyActivityPoint[];
  dailyStats: Array<{ date: string; usdt: number; count: number; profitLyd: number }>;
  monthlyStats: Array<{ month: string; usdt: number; count: number; profitLyd: number }>;
  recentOrders?: Order[];
  integrations: {
    supabaseConnected: boolean;
    resalaConnected: boolean;
    vapidEnvConfigured: boolean;
    adminPasscodeEnvConfigured: boolean;
    telegramConfigured?: boolean;
    adminPushSubscriptionsCount?: number;
  };
}

interface AdminOverviewSectionProps {
  overview: AdminOverviewData;
  buyEnabled: boolean;
  sellEnabled: boolean;
  walletTopupEnabled: boolean;
  walletBuyOnly: boolean;
  networkSettings: NetworkControlSettings;
  canEditRates: boolean;
  canManageNetworks: boolean;
  canViewOrders: boolean;
  canManageReferrals?: boolean;
  togglingField:
    | 'buy_enabled'
    | 'sell_enabled'
    | 'wallet_topup_enabled'
    | 'wallet_buy_only'
    | 'bep20_enabled'
    | 'trc20_enabled'
    | 'default_network'
    | 'referral_enabled'
    | null;
  toggleFeedback: { type: 'ok' | 'err'; text: string } | null;
  onToggleTrade: (field: 'buy_enabled' | 'sell_enabled', nextValue: boolean) => Promise<void>;
  onToggleWalletSetting: (
    field: 'wallet_topup_enabled' | 'wallet_buy_only',
    nextValue: boolean
  ) => Promise<void>;
  onToggleNetwork: (
    patch: Partial<Pick<NetworkControlSettings, 'bep20_enabled' | 'trc20_enabled' | 'default_network'>>,
    field: 'bep20_enabled' | 'trc20_enabled' | 'default_network'
  ) => Promise<void>;
  onToggleReferralEnabled?: (nextValue: boolean) => Promise<void>;
  onViewAllOrders: () => void;
  onViewWalletTopups?: () => void;
  onViewReferrals?: () => void;
  onInspectOrder: (orderId: string) => void;
}

const STATUS_BADGE: Record<
  string,
  { label: string; cls: string; icon: React.ComponentType<{ className?: string }> }
> = {
  pending_review: {
    label: 'قيد المراجعة',
    cls: 'bg-amber-500/20 border-amber-400/35 text-amber-300',
    icon: Clock,
  },
  under_review: {
    label: 'تحت المراجعة',
    cls: 'bg-amber-500/20 border-amber-400/35 text-amber-300',
    icon: Clock,
  },
  needs_edit: {
    label: 'يتطلب تعديل',
    cls: 'bg-orange-500/20 border-orange-400/35 text-orange-300',
    icon: ShieldAlert,
  },
  approved: {
    label: 'معتمد',
    cls: 'bg-sky-500/20 border-sky-400/35 text-sky-300',
    icon: CheckCircle2,
  },
  completed: {
    label: 'مكتملة',
    cls: 'bg-emerald-500/20 border-emerald-400/35 text-[#10F5A6]',
    icon: CheckCircle2,
  },
  rejected: {
    label: 'مرفوضة',
    cls: 'bg-rose-500/20 border-rose-400/35 text-rose-300',
    icon: XCircle,
  },
  cancelled: {
    label: 'ملغاة',
    cls: 'bg-slate-700/40 border-slate-500/30 text-slate-300',
    icon: Ban,
  },
};

function formatCompactTripoliDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dp = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Tripoli',
    day: '2-digit',
    month: '2-digit',
  }).format(d);
  const tp = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Tripoli',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
  return `${dp} - ${tp}`;
}

function buildSmoothSplinePath(
  points: Array<{ x: number; y: number }>,
  minY: number,
  maxY: number
): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  const clampY = (val: number) => Math.max(minY, Math.min(maxY, val));

  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);

    path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return path;
}

export function AdminOverviewSection({
  overview,
  buyEnabled,
  sellEnabled,
  walletTopupEnabled,
  walletBuyOnly,
  networkSettings,
  canEditRates,
  canManageNetworks,
  canViewOrders,
  canManageReferrals = false,
  togglingField,
  toggleFeedback,
  onToggleTrade,
  onToggleWalletSetting,
  onToggleNetwork,
  onToggleReferralEnabled,
  onViewAllOrders,
  onViewWalletTopups,
  onViewReferrals,
  onInspectOrder,
}: AdminOverviewSectionProps) {
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('7d');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const formattedUsdt = useMemo(
    () =>
      new Intl.NumberFormat('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(overview.kpis.totalVolumeUsdt || 0),
    [overview.kpis.totalVolumeUsdt]
  );

  const chartSeries = useMemo<DailyActivityPoint[]>(() => {
    const base = overview.dailyActivity90d || [];
    const sliceLen = range === '7d' ? 7 : range === '30d' ? 30 : 90;
    if (base.length > 0) {
      return base.slice(-sliceLen);
    }
    // Fallback if dailyActivity90d is unavailable
    return (overview.dailyStats || []).slice(-sliceLen).map((d) => ({
      date: d.date,
      label: d.date.slice(5).split('-').reverse().join('/'),
      buyCount: d.count,
      sellCount: 0,
      usdt: d.usdt,
      count: d.count,
      profitLyd: d.profitLyd,
    }));
  }, [overview.dailyActivity90d, overview.dailyStats, range]);

  // SVG Chart geometry
  const svgW = 640;
  const svgH = 225;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const plotW = svgW - padLeft - padRight;
  const plotH = svgH - padTop - padBottom;
  const baselineY = padTop + plotH;

  const maxMetric = useMemo(() => {
    let highest = 0;
    for (const p of chartSeries) {
      highest = Math.max(highest, p.buyCount, p.sellCount);
    }
    if (highest <= 4) return 4;
    return Math.ceil(highest / 4) * 4;
  }, [chartSeries]);

  const yTicks = useMemo(() => {
    const step = maxMetric / 4;
    return [0, step, step * 2, step * 3, maxMetric];
  }, [maxMetric]);

  const { buyPoints, sellPoints, buyLine, buyArea, sellLine, sellArea } = useMemo(() => {
    if (chartSeries.length === 0) {
      return {
        buyPoints: [] as Array<{ x: number; y: number }>,
        sellPoints: [] as Array<{ x: number; y: number }>,
        buyLine: '',
        buyArea: '',
        sellLine: '',
        sellArea: '',
      };
    }

    const n = chartSeries.length;
    const xStep = n > 1 ? plotW / (n - 1) : 0;

    const bPts = chartSeries.map((pt, idx) => ({
      x: n > 1 ? padLeft + idx * xStep : padLeft + plotW / 2,
      y: padTop + plotH - (pt.buyCount / maxMetric) * plotH,
    }));
    const sPts = chartSeries.map((pt, idx) => ({
      x: n > 1 ? padLeft + idx * xStep : padLeft + plotW / 2,
      y: padTop + plotH - (pt.sellCount / maxMetric) * plotH,
    }));

    const bLine = buildSmoothSplinePath(bPts, padTop, baselineY);
    const sLine = buildSmoothSplinePath(sPts, padTop, baselineY);

    const bArea = bLine
      ? `${bLine} L ${bPts[bPts.length - 1].x.toFixed(2)} ${baselineY} L ${bPts[0].x.toFixed(2)} ${baselineY} Z`
      : '';
    const sArea = sLine
      ? `${sLine} L ${sPts[sPts.length - 1].x.toFixed(2)} ${baselineY} L ${sPts[0].x.toFixed(2)} ${baselineY} Z`
      : '';

    return {
      buyPoints: bPts,
      sellPoints: sPts,
      buyLine: bLine,
      buyArea: bArea,
      sellLine: sLine,
      sellArea: sArea,
    };
  }, [chartSeries, maxMetric, plotW, plotH, padLeft, padTop, baselineY]);

  const xLabelStride = range === '7d' ? 1 : range === '30d' ? 5 : 15;
  const hoveredPoint = hoveredIdx !== null ? chartSeries[hoveredIdx] : null;
  const recentOrders = (overview.recentOrders || []).slice(0, 5);

  return (
    <div className="space-y-4">
      {/* Row 1: 4 Gradient KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiGradientCard
          label="إجمالي العملاء"
          value={formatNumberEn(overview.kpis.totalUsers)}
          icon={Users}
          gradientClass="from-[#0C3584] via-[#0B2358] to-[#08153A] border-sky-400/25 shadow-[0_12px_30px_-12px_rgba(12,53,132,0.65)]"
        />
        <KpiGradientCard
          label="عمليات الشراء"
          value={formatNumberEn(overview.kpis.buyOrdersCount)}
          icon={ShoppingCart}
          gradientClass="from-[#0E74E8] via-[#0A53BD] to-[#08388A] border-sky-300/35 shadow-[0_12px_30px_-12px_rgba(14,116,232,0.6)]"
        />
        <KpiGradientCard
          label="عمليات البيع"
          value={formatNumberEn(overview.kpis.sellOrdersCount)}
          icon={Handshake}
          gradientClass="from-[#0C8C68] via-[#08634B] to-[#053E31] border-emerald-400/30 shadow-[0_12px_30px_-12px_rgba(12,140,104,0.55)]"
        />
        <KpiGradientCard
          label="حجم التداول (USDT)"
          value={formattedUsdt}
          icon={TrendingUp}
          gradientClass="from-[#4E25BD] via-[#3A1B8E] to-[#261162] border-violet-400/35 shadow-[0_12px_30px_-12px_rgba(78,37,189,0.6)]"
        />
      </div>

      {/* Row 2: Trading Controls (Right in RTL) + Daily Activity Spline Chart (Left in RTL) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Independent Buy / Sell Controls */}
        <section
          aria-label="التحكم في عمليات التداول"
          className="xl:col-span-5 rounded-2xl border border-sky-400/35 bg-gradient-to-b from-[#0E4299]/40 via-[#08152F] to-[#071124] p-5 shadow-[0_0_28px_rgba(13,139,255,0.14)] flex flex-col justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-[#10F5A6] shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                التحكم في عمليات التداول
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                يمكنك إيقاف أو تفعيل عمليات الشراء والبيع بشكل مستقل
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* Buy Toggle Tile */}
            <TradingToggleTile
              title="الشراء"
              subtitle="(شراء USDT)"
              icon={ShoppingCart}
              enabled={buyEnabled}
              busy={togglingField === 'buy_enabled'}
              disabled={!canEditRates || togglingField !== null}
              onToggle={() => void onToggleTrade('buy_enabled', !buyEnabled)}
            />

            {/* Sell Toggle Tile */}
            <TradingToggleTile
              title="البيع"
              subtitle="(بيع USDT)"
              icon={ArrowLeftRight}
              enabled={sellEnabled}
              busy={togglingField === 'sell_enabled'}
              disabled={!canEditRates || togglingField !== null}
              onToggle={() => void onToggleTrade('sell_enabled', !sellEnabled)}
            />

            {/* Wallet Top-up Toggle Tile */}
            <TradingToggleTile
              title="شحن المحفظة"
              subtitle="(LYD Top-Up)"
              icon={Wallet}
              enabled={walletTopupEnabled}
              busy={togglingField === 'wallet_topup_enabled'}
              disabled={!canEditRates || togglingField !== null}
              onToggle={() => void onToggleWalletSetting('wallet_topup_enabled', !walletTopupEnabled)}
            />
          </div>

          {/* Wallet Buy Mode + Pending Top-ups Quick Strip */}
          <div className="rounded-xl bg-[#040B1A]/80 border border-white/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white">الشراء عبر رصيد المحفظة فقط</div>
                <div className="text-[10px] text-slate-400">
                  {walletBuyOnly
                    ? 'مفعّل: العميل يشحن المحفظة أولاً ثم يشتري USDT مباشرة'
                    : 'اختياري: يتيح للعميل الشراء من المحفظة أو بالتحويل المباشر'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={walletBuyOnly}
                disabled={!canEditRates || togglingField !== null}
                onClick={() => void onToggleWalletSetting('wallet_buy_only', !walletBuyOnly)}
                dir="ltr"
                className={`relative w-12 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 disabled:opacity-60 cursor-pointer ${
                  walletBuyOnly ? 'bg-[#0FB981]' : 'bg-slate-600/80'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full bg-white shadow transition-transform flex items-center justify-center ${
                    walletBuyOnly ? 'translate-x-6' : 'translate-x-0'
                  }`}
                >
                  {togglingField === 'wallet_buy_only' && (
                    <Loader2 className="w-3 h-3 animate-spin text-slate-700" />
                  )}
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
              <div className="flex items-center gap-3 tabular-nums">
                <span className="text-slate-300">
                  أرصدة العملاء:{' '}
                  <strong className="text-[#10F5A6]">
                    {Number(overview.kpis.totalUserBalancesLyd || 0).toFixed(3)} د.ل
                  </strong>
                </span>
                <span className="text-amber-300 font-bold">
                  طلبات شحن معلّقة: {overview.kpis.pendingTopupsCount || 0}
                </span>
              </div>
              {canViewOrders && onViewWalletTopups && (
                <button
                  type="button"
                  onClick={onViewWalletTopups}
                  className="px-2.5 py-1 rounded-lg bg-[#10F5A6]/15 border border-[#10F5A6]/35 text-[#10F5A6] font-bold inline-flex items-center gap-1 hover:bg-[#10F5A6]/25 transition cursor-pointer"
                >
                  <Coins className="w-3 h-3" />
                  <span>مراجعة الشحن</span>
                </button>
              )}
            </div>
          </div>

          {/* Dual-Network Control Strip (BNB BEP20 + TRON TRC20) */}
          <div className="rounded-xl bg-[#040B1A]/80 border border-white/10 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-white">شبكات التحويل المعتمدة (BEP20 / TRC20)</div>
              <div className="flex items-center gap-1" dir="ltr">
                {(['BEP20', 'TRC20'] as CryptoNetwork[]).map((net) => {
                  const netEnabled =
                    net === 'BEP20' ? networkSettings.bep20_enabled : networkSettings.trc20_enabled;
                  const isDefault = networkSettings.default_network === net;
                  return (
                    <button
                      key={net}
                      type="button"
                      disabled={!canManageNetworks || togglingField !== null || !netEnabled}
                      onClick={() => void onToggleNetwork({ default_network: net }, 'default_network')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-extrabold border transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        isDefault
                          ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                          : 'bg-[#081226] border-white/10 text-slate-400 hover:text-white'
                      }`}
                      title={`تعيين ${net} كشبكة افتراضية`}
                    >
                      {isDefault ? `★ ${net}` : net}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="rounded-lg bg-[#081226] border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold text-white flex items-center gap-1.5">
                    <span>BNB (BEP20)</span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px]">
                      رسوم منخفضة
                    </span>
                  </div>
                  {networkSettings.bep20_enabled &&
                    overview.activeWalletNetworks &&
                    !overview.activeWalletNetworks.BEP20 && (
                      <div className="text-[10px] text-amber-300 mt-0.5">
                        لا توجد محفظة استقبال BEP20 نشطة
                      </div>
                    )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={networkSettings.bep20_enabled}
                  aria-label="تفعيل شبكة BNB BEP20"
                  disabled={!canManageNetworks || togglingField !== null}
                  onClick={() =>
                    void onToggleNetwork(
                      { bep20_enabled: !networkSettings.bep20_enabled },
                      'bep20_enabled'
                    )
                  }
                  dir="ltr"
                  className={`relative w-10 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 disabled:opacity-60 cursor-pointer ${
                    networkSettings.bep20_enabled ? 'bg-[#0FB981]' : 'bg-slate-600/80'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full bg-white shadow transition-transform flex items-center justify-center ${
                      networkSettings.bep20_enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  >
                    {togglingField === 'bep20_enabled' && (
                      <Loader2 className="w-2.5 h-2.5 animate-spin text-slate-700" />
                    )}
                  </span>
                </button>
              </div>

              <div className="rounded-lg bg-[#081226] border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold text-white">TRON (TRC20)</div>
                  {networkSettings.trc20_enabled &&
                    overview.activeWalletNetworks &&
                    !overview.activeWalletNetworks.TRC20 && (
                      <div className="text-[10px] text-amber-300 mt-0.5">
                        لا توجد محفظة استقبال TRC20 نشطة
                      </div>
                    )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={networkSettings.trc20_enabled}
                  aria-label="تفعيل شبكة TRON TRC20"
                  disabled={!canManageNetworks || togglingField !== null}
                  onClick={() =>
                    void onToggleNetwork(
                      { trc20_enabled: !networkSettings.trc20_enabled },
                      'trc20_enabled'
                    )
                  }
                  dir="ltr"
                  className={`relative w-10 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 disabled:opacity-60 cursor-pointer ${
                    networkSettings.trc20_enabled ? 'bg-[#0FB981]' : 'bg-slate-600/80'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full bg-white shadow transition-transform flex items-center justify-center ${
                      networkSettings.trc20_enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  >
                    {togglingField === 'trc20_enabled' && (
                      <Loader2 className="w-2.5 h-2.5 animate-spin text-slate-700" />
                    )}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {!canEditRates ? (
            <p className="text-[11px] text-amber-300/90 text-center">
              تعديل حالة الشراء والبيع يتطلب صلاحية إدارة التسعير.
            </p>
          ) : toggleFeedback ? (
            <div
              className={`rounded-xl px-3 py-2 text-[11px] font-bold text-center border ${
                toggleFeedback.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-400/30 text-[#10F5A6]'
                  : 'bg-rose-500/10 border-rose-400/30 text-rose-300'
              }`}
            >
              {toggleFeedback.text}
            </div>
          ) : (
            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-white/10">
              <span>الشراء: {buyEnabled ? 'متاح' : 'موقوف'}</span>
              <span>البيع: {sellEnabled ? 'متاح' : 'موقوف'}</span>
              <span>الشحن: {walletTopupEnabled ? 'متاح' : 'موقوف'}</span>
            </div>
          )}

          {/* Referral Program Control Strip */}
          {canManageReferrals && overview.referralsSummary && (
            <div className="rounded-xl bg-[#040B1A]/90 border border-[#10F5A6]/30 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-[#10F5A6]/35 flex items-center justify-center text-[#10F5A6] shrink-0">
                    <Gift className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-white truncate">
                      برنامج الإحالات والمكافآت
                    </div>
                    <div className="text-[10px] text-slate-300 truncate">
                      ${formatUsdFromCents(overview.referralsSummary.rewardCents)} /{' '}
                      {overview.referralsSummary.qualifyingUsdt} USDT{' '}
                      {overview.referralsSummary.requireKycVerified ? '· يشترط توثيق KYC' : ''}
                    </div>
                  </div>
                </div>

                {onToggleReferralEnabled && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={overview.referralsSummary.isEnabled}
                    aria-label="تشغيل أو إيقاف برنامج الإحالات"
                    disabled={togglingField !== null}
                    onClick={() =>
                      void onToggleReferralEnabled(!overview.referralsSummary!.isEnabled)
                    }
                    dir="ltr"
                    className={`relative w-12 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 disabled:opacity-60 cursor-pointer ${
                      overview.referralsSummary.isEnabled ? 'bg-[#0FB981]' : 'bg-slate-600/80'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full bg-white shadow transition-transform flex items-center justify-center ${
                        overview.referralsSummary.isEnabled ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    >
                      {togglingField === 'referral_enabled' && (
                        <Loader2 className="w-3 h-3 animate-spin text-slate-700" />
                      )}
                    </span>
                  </button>
                )}
              </div>

              {!overview.referralsSummary.schemaReady && (
                <div className="rounded-lg bg-amber-500/15 border border-amber-400/35 px-2.5 py-2 text-[10px] text-amber-200 font-bold leading-relaxed">
                  ملاحظة Supabase: شغّل ملف الترحيل <code>006_referral_program.sql</code> في SQL Editor لحفظ تغييرات الإحالات.
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
                <div className="rounded-lg bg-[#081226] border border-white/10 py-1.5 px-2">
                  <div className="text-slate-400">المدعوون</div>
                  <div className="text-xs font-extrabold text-white tabular-nums mt-0.5">
                    {overview.referralsSummary.totalInvited}
                  </div>
                </div>
                <div className="rounded-lg bg-[#081226] border border-white/10 py-1.5 px-2">
                  <div className="text-slate-400">مكافآت معلقة</div>
                  <div className="text-xs font-extrabold text-amber-300 tabular-nums mt-0.5">
                    {overview.referralsSummary.pendingRewardsCount} (${overview.referralsSummary.pendingUsdFormatted})
                  </div>
                </div>
                <div className="rounded-lg bg-[#081226] border border-white/10 py-1.5 px-2">
                  <div className="text-slate-400">معتمد</div>
                  <div className="text-xs font-extrabold text-[#10F5A6] tabular-nums mt-0.5" dir="ltr">
                    ${overview.referralsSummary.approvedUsdFormatted}
                  </div>
                </div>
              </div>

              {onViewReferrals && (
                <button
                  type="button"
                  onClick={onViewReferrals}
                  className="w-full py-2 px-3 rounded-xl bg-[#10F5A6]/15 hover:bg-[#10F5A6]/25 border border-[#10F5A6]/40 text-[#10F5A6] text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>فتح لوحة التحكم بالإحالات والمكافآت</span>
                </button>
              )}
            </div>
          )}
        </section>

        {/* Daily Activity Dual Spline Chart */}
        <section
          aria-label="النشاط اليومي"
          className="xl:col-span-7 rounded-2xl bg-[#081226] border border-white/10 p-5 flex flex-col justify-between"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400">
                <BarChart2 className="w-4 h-4" />
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">النشاط اليومي</h2>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-200 font-semibold">
                <span className="w-2.5 h-2.5 rounded-full bg-[#10F5A6] shadow-[0_0_8px_#10F5A6]" />
                <span>طلبات البيع</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-200 font-semibold">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0D8BFF] shadow-[0_0_8px_#0D8BFF]" />
                <span>طلبات الشراء</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: '7d', label: '7 أيام' },
                  { id: '30d', label: '30 يوم' },
                  { id: '90d', label: '90 يوم' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setRange(item.id);
                    setHoveredIdx(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    range === item.id
                      ? 'bg-[#0E74E8] text-white shadow-[0_6px_16px_rgba(14,116,232,0.4)]'
                      : 'bg-[#0E1C38] text-slate-300 border border-white/10 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive SVG Chart Container */}
          <div className="relative w-full" dir="ltr">
            {hoveredPoint && hoveredIdx !== null && (
              <div
                className="absolute top-1 left-12 z-10 pointer-events-none rounded-xl bg-[#040B1A]/95 border border-sky-400/35 px-3 py-2 text-[11px] shadow-xl backdrop-blur-md space-y-0.5"
                dir="rtl"
              >
                <div className="font-mono font-bold text-slate-200">{hoveredPoint.date}</div>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-sky-300 font-bold">
                    شراء: {hoveredPoint.buyCount}
                  </span>
                  <span className="text-[#10F5A6] font-bold">
                    بيع: {hoveredPoint.sellCount}
                  </span>
                  <span className="text-slate-300">
                    ({hoveredPoint.usdt.toFixed(0)} USDT)
                  </span>
                </div>
              </div>
            )}

            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-52 sm:h-56 overflow-visible select-none"
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <defs>
                <linearGradient id="adminBuyFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0D8BFF" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#0D8BFF" stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id="adminSellFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10F5A6" stopOpacity="0.30" />
                  <stop offset="100%" stopColor="#10F5A6" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines & Y-Axis Ticks */}
              {yTicks.map((tick) => {
                const y = padTop + plotH - (tick / maxMetric) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgW - padRight}
                      y2={y}
                      stroke="rgba(148, 163, 184, 0.14)"
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 10}
                      y={y + 4}
                      textAnchor="end"
                      fill="#94A3B8"
                      fontSize="11"
                      fontFamily="var(--font-mono-num), monospace"
                    >
                      {Math.round(tick)}
                    </text>
                  </g>
                );
              })}

              {/* Vertical Gridlines & X-Axis Date Labels */}
              {chartSeries.map((pt, idx) => {
                const ptCoord = buyPoints[idx];
                if (!ptCoord) return null;
                const showLabel =
                  idx % xLabelStride === 0 || idx === chartSeries.length - 1;
                return (
                  <g key={pt.date}>
                    {showLabel && (
                      <>
                        <line
                          x1={ptCoord.x}
                          y1={padTop}
                          x2={ptCoord.x}
                          y2={baselineY}
                          stroke="rgba(148, 163, 184, 0.08)"
                          strokeWidth="1"
                        />
                        <text
                          x={ptCoord.x}
                          y={baselineY + 20}
                          textAnchor="middle"
                          fill="#94A3B8"
                          fontSize="11"
                          fontFamily="var(--font-mono-num), monospace"
                        >
                          {pt.label}
                        </text>
                      </>
                    )}
                  </g>
                );
              })}

              {/* Area Fills */}
              {buyArea && <path d={buyArea} fill="url(#adminBuyFill)" />}
              {sellArea && <path d={sellArea} fill="url(#adminSellFill)" />}

              {/* Spline Strokes */}
              {buyLine && (
                <path
                  d={buyLine}
                  fill="none"
                  stroke="#0D8BFF"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              )}
              {sellLine && (
                <path
                  d={sellLine}
                  fill="none"
                  stroke="#10F5A6"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              )}

              {/* Hover Crosshair */}
              {hoveredIdx !== null && buyPoints[hoveredIdx] && (
                <line
                  x1={buyPoints[hoveredIdx].x}
                  y1={padTop}
                  x2={buyPoints[hoveredIdx].x}
                  y2={baselineY}
                  stroke="rgba(255,255,255,0.28)"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              )}

              {/* Data Points */}
              {chartSeries.map((pt, idx) => {
                const bp = buyPoints[idx];
                const sp = sellPoints[idx];
                if (!bp || !sp) return null;
                const showDot = range === '7d' || hoveredIdx === idx;
                return (
                  <g key={`${pt.date}-pts`}>
                    {showDot && (
                      <>
                        <circle
                          cx={bp.x}
                          cy={bp.y}
                          r={hoveredIdx === idx ? 5.5 : 4}
                          fill="#0D8BFF"
                          stroke="#040B1A"
                          strokeWidth="1.5"
                        />
                        <circle
                          cx={sp.x}
                          cy={sp.y}
                          r={hoveredIdx === idx ? 5.5 : 4}
                          fill="#10F5A6"
                          stroke="#040B1A"
                          strokeWidth="1.5"
                        />
                      </>
                    )}
                    {/* Invisible wider hover target */}
                    <rect
                      x={bp.x - Math.max(6, plotW / Math.max(2, chartSeries.length) / 2)}
                      y={padTop}
                      width={Math.max(12, plotW / Math.max(1, chartSeries.length))}
                      height={plotH}
                      fill="transparent"
                      className="cursor-crosshair"
                      onMouseEnter={() => setHoveredIdx(idx)}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      </div>

      {/* Row 3: Service Status (Right in RTL) + Recent Orders Table (Left in RTL) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Service Health Status */}
        <section
          aria-label="حالة الخدمات"
          className="xl:col-span-5 rounded-2xl bg-[#081226] border border-white/10 p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2 border-b border-white/10 pb-3">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400">
              <Activity className="w-4 h-4" />
            </div>
            <h2 className="text-sm sm:text-base font-extrabold text-white">حالة الخدمات</h2>
          </div>

          <div className="divide-y divide-white/10">
            <ServiceHealthRow
              icon={Database}
              iconColor="text-sky-400"
              label="قاعدة بيانات Supabase"
              ok={overview.integrations.supabaseConnected}
            />
            <ServiceHealthRow
              icon={MessageSquare}
              iconColor="text-sky-400"
              label="بوابة الرسائل القصيرة (Resala SMS OTP)"
              ok={overview.integrations.resalaConnected}
            />
            <ServiceHealthRow
              icon={Bell}
              iconColor="text-sky-400"
              label="مفاتيح VAPID للإشعارات"
              ok={overview.integrations.vapidEnvConfigured}
            />
            <ServiceHealthRow
              icon={ShieldCheck}
              iconColor="text-sky-400"
              label="رمز المدير العام البيئي"
              ok={overview.integrations.adminPasscodeEnvConfigured}
            />
            <ServiceHealthRow
              icon={Bell}
              iconColor="text-emerald-400"
              label={`أجهزة الإدارة المفعّلة (Web Push: ${overview.integrations.adminPushSubscriptionsCount ?? 0})`}
              ok={(overview.integrations.adminPushSubscriptionsCount ?? 0) > 0}
              statusText={
                (overview.integrations.adminPushSubscriptionsCount ?? 0) > 0
                  ? `${overview.integrations.adminPushSubscriptionsCount} جهاز متصل`
                  : 'بانتظار التفعيل'
              }
            />
            <ServiceHealthRow
              icon={MessageSquare}
              iconColor="text-sky-400"
              label="تنبيهات تيليجرام الفورية (Telegram)"
              ok={Boolean(overview.integrations.telegramConfigured)}
              statusText={
                overview.integrations.telegramConfigured ? 'جاهز ومتصل' : 'اختياري (عبر الخادم)'
              }
            />
          </div>
        </section>

        {/* Recent Orders Table */}
        <section
          aria-label="أحدث الطلبات"
          className="xl:col-span-7 rounded-2xl bg-[#081226] border border-white/10 p-5 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400">
                <Layers className="w-4 h-4" />
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">أحدث الطلبات</h2>
            </div>

            {canViewOrders && (
              <button
                type="button"
                onClick={onViewAllOrders}
                className="px-3.5 py-1.5 rounded-xl bg-[#11244A] hover:bg-[#193368] border border-sky-400/25 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 transition"
              >
                <span>عرض الكل</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {recentOrders.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-xs text-slate-400">لا توجد طلبات مسجلة حتى الآن.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="text-[11px] font-bold text-slate-400 border-b border-white/10">
                    <th className="py-2.5 px-2">النوع</th>
                    <th className="py-2.5 px-2">المبلغ</th>
                    <th className="py-2.5 px-2">الحالة</th>
                    <th className="py-2.5 px-2">التاريخ</th>
                    <th className="py-2.5 px-2 text-left">الإجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-xs">
                  {recentOrders.map((order) => {
                    const meta =
                      STATUS_BADGE[order.status] || STATUS_BADGE.pending_review;
                    const StatusIcon = meta.icon;
                    return (
                      <tr
                        key={order.id}
                        className="hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-slate-100">
                              #{order.order_number}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                order.type === 'buy'
                                  ? 'bg-sky-500/15 text-sky-300'
                                  : 'bg-emerald-500/15 text-[#10F5A6]'
                              }`}
                            >
                              {order.type === 'buy' ? 'شراء' : 'بيع'}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-bold text-white tabular-nums whitespace-nowrap">
                          {formatNumberEn(Number(order.usdt_amount))} USDT
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${meta.cls}`}
                          >
                            <StatusIcon className="w-3 h-3 shrink-0" />
                            <span>{meta.label}</span>
                          </span>
                        </td>
                        <td
                          dir="ltr"
                          className="py-2.5 px-2 text-slate-300 font-mono text-[11px] tabular-nums whitespace-nowrap text-right"
                        >
                          {formatCompactTripoliDateTime(order.created_at)}
                        </td>
                        <td className="py-2.5 px-2 text-left whitespace-nowrap">
                          {canViewOrders ? (
                            <button
                              type="button"
                              onClick={() => onInspectOrder(order.id)}
                              className="px-3 py-1 rounded-lg bg-[#11244A] hover:bg-[#1A356B] border border-sky-400/25 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 transition"
                            >
                              <Eye className="w-3.5 h-3.5 text-sky-300" />
                              <span>عرض</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function KpiGradientCard({
  label,
  value,
  icon: Icon,
  gradientClass,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  gradientClass: string;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br p-5 flex items-center justify-between gap-3 ${gradientClass}`}
    >
      {/* Subtle glossy curved overlay matching reference */}
      <svg
        aria-hidden="true"
        viewBox="0 0 260 110"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-20"
        preserveAspectRatio="none"
      >
        <path
          d="M0 78 Q 70 42, 145 72 T 260 54 L 260 110 L 0 110 Z"
          fill="rgba(255,255,255,0.35)"
        />
      </svg>

      <div className="relative z-10 min-w-0">
        <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums tracking-tight font-[family-name:var(--font-latin)]">
          {value}
        </div>
        <div className="text-xs sm:text-sm font-bold text-white/90 mt-1 truncate">{label}</div>
      </div>

      <div className="relative z-10 w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
        <Icon className="w-6 h-6" />
      </div>
    </div>
  );
}

function TradingToggleTile({
  title,
  subtitle,
  icon: Icon,
  enabled,
  busy,
  disabled,
  onToggle,
}: {
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  enabled: boolean;
  busy: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className={`rounded-2xl border p-4 flex flex-col items-center text-center gap-3 transition-colors ${
        enabled
          ? 'border-emerald-400/45 bg-[#061D25]/90'
          : 'border-rose-500/45 bg-[#190F24]/90'
      }`}
    >
      <div className="flex flex-col items-center gap-1">
        <Icon
          className={`w-6 h-6 ${enabled ? 'text-white' : 'text-sky-300'}`}
        />
        <div className="text-sm font-extrabold text-white">{title}</div>
        <div className="text-[11px] text-slate-300 font-[family-name:var(--font-latin)]">
          {subtitle}
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={`${title} ${subtitle}`}
        disabled={disabled}
        onClick={onToggle}
        dir="ltr"
        className={`relative w-14 h-7 rounded-full p-1 transition-colors flex items-center disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${
          enabled ? 'bg-[#0FB981]' : 'bg-slate-600/80'
        }`}
      >
        <span
          className={`w-5 h-5 rounded-full bg-white shadow-md transition-transform flex items-center justify-center ${
            enabled ? 'translate-x-7' : 'translate-x-0'
          }`}
        >
          {busy && <Loader2 className="w-3 h-3 animate-spin text-slate-700" />}
        </span>
      </button>

      <div
        className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${
          enabled ? 'text-[#10F5A6]' : 'text-rose-400'
        }`}
      >
        {enabled ? (
          <>
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>مفعل</span>
          </>
        ) : (
          <>
            <Ban className="w-3.5 h-3.5" />
            <span>موقوف</span>
          </>
        )}
      </div>
    </div>
  );
}

function ServiceHealthRow({
  icon: Icon,
  iconColor,
  label,
  ok,
  statusText,
}: {
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  label: string;
  ok: boolean;
  statusText?: string;
}) {
  return (
    <div className="py-3 flex items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2.5 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
        <span className="font-bold text-slate-100 truncate">{label}</span>
      </div>
      <span
        className={`inline-flex items-center gap-1.5 font-bold shrink-0 ${
          ok ? 'text-[#10F5A6]' : 'text-amber-300'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full ${
            ok ? 'bg-[#10F5A6] shadow-[0_0_8px_#10F5A6]' : 'bg-amber-400'
          }`}
        />
        <span>{statusText || (ok ? 'جاهز ومتصل' : 'غير مهيأ')}</span>
      </span>
    </div>
  );
}
