'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Monitor,
  Radio,
  RefreshCw,
  Share2,
  Smartphone,
  Tablet,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatNumberEn } from '@/lib/format';
import type {
  AdminAnalyticsResponse,
  AnalyticsDeviceType,
  AnalyticsOsType,
  AnalyticsRange,
  TrafficSourceKey,
} from '@/lib/types';

interface AdminAnalyticsTabProps {
  analytics: AdminAnalyticsResponse | null;
  range: AnalyticsRange;
  loading: boolean;
  onChangeRange: (nextRange: AnalyticsRange) => void;
  onRefresh: () => void;
}

const RANGE_OPTIONS: Array<{ id: AnalyticsRange; label: string }> = [
  { id: 'today', label: 'اليوم' },
  { id: '7d', label: '7 أيام' },
  { id: '30d', label: '30 يوم' },
  { id: '90d', label: '90 يوم' },
];

const SOURCE_BAR_COLORS: Record<TrafficSourceKey, string> = {
  pwa: 'bg-[#10F5A6]',
  direct: 'bg-[#0D8BFF]',
  facebook: 'bg-blue-500',
  telegram: 'bg-sky-400',
  whatsapp: 'bg-emerald-400',
  google: 'bg-amber-400',
  instagram: 'bg-pink-500',
  tiktok: 'bg-fuchsia-400',
  youtube: 'bg-rose-500',
  x: 'bg-slate-300',
  search: 'bg-indigo-400',
  other: 'bg-cyan-400',
};

const SOURCE_BADGE_CLS: Record<TrafficSourceKey, string> = {
  pwa: 'bg-emerald-500/15 border-[#10F5A6]/35 text-[#10F5A6]',
  direct: 'bg-sky-500/15 border-sky-400/35 text-sky-300',
  facebook: 'bg-blue-500/15 border-blue-400/35 text-blue-300',
  telegram: 'bg-sky-400/15 border-sky-300/35 text-sky-200',
  whatsapp: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300',
  google: 'bg-amber-500/15 border-amber-400/35 text-amber-300',
  instagram: 'bg-pink-500/15 border-pink-400/35 text-pink-300',
  tiktok: 'bg-fuchsia-500/15 border-fuchsia-400/35 text-fuchsia-300',
  youtube: 'bg-rose-500/15 border-rose-400/35 text-rose-300',
  x: 'bg-slate-500/20 border-slate-400/35 text-slate-200',
  search: 'bg-indigo-500/15 border-indigo-400/35 text-indigo-300',
  other: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300',
};

const OS_SHORT_LABEL: Record<AnalyticsOsType, string> = {
  android: 'Android',
  ios: 'iOS',
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  other: 'أخرى',
};

function DeviceIcon({ type, className }: { type: AnalyticsDeviceType; className?: string }) {
  if (type === 'tablet') return <Tablet className={className} />;
  if (type === 'desktop') return <Monitor className={className} />;
  return <Smartphone className={className} />;
}

function formatTripoliTimeOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Tripoli',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(d);
}

