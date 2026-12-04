import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  normalizeReferralCode,
  REFERRAL_COOKIE_NAME,
  REFERRAL_COOKIE_TTL_SECONDS,
} from '@/lib/referral-math';
import { buildCookieOptions, checkRateLimit, getClientIp, SESSION_COOKIE_NAME } from '@/lib/security';

function resolvePublicOrigin(req: NextRequest): string {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (host) {
    const proto =
      req.headers.get('x-forwarded-proto') ||
      (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  return req.nextUrl.origin;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const ip = getClientIp(req);
  checkRateLimit(`ref-visit:${ip}`, 60, 5 * 60 * 1000);

  const { code: rawParam } = await context.params;
  const code = normalizeReferralCode(rawParam);
  const origin = resolvePublicOrigin(req);

  const hasSessionCookie = Boolean(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  const targetUrl = new URL(hasSessionCookie ? '/' : '/login', origin);

  if (!code) {
    return NextResponse.redirect(targetUrl);
  }

  const refRecord = await db.getReferralCodeByCode(code);
  const settings = await db.getReferralSettings();

  if (refRecord && refRecord.is_active && settings.is_enabled) {
    if (!hasSessionCookie) {
      targetUrl.searchParams.set('ref', '1');
    }
    const res = NextResponse.redirect(targetUrl);
    res.cookies.set(
      REFERRAL_COOKIE_NAME,
      refRecord.code,
      buildCookieOptions(REFERRAL_COOKIE_TTL_SECONDS)
    );
    // Clear guest cookie so visitor lands directly on onboarding/login if invited
    res.cookies.set('tl_guest', '', { path: '/', maxAge: 0 });
    return res;
  }

  return NextResponse.redirect(targetUrl);
}
