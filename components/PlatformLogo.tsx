'use client';

import React from 'react';
import type { TradingPlatform } from '@/lib/types';

export function PlatformLogo({
  platform,
  size = 'md',
}: {
  platform: Pick<TradingPlatform, 'slug' | 'name' | 'brand_color' | 'logo_url'>;
  size?: 'sm' | 'md' | 'lg';
}) {
  const slug = platform.slug.toLowerCase();
  const boxSize =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl'
      : size === 'lg'
        ? 'w-14 h-14 rounded-2xl'
        : 'w-11 h-11 rounded-2xl';

  if (platform.logo_url) {
    return (
      <div
        className={`${boxSize} bg-[#060E1F] border border-white/10 overflow-hidden flex items-center justify-center shrink-0 p-1`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={platform.logo_url}
          alt={platform.name}
          className="w-full h-full object-contain"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  if (slug === 'binance') {
    const dim = size === 'lg' ? 'w-8 h-8' : size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';
    const outer = size === 'lg' ? 'w-5 h-5 border-[3px]' : size === 'sm' ? 'w-3 h-3 border-[2px]' : 'w-3.5 h-3.5 border-[2.5px]';
    const inner = size === 'lg' ? 'w-2 h-2' : size === 'sm' ? 'w-1 h-1' : 'w-1.5 h-1.5';
    return (
      <div
        className={`${boxSize} bg-[#F3BA2F]/12 border border-[#F3BA2F]/40 flex items-center justify-center shrink-0 relative overflow-hidden`}
      >
        <div className={`relative flex items-center justify-center ${dim}`}>
          <span className={`${outer} rotate-45 border-[#F3BA2F] rounded-[2px] block`} />
          <span className={`${inner} rotate-45 bg-[#F3BA2F] absolute`} />
        </div>
      </div>
    );
  }

  if (slug === 'bybit') {
    const textCls = size === 'lg' ? 'text-[13px]' : size === 'sm' ? 'text-[9px]' : 'text-[11px]';
    return (
      <div
        className={`${boxSize} bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0 overflow-hidden px-1`}
      >
        <span className={`font-[family-name:var(--font-latin)] font-black tracking-tight text-white leading-none ${textCls}`}>
          BYB<span className="text-[#F7A600]">I</span>T
        </span>
      </div>
    );
  }

  if (slug === 'mexc') {
    const peak = size === 'lg' ? 'w-3.5 h-5' : size === 'sm' ? 'w-2 h-3' : 'w-2.5 h-3.5';
    return (
      <div
        className={`${boxSize} bg-[#1972E2]/15 border border-[#1972E2]/40 flex items-center justify-center shrink-0 overflow-hidden`}
      >
        <div className="flex items-end gap-0.5">
          <span className={`${peak} rounded-t-full bg-gradient-to-t from-[#0EA5E9] to-[#38BDF8] -skew-x-12 block`} />
          <span className={`${peak} rounded-t-full bg-gradient-to-t from-[#1D4ED8] to-[#2563EB] skew-x-12 block`} />
        </div>
      </div>
    );
  }

  if (slug === 'gateio') {
    const ring = size === 'lg' ? 'w-7 h-7 border-[4.5px]' : size === 'sm' ? 'w-4 h-4 border-[3px]' : 'w-5 h-5 border-[3.5px]';
    const dot = size === 'lg' ? 'w-2 h-2' : 'w-1.5 h-1.5';
    return (
      <div
        className={`${boxSize} bg-[#17E6A1]/10 border border-[#17E6A1]/35 flex items-center justify-center shrink-0 overflow-hidden`}
      >
        <div className={`${ring} rounded-full border-[#2563EB] border-t-[#17E6A1] border-r-[#17E6A1] flex items-center justify-center`}>
          <span className={`${dot} rounded-full bg-[#17E6A1]`} />
        </div>
      </div>
    );
  }

  if (slug === 'xm') {
    const textCls = size === 'lg' ? 'text-lg' : size === 'sm' ? 'text-xs' : 'text-sm';
    return (
      <div
        className={`${boxSize} bg-[#DE2A2A]/15 border border-[#DE2A2A]/45 flex items-center justify-center shrink-0 overflow-hidden`}
      >
        <span className={`font-[family-name:var(--font-latin)] font-black tracking-tight leading-none ${textCls}`}>
          <span className="text-[#EF4444]">X</span>
          <span className="text-white">M</span>
        </span>
      </div>
    );
  }

  if (slug === 'exness') {
    const textCls = size === 'lg' ? 'text-lg' : size === 'sm' ? 'text-xs' : 'text-sm';
    return (
      <div
        className={`${boxSize} bg-[#FFCF01]/12 border border-[#FFCF01]/45 flex items-center justify-center shrink-0 overflow-hidden`}
      >
        <span className={`font-[family-name:var(--font-latin)] font-black tracking-tighter text-[#FFCF01] leading-none italic ${textCls}`}>
          ex
        </span>
      </div>
    );
  }

  if (slug === 'icmarkets') {
    const b1 = size === 'lg' ? 'w-1.5 h-3' : 'w-1 h-2';
    const b2 = size === 'lg' ? 'w-1.5 h-4' : 'w-1 h-3';
    const b3 = size === 'lg' ? 'w-1.5 h-5' : 'w-1 h-4';
    const icText = size === 'lg' ? 'text-xs' : size === 'sm' ? 'text-[9px]' : 'text-[10px]';
    return (
      <div
        className={`${boxSize} bg-[#22C55E]/12 border border-[#22C55E]/40 flex items-center justify-center shrink-0 overflow-hidden px-1`}
      >
        <div className="flex items-end gap-0.5">
          <span className={`${b1} bg-[#4ADE80] rounded-t-sm`} />
          <span className={`${b2} bg-[#22C55E] rounded-t-sm`} />
          <span className={`${b3} bg-[#16A34A] rounded-t-sm`} />
          <span className={`font-[family-name:var(--font-latin)] font-black text-white mr-0.5 leading-none ${icText}`}>
            IC
          </span>
        </div>
      </div>
    );
  }

  if (slug === 'fbs') {
    const textCls = size === 'lg' ? 'text-sm' : size === 'sm' ? 'text-[9px]' : 'text-[11px]';
    return (
      <div
        className={`${boxSize} bg-[#16A34A] border border-emerald-300/40 flex items-center justify-center shrink-0 shadow-md overflow-hidden`}
      >
        <span className={`font-[family-name:var(--font-latin)] font-black text-white tracking-tight ${textCls}`}>
          FBS
        </span>
      </div>
    );
  }

  const initials = platform.name.trim().slice(0, 2).toUpperCase() || 'ZP';
  return (
    <div
      style={{
        borderColor: `${platform.brand_color || '#F5B731'}66`,
        backgroundColor: `${platform.brand_color || '#F5B731'}1A`,
      }}
      className={`${boxSize} border flex items-center justify-center shrink-0 overflow-hidden`}
    >
      <span
        style={{ color: platform.brand_color || '#F5B731' }}
        className={`font-[family-name:var(--font-latin)] font-black tracking-tight ${
          size === 'lg' ? 'text-base' : 'text-xs'
        }`}
      >
        {initials}
      </span>
    </div>
  );
}