function formatHourRangeAr(hour: number): string {
  const h = Math.max(0, Math.min(23, hour));
  const next = (h + 1) % 24;
  return `${String(h).padStart(2, '0')}:00 – ${String(next).padStart(2, '0')}:00`;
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

export function AdminAnalyticsTab({
  analytics,
  range,
  loading,
  onChangeRange,
  onRefresh,
}: AdminAnalyticsTabProps) {
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const [hoveredHourIdx, setHoveredHourIdx] = useState<number | null>(null);

  const isHourlyTrendMode = range === 'today';

  const trendPointsData = useMemo(() => {
    if (!analytics) return [];
    if (isHourlyTrendMode) {
      return analytics.hourlyDistribution.map((h) => ({
        key: h.label,
        label: h.hour % 3 === 0 ? `${String(h.hour).padStart(2, '0')}:00` : '',
        fullLabel: formatHourRangeAr(h.hour),
        primary: h.visits,
        secondary: 0,
        uniqueVisitors: h.visits,
        pageViews: h.visits,
        pwaInstalls: 0,
      }));
    }
    return analytics.dailySeries.map((d) => ({
      key: d.date,
      label: d.label,
      fullLabel: d.date,
      primary: d.visits,
      secondary: d.pwaVisits,
      uniqueVisitors: d.uniqueVisitors,
      pageViews: d.pageViews,
      pwaInstalls: d.pwaInstalls,
    }));
  }, [analytics, isHourlyTrendMode]);

  const svgW = 680;
  const svgH = 225;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const plotW = svgW - padLeft - padRight;
  const plotH = svgH - padTop - padBottom;
  const baselineY = padTop + plotH;

  const maxTrendMetric = useMemo(() => {
    let highest = 0;
    for (const p of trendPointsData) {
      highest = Math.max(highest, p.primary, p.secondary);
    }
    if (highest <= 4) return 4;
    return Math.ceil(highest / 4) * 4;
  }, [trendPointsData]);

  const yTicks = useMemo(() => {
    const step = maxTrendMetric / 4;
    return [0, step, step * 2, step * 3, maxTrendMetric];
  }, [maxTrendMetric]);

  const { primaryPoints, secondaryPoints, primaryLine, primaryArea, secondaryLine, secondaryArea } =
    useMemo(() => {
      if (trendPointsData.length === 0) {
        return {
          primaryPoints: [] as Array<{ x: number; y: number }>,
          secondaryPoints: [] as Array<{ x: number; y: number }>,
          primaryLine: '',
          primaryArea: '',
          secondaryLine: '',
          secondaryArea: '',
        };
      }
      const n = trendPointsData.length;
      const xStep = n > 1 ? plotW / (n - 1) : 0;

      const pPts = trendPointsData.map((d, i) => ({
        x: n === 1 ? padLeft + plotW / 2 : padLeft + i * xStep,
        y: padTop + plotH - (d.primary / maxTrendMetric) * plotH,
      }));
      const sPts = trendPointsData.map((d, i) => ({
        x: n === 1 ? padLeft + plotW / 2 : padLeft + i * xStep,
        y: padTop + plotH - (d.secondary / maxTrendMetric) * plotH,
      }));

      const pLine = buildSmoothSplinePath(pPts, padTop, baselineY);
      const sLine = buildSmoothSplinePath(sPts, padTop, baselineY);

      const firstX = pPts[0].x.toFixed(2);
      const lastX = pPts[pPts.length - 1].x.toFixed(2);

      return {
        primaryPoints: pPts,
        secondaryPoints: sPts,
        primaryLine: pLine,
        primaryArea: pLine ? `${pLine} L ${lastX} ${baselineY} L ${firstX} ${baselineY} Z` : '',
        secondaryLine: sLine,
        secondaryArea: sLine ? `${sLine} L ${lastX} ${baselineY} L ${firstX} ${baselineY} Z` : '',
      };
    }, [trendPointsData, plotW, plotH, padLeft, padTop, baselineY, maxTrendMetric]);

  const xLabelStride = useMemo(() => {
    if (trendPointsData.length <= 8) return 1;
    if (trendPointsData.length <= 24) return 3;
    if (trendPointsData.length <= 32) return 5;
    return 15;
  }, [trendPointsData.length]);

  const maxHourlyVisits = useMemo(() => {
    if (!analytics) return 4;
    const peak = Math.max(...analytics.hourlyDistribution.map((h) => h.visits), 0);
    return Math.max(peak, 1);
  }, [analytics]);

  if (!analytics && loading) {
    return (
      <div className="rounded-2xl bg-[#081226] border border-white/10 p-10 text-center space-y-3">
        <Activity className="w-8 h-8 text-[#0D8BFF] animate-pulse mx-auto" />
        <p className="text-sm font-bold text-slate-300">جاري تحميل تحليلات الزوار والتطبيق...</p>
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="rounded-2xl bg-[#081226] border border-white/10 p-8 text-center space-y-3">
        <p className="text-sm font-bold text-slate-300">تعذر تحميل بيانات التحليلات حالياً.</p>
        <button
          type="button"
          onClick={onRefresh}
          className="px-4 py-2 rounded-xl bg-[#0D8BFF] text-white text-xs font-extrabold cursor-pointer"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const { kpis } = analytics;
  const activeTrendPoint =
    hoveredTrendIdx !== null && trendPointsData[hoveredTrendIdx]
      ? trendPointsData[hoveredTrendIdx]
      : null;
  const activeHourPoint =
    hoveredHourIdx !== null && analytics.hourlyDistribution[hoveredHourIdx]
      ? analytics.hourlyDistribution[hoveredHourIdx]
      : null;

  return (
    <div className="space-y-5">
      {/* Executive Header Bar */}
      <div className="rounded-2xl bg-[#081226] border border-white/10 px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-extrabold text-white">
              تحليلات الزوار وتثبيتات التطبيق (PWA)
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-[#10F5A6]/35 text-[11px] font-extrabold text-[#10F5A6]">
              <span className="w-2 h-2 rounded-full bg-[#10F5A6] animate-pulse" />
              <span className="tabular-nums">{formatNumberEn(kpis.liveNowCount)} متواجد الآن</span>
            </span>
          </div>
          <p className="text-xs text-slate-400">
            رصد مباشر للزوار، تثبيتات التطبيق، أوقات الذروة بتوقيت ليبيا، ومصادر الزيارات — يتم التحديث تلقائياً كل 15 ثانية
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-[#040B1A] border border-white/10 p-1">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeRange(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  range === opt.id
                    ? 'bg-[#0D8BFF] text-white shadow-[0_4px_14px_rgba(13,139,255,0.4)]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 hover:border-sky-400/40 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            <span>تحديث مباشر</span>
          </button>
        </div>
      </div>

      {/* Row 1: 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Live Active Visitors Right Now */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#063A32] via-[#072629] to-[#081226] border border-[#10F5A6]/35 p-5 shadow-[0_14px_30px_-14px_rgba(16,245,166,0.45)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-emerald-100/90">المتواجدون الآن على المنصة</p>
              <p className="mt-2.5 text-3xl font-extrabold text-white tabular-nums tracking-tight">
                {formatNumberEn(kpis.liveNowCount)}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#10F5A6]/15 border border-[#10F5A6]/40 flex items-center justify-center text-[#10F5A6] shrink-0">
              <Radio className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] text-emerald-200/80 border-t border-white/10 pt-2.5 tabular-nums">
            <span>تطبيق PWA: {formatNumberEn(kpis.livePwaCount)}</span>
            <span>متصفح الويب: {formatNumberEn(kpis.liveBrowserCount)}</span>
          </div>
        </div>

        {/* KPI 2: Unique Visitors & Visits */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B2D65] via-[#0A1E46] to-[#081226] border border-sky-400/35 p-5 shadow-[0_14px_30px_-14px_rgba(13,139,255,0.45)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-sky-100/90">زوار الموقع (خلال الفترة)</p>
              <p className="mt-2.5 text-3xl font-extrabold text-white tabular-nums tracking-tight">
                {formatNumberEn(kpis.uniqueVisitorsInRange)}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] text-sky-200/80 border-t border-white/10 pt-2.5 tabular-nums">
            <span>الزيارات: {formatNumberEn(kpis.visitsInRange)}</span>
            <span>إجمالي الكل: {formatNumberEn(kpis.totalUniqueVisitorsAllTime)}</span>
          </div>
        </div>

        {/* KPI 3: Confirmed PWA Installations */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#102A5C] via-[#0B1D42] to-[#081226] border border-sky-400/30 p-5 shadow-[0_14px_30px_-14px_rgba(13,139,255,0.3)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-slate-200">مثبتو التطبيق (PWA)</p>
              <p className="mt-2.5 text-3xl font-extrabold text-white tabular-nums tracking-tight">
                {formatNumberEn(kpis.pwaInstallsTotal)}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-[#10F5A6]/35 flex items-center justify-center text-[#10F5A6] shrink-0">
              <Download className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] text-slate-300 border-t border-white/10 pt-2.5 tabular-nums">
            <span>نسبة دخول PWA: {kpis.pwaSharePercent}%</span>
            <span>تثبيتات الفترة: +{formatNumberEn(kpis.pwaInstallsInRange)}</span>
          </div>
        </div>

        {/* KPI 4: Peak Hour & Today Activity */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1F2441] via-[#121933] to-[#081226] border border-amber-400/25 p-5 shadow-[0_14px_30px_-14px_rgba(245,158,11,0.22)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-amber-100/90">ساعة الذروة الأكثر نشاطاً</p>
              <p className="mt-2.5 text-2xl sm:text-3xl font-extrabold text-amber-300 font-mono tabular-nums tracking-tight" dir="ltr">
                {kpis.peakHourVisits > 0 ? formatHourRangeAr(kpis.peakHour) : '—'}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] text-slate-300 border-t border-white/10 pt-2.5 tabular-nums">
            <span>زيارات اليوم: {formatNumberEn(kpis.todayVisits)}</span>
            <span>المشاهدات: {formatNumberEn(kpis.pageViewsInRange)}</span>
          </div>
        </div>
      </div>

      {/* Row 2: Daily/Hourly Traffic Spline + Live Visitors & PWA Platforms */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left/Right Main Chart (8 cols) */}
        <div className="xl:col-span-8 rounded-2xl bg-[#081226] border border-white/10 p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#0D8BFF]" />
                <span>{isHourlyTrendMode ? 'منحنى زيارات اليوم بالساعة' : 'منحنى الزيارات وجلسات التطبيق'}</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {isHourlyTrendMode
                  ? 'توزيع زيارات اليوم بتوقيت ليبيا (Africa/Tripoli)'
                  : `إجمالي المشاهدات في الفترة: ${formatNumberEn(kpis.pageViewsInRange)} مشاهدة`}
              </p>
            </div>

            <div className="flex items-center gap-4 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-slate-200">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0D8BFF] shadow-[0_0_8px_#0D8BFF]" />
                <span>إجمالي الزيارات</span>
              </span>
              {!isHourlyTrendMode && (
                <span className="inline-flex items-center gap-1.5 text-slate-200">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#10F5A6] shadow-[0_0_8px_#10F5A6]" />
                  <span>جلسات التطبيق PWA</span>
                </span>
              )}
            </div>
          </div>

          <div className="relative w-full">
            {activeTrendPoint && (
              <div className="mb-2 px-3 py-2 rounded-xl bg-[#040B1A] border border-sky-400/35 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
                <span className="font-mono font-bold text-slate-200">{activeTrendPoint.fullLabel}</span>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sky-300 font-bold">
                    الزيارات: {formatNumberEn(activeTrendPoint.primary)}
                  </span>
                  {!isHourlyTrendMode && (
                    <>
                      <span className="text-[#10F5A6] font-bold">
                        PWA: {formatNumberEn(activeTrendPoint.secondary)}
                      </span>
                      <span className="text-slate-300">
                        الزوار الفريدون: {formatNumberEn(activeTrendPoint.uniqueVisitors)}
                      </span>
                      <span className="text-slate-400">
                        المشاهدات: {formatNumberEn(activeTrendPoint.pageViews)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}

            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-auto select-none overflow-visible"
              onMouseLeave={() => setHoveredTrendIdx(null)}
            >
              <defs>
                <linearGradient id="zpAnalyticsVisitsFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0D8BFF" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#0D8BFF" stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id="zpAnalyticsPwaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10F5A6" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10F5A6" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {yTicks.map((tick) => {
                const y = padTop + plotH - (tick / maxTrendMetric) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgW - padRight}
                      y2={y}
                      stroke="rgba(148,163,184,0.12)"
                      strokeDasharray="3 4"
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {Math.round(tick)}
                    </text>
                  </g>
                );
              })}

              {primaryArea && <path d={primaryArea} fill="url(#zpAnalyticsVisitsFill)" />}
              {!isHourlyTrendMode && secondaryArea && (
                <path d={secondaryArea} fill="url(#zpAnalyticsPwaFill)" />
              )}

              {primaryLine && (
                <path
                  d={primaryLine}
                  fill="none"
                  stroke="#0D8BFF"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              )}
              {!isHourlyTrendMode && secondaryLine && (
                <path
                  d={secondaryLine}
                  fill="none"
                  stroke="#10F5A6"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              )}

              {hoveredTrendIdx !== null && primaryPoints[hoveredTrendIdx] && (
                <g>
                  <line
                    x1={primaryPoints[hoveredTrendIdx].x}
                    y1={padTop}
                    x2={primaryPoints[hoveredTrendIdx].x}
                    y2={baselineY}
                    stroke="rgba(255,255,255,0.22)"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={primaryPoints[hoveredTrendIdx].x}
                    cy={primaryPoints[hoveredTrendIdx].y}
                    r="4.5"
                    fill="#0D8BFF"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                  {!isHourlyTrendMode && secondaryPoints[hoveredTrendIdx] && (
                    <circle
                      cx={secondaryPoints[hoveredTrendIdx].x}
                      cy={secondaryPoints[hoveredTrendIdx].y}
                      r="4.5"
                      fill="#10F5A6"
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                  )}
                </g>
              )}

              {trendPointsData.map((d, idx) => {
                const pt = primaryPoints[idx];
                if (!pt) return null;
                const colWidth =
                  trendPointsData.length > 1 ? plotW / (trendPointsData.length - 1) : plotW;
                const showLabel =
                  idx === 0 ||
                  idx === trendPointsData.length - 1 ||
                  idx % xLabelStride === 0;
                return (
                  <g key={d.key}>
                    {showLabel && d.label && (
                      <text
                        x={pt.x}
                        y={svgH - 8}
                        textAnchor="middle"
                        fill="#94A3B8"
                        fontSize="10"
                        fontFamily="monospace"
                      >
                        {d.label}
                      </text>
                    )}
                    <rect
                      x={pt.x - colWidth / 2}
                      y={padTop}
                      width={Math.max(colWidth, 10)}
                      height={plotH}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredTrendIdx(idx)}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Side Panel: Live Active Sessions & PWA Platforms (4 cols) */}
        <div className="xl:col-span-4 rounded-2xl bg-[#081226] border border-white/10 p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#10F5A6]" />
                <span>المتواجدون الآن ({formatNumberEn(kpis.liveNowCount)})</span>
              </h3>
              <span className="text-[10px] text-slate-400">آخر 3 دقائق</span>
            </div>

            {analytics.liveSessions.length === 0 ? (
              <div className="rounded-xl bg-[#040B1A] border border-white/10 p-4 text-center text-xs text-slate-400">
                لا يوجد زوار نشطون في الصفحات العامة خلال آخر 3 دقائق.
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {analytics.liveSessions.slice(0, 8).map((sess) => (
                  <div
                    key={sess.sessionId}
                    className="rounded-xl bg-[#040B1A] border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#0C1833] border border-white/10 flex items-center justify-center text-sky-300 shrink-0">
                        <DeviceIcon type={sess.deviceType} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{sess.pathLabel}</p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {OS_SHORT_LABEL[sess.os]} · {sess.sourceLabel}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end shrink-0 gap-1">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                          sess.isPwa
                            ? 'bg-emerald-500/15 border-[#10F5A6]/35 text-[#10F5A6]'
                            : 'bg-sky-500/15 border-sky-400/30 text-sky-300'
                        }`}
                      >
                        {sess.isPwa ? 'PWA' : 'ويب'}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono tabular-nums">
                        {formatTripoliTimeOnly(sess.lastSeenAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* PWA Installs by Platform + Devices */}
          <div className="border-t border-white/10 pt-3.5 space-y-3">
            <p className="text-xs font-extrabold text-slate-200">توزيع تثبيتات التطبيق (PWA)</p>
            <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
              <div className="rounded-xl bg-[#040B1A] border border-white/10 p-2.5">
                <div className="text-[10px] text-slate-400">Android</div>
                <div className="text-sm font-extrabold text-[#10F5A6] mt-0.5">
                  {formatNumberEn(analytics.pwaByPlatform.android)}
                </div>
              </div>
              <div className="rounded-xl bg-[#040B1A] border border-white/10 p-2.5">
                <div className="text-[10px] text-slate-400">iOS</div>
                <div className="text-sm font-extrabold text-sky-300 mt-0.5">
                  {formatNumberEn(analytics.pwaByPlatform.ios)}
                </div>
              </div>
              <div className="rounded-xl bg-[#040B1A] border border-white/10 p-2.5">
                <div className="text-[10px] text-slate-400">Desktop</div>
                <div className="text-sm font-extrabold text-slate-200 mt-0.5">
                  {formatNumberEn(analytics.pwaByPlatform.desktop + analytics.pwaByPlatform.other)}
                </div>
              </div>
            </div>

            {analytics.devices.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 tabular-nums pt-1">
                {analytics.devices.map((dev) => (
                  <span key={dev.key} className="inline-flex items-center gap-1">
                    <DeviceIcon type={dev.key} className="w-3.5 h-3.5 text-sky-400" />
                    <span>{dev.label}:</span>
                    <strong className="text-white">{dev.sharePercent}%</strong>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 3: 24-Hour Visit Times + Traffic Sources */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* 24-Hour Visit Times Distribution (7 cols) */}
        <div className="xl:col-span-7 rounded-2xl bg-[#081226] border border-white/10 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-300" />
                <span>أوقات الزيارات على مدار اليوم (24 ساعة)</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                بتوقيت ليبيا (Africa/Tripoli) — الساعات باللون الأخضر تمثل أعلى ذروة
              </p>
            </div>
            {activeHourPoint ? (
              <div className="px-3 py-1.5 rounded-xl bg-[#040B1A] border border-sky-400/35 text-xs font-bold tabular-nums text-sky-200">
                <span className="font-mono" dir="ltr">{formatHourRangeAr(activeHourPoint.hour)}</span>
                {' · '}
                <span>{formatNumberEn(activeHourPoint.visits)} زيارة ({activeHourPoint.sharePercent}%)</span>
              </div>
            ) : (
              <div className="text-xs text-slate-400 tabular-nums">
                مرّر على أي ساعة لعرض التفاصيل
              </div>
            )}
          </div>

          {/* 24-Hour Bars */}
          <div
            className="rounded-xl bg-[#040B1A] border border-white/10 p-3.5 pt-6"
            onMouseLeave={() => setHoveredHourIdx(null)}
          >
            <div className="h-36 flex items-end gap-1 sm:gap-1.5" dir="ltr">
              {analytics.hourlyDistribution.map((item) => {
                const heightPct =
                  item.visits > 0 ? Math.max(10, Math.round((item.visits / maxHourlyVisits) * 100)) : 4;
                const isPeak = kpis.peakHourVisits > 0 && item.visits === kpis.peakHourVisits;
                const isHovered = hoveredHourIdx === item.hour;
                return (
                  <div
                    key={item.hour}
                    onMouseEnter={() => setHoveredHourIdx(item.hour)}
                    className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group cursor-pointer"
                  >
                    <div className="w-full flex-1 flex items-end">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-full rounded-t-md transition-all ${
                          item.visits === 0
                            ? 'bg-slate-800/70'
                            : isPeak
                              ? 'bg-gradient-to-t from-emerald-500 to-[#10F5A6] shadow-[0_0_12px_rgba(16,245,166,0.45)]'
                              : isHovered
                                ? 'bg-sky-300'
                                : 'bg-gradient-to-t from-[#1E6FFF] to-[#0D8BFF]'
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[9px] font-mono tabular-nums ${
                        isPeak ? 'text-[#10F5A6] font-extrabold' : 'text-slate-500'
                      }`}
                    >
                      {item.hour % 3 === 0 ? String(item.hour).padStart(2, '0') : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4 Day-Period Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
            {analytics.periodBreakdown.map((period) => (
              <div
                key={period.key}
                className="rounded-xl bg-[#040B1A] border border-white/10 p-3 space-y-1"
              >
                <div className="text-[11px] font-bold text-slate-200">{period.label}</div>
                <div className="text-[10px] text-slate-400 font-mono" dir="ltr">
                  {period.rangeLabel}
                </div>
                <div className="flex items-baseline justify-between pt-1">
                  <span className="text-sm font-extrabold text-white">
                    {formatNumberEn(period.visits)}
                  </span>
                  <span className="text-[11px] font-bold text-sky-300">{period.sharePercent}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Traffic Sources (5 cols) */}
        <div className="xl:col-span-5 rounded-2xl bg-[#081226] border border-white/10 p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-[#10F5A6]" />
                  <span>مصادر الزيارات (Traffic Sources)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  المنصات والروابط التي يأتي منها الزوار والتطبيق المثبت
                </p>
              </div>
              <Globe className="w-4 h-4 text-slate-500" />
            </div>

            {analytics.sources.length === 0 ? (
              <div className="rounded-xl bg-[#040B1A] border border-white/10 p-6 text-center text-xs text-slate-400">
                ستظهر مصادر الزيارات تلقائياً مع دخول الزوار إلى صفحات المنصة.
              </div>
            ) : (
              <div className="space-y-3">
                {analytics.sources.map((src) => (
                  <div key={src.key} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-bold text-slate-100">{src.label}</span>
                      <span className="text-slate-300 font-mono">
                        {formatNumberEn(src.visits)}{' '}
                        <span className="text-slate-400">({src.sharePercent}%)</span>
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#040B1A] overflow-hidden border border-white/5">
                      <div
                        style={{ width: `${Math.max(src.sharePercent, 3)}%` }}
                        className={`h-full rounded-full ${SOURCE_BAR_COLORS[src.key] || 'bg-[#0D8BFF]'}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {analytics.topReferrerDomains.length > 0 && (
            <div className="border-t border-white/10 pt-3 space-y-2">
              <p className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                <span>أبرز النطاقات المحيلة</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {analytics.topReferrerDomains.map((dom) => (
                  <span
                    key={dom.domain}
                    className="px-2.5 py-1 rounded-lg bg-[#040B1A] border border-white/10 text-[11px] font-mono text-slate-200 tabular-nums"
                  >
                    {dom.domain} ({formatNumberEn(dom.visits)})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 4: Top Pages + Recent Activity Feed */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Top Pages (5 cols) */}
        <div className="xl:col-span-5 rounded-2xl bg-[#081226] border border-white/10 p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#0D8BFF]" />
              <span>أكثر الصفحات زيارة</span>
            </h3>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {formatNumberEn(kpis.pageViewsInRange)} مشاهدة
            </span>
          </div>

          {analytics.topPages.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">لا توجد مشاهدات مسجلة في هذه الفترة.</p>
          ) : (
            <div className="space-y-2">
              {analytics.topPages.map((pg) => (
                <div
                  key={pg.path}
                  className="rounded-xl bg-[#040B1A] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{pg.label}</p>
                    <p className="text-[10px] font-mono text-slate-400 truncate" dir="ltr">
                      {pg.path}
                    </p>
                  </div>
                  <div className="text-left shrink-0 tabular-nums">
                    <div className="font-extrabold text-white">{formatNumberEn(pg.views)}</div>
                    <div className="text-[10px] text-sky-300 font-bold">{pg.sharePercent}%</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Events Feed (7 cols) */}
        <div className="xl:col-span-7 rounded-2xl bg-[#081226] border border-white/10 p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#10F5A6]" />
              <span>سجل الزيارات والتثبيتات الأخير</span>
            </h3>
            <span className="text-[11px] text-slate-400">تحديث فوري</span>
          </div>

          {analytics.recentEvents.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">
              سيظهر هنا سجل الزيارات الجديدة وتثبيتات تطبيق PWA بمجرد وصولها.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] text-slate-400">
                    <th className="pb-2.5 font-bold">الحدث</th>
                    <th className="pb-2.5 font-bold">الصفحة</th>
                    <th className="pb-2.5 font-bold">المصدر</th>
                    <th className="pb-2.5 font-bold">الجهاز</th>
                    <th className="pb-2.5 font-bold text-left">الوقت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {analytics.recentEvents.slice(0, 12).map((ev) => (
                    <tr key={ev.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pl-2 whitespace-nowrap">
                        {ev.type === 'pwa_install' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-[#10F5A6]/35 text-[10px] font-extrabold text-[#10F5A6]">
                            <Download className="w-3 h-3" />
                            <span>تثبيت PWA</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/10 border border-sky-400/25 text-[10px] font-bold text-sky-300">
                            <span>زيارة</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-2 text-slate-100 font-semibold max-w-[160px] truncate">
                        {ev.pathLabel}
                      </td>
                      <td className="py-2.5 pl-2 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            SOURCE_BADGE_CLS[ev.source] || SOURCE_BADGE_CLS.other
                          }`}
                        >
                          {ev.sourceLabel}
                        </span>
                      </td>
                      <td className="py-2.5 pl-2 whitespace-nowrap text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <DeviceIcon type={ev.deviceType} className="w-3.5 h-3.5 text-slate-400" />
                          <span>{OS_SHORT_LABEL[ev.os]}</span>
                        </span>
                      </td>
                      <td className="py-2.5 text-left font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                        {formatTripoliTimeOnly(ev.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
