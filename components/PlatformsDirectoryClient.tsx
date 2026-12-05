'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CandlestickChart,
  CheckCircle2,
  Coins,
  Headphones,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AppShell } from './AppShell';
import { PlatformLogo } from './PlatformLogo';
import type { SiteContent, TradingPlatform, User } from '@/lib/types';

export function PlatformsDirectoryClient({
  platforms,
  siteContent,
  user,
  unreadNotifications,
  isGuest = false,
}: {
  platforms: TradingPlatform[];
  siteContent: SiteContent;
  user: User | null;
  unreadNotifications: number;
  isGuest?: boolean;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return platforms;
    return platforms.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.name_ar.toLowerCase().includes(q) ||
        p.subtitle_ar.toLowerCase().includes(q)
    );
  }, [platforms, query]);

  const cryptoPlatforms = filtered.filter((p) => p.category === 'crypto');
  const forexPlatforms = filtered.filter((p) => p.category === 'forex');
  const otherPlatforms = filtered.filter((p) => p.category === 'other');

  return (
    <AppShell
      siteContent={siteContent}
      user={user}
      unreadNotifications={unreadNotifications}
      allowGuestNav={isGuest}
    >
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Top Screen Bar matching Mockup 2 Right */}
        <div className="flex items-center justify-between gap-3">
          <Link
            href={isGuest ? '/?guest=1' : '/'}
            aria-label="الرجوع"
            className="w-10 h-10 rounded-full bg-[#0B172F] border border-white/10 flex items-center justify-center text-[#F5B731] hover:border-[#F5B731]/50 transition shrink-0"
          >
            <ArrowRight className="w-4 h-4" />
          </Link>
          <h1 className="text-lg sm:text-xl font-extrabold text-white truncate">اختر المنصة</h1>
          <Link
            href="/contact"
            aria-label="الدعم الفني"
            className="w-10 h-10 rounded-full bg-[#0B172F] border border-[#F5B731]/35 flex items-center justify-center text-[#F5B731] hover:bg-[#F5B731]/10 transition shrink-0"
          >
            <Headphones className="w-4 h-4" />
          </Link>
        </div>

        {/* Search Filter */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن منصة التداول (Binance, XM, Exness...)"
            className="w-full rounded-2xl bg-[#09152B] border border-white/10 pr-10 pl-4 py-3 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-[#F5B731]/60 outline-none transition"
          />
        </div>

        {/* Section 1: Crypto Platforms matching Mockup 2 Right */}
        {cryptoPlatforms.length > 0 && (
          <section className="tl-glass-card rounded-3xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FDE047] via-[#F5B731] to-[#B46E04] p-[1px] shadow-[0_8px_20px_rgba(245,183,49,0.28)] shrink-0">
                <div className="w-full h-full rounded-[15px] bg-[#0B172F] flex items-center justify-center text-[#F5B731]">
                  <Coins className="w-6 h-6" />
                </div>
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-[#F5B731] leading-snug">
                  منصات العملات الرقمية
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                  شحن حسابك في أسرع وقت
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {cryptoPlatforms.map((platform) => (
                <Link
                  key={platform.id}
                  href={`/buy?platform=${encodeURIComponent(platform.slug)}`}
                  className="tl-platform-tile min-h-[118px] rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center hover:border-[#F5B731]/55 active:scale-[0.98] transition group overflow-hidden"
                >
                  <PlatformLogo platform={platform} size="lg" />
                  <div className="w-full min-w-0">
                    <div className="text-sm font-extrabold text-white font-[family-name:var(--font-latin)] group-hover:text-[#F5B731] transition truncate">
                      {platform.name}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                      {platform.supports_uid && platform.supports_wallet
                        ? 'UID أو عنوان المحفظة'
                        : platform.supports_uid
                          ? 'عبر معرّف الحساب UID'
                          : 'عبر عنوان المحفظة'}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Section 2: Forex Platforms matching Mockup 2 Right */}
        {forexPlatforms.length > 0 && (
          <section className="tl-glass-card rounded-3xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FDE047] via-[#F5B731] to-[#B46E04] p-[1px] shadow-[0_8px_20px_rgba(245,183,49,0.28)] shrink-0">
                <div className="w-full h-full rounded-[15px] bg-[#0B172F] flex items-center justify-center text-[#F5B731]">
                  <CandlestickChart className="w-6 h-6" />
                </div>
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-[#F5B731] leading-snug">
                  منصات الفوركس
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                  دعم كامل للمنصات الأكثر استخداماً
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {forexPlatforms.map((platform) => (
                <Link
                  key={platform.id}
                  href={`/buy?platform=${encodeURIComponent(platform.slug)}`}
                  className="tl-platform-tile min-h-[118px] rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center hover:border-[#F5B731]/55 active:scale-[0.98] transition group overflow-hidden"
                >
                  <PlatformLogo platform={platform} size="lg" />
                  <div className="w-full min-w-0">
                    <div className="text-sm font-extrabold text-white font-[family-name:var(--font-latin)] group-hover:text-[#F5B731] transition truncate">
                      {platform.name}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                      {platform.supports_wallet && platform.supports_uid
                        ? 'عنوان محفظة أو رقم حساب'
                        : platform.supports_wallet
                          ? 'عنوان محفظة الإيداع'
                          : 'رقم حساب التداول'}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Section 3: Other Platforms (when added in Admin Console) */}
        {otherPlatforms.length > 0 && (
          <section className="tl-glass-card rounded-3xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FDE047] via-[#F5B731] to-[#B46E04] p-[1px] shrink-0">
                <div className="w-full h-full rounded-[15px] bg-[#0B172F] flex items-center justify-center text-[#F5B731]">
                  <Sparkles className="w-6 h-6" />
                </div>
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-[#F5B731]">
                  منصات تداول أخرى
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                  منصات إضافية مدعومة من إدارة ZarnixPay
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {otherPlatforms.map((platform) => (
                <Link
                  key={platform.id}
                  href={`/buy?platform=${encodeURIComponent(platform.slug)}`}
                  className="tl-platform-tile min-h-[118px] rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center hover:border-[#F5B731]/55 active:scale-[0.98] transition group overflow-hidden"
                >
                  <PlatformLogo platform={platform} size="lg" />
                  <div className="text-sm font-extrabold text-white font-[family-name:var(--font-latin)] group-hover:text-[#F5B731] transition truncate max-w-full">
                    {platform.name}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {filtered.length === 0 && (
          <div className="tl-glass-card rounded-3xl p-8 text-center space-y-2">
            <p className="text-sm font-bold text-white">لا توجد منصات مطابقة لبحثك</p>
            <p className="text-xs text-slate-400">جرب البحث باسم آخر مثل Binance أو XM.</p>
          </div>
        )}

        {/* Security & Trust Checklist Footer matching Mockup 2 Right */}
        <div className="tl-gold-card rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-4 relative overflow-hidden">
          <div className="space-y-2 text-xs sm:text-sm font-bold text-slate-100 min-w-0">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#10F5A6] shrink-0" />
              <span>شحن آمن وسريع</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#10F5A6] shrink-0" />
              <span>أسعار تنافسية محدثة لحظياً</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#10F5A6] shrink-0" />
              <span>دعم فني على مدار الساعة</span>
            </div>
          </div>

          <div className="w-14 h-14 rounded-2xl bg-[#10F5A6]/12 border border-[#10F5A6]/40 flex items-center justify-center text-[#10F5A6] shrink-0 shadow-[0_0_18px_rgba(16,245,166,0.2)]">
            <ShieldCheck className="w-8 h-8" />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
