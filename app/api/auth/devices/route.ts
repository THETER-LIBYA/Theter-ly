import { NextRequest, NextResponse } from 'next/server';
import { getSessionContext } from '@/lib/auth';
import { db } from '@/lib/db';
import { parseDeviceFromUserAgent } from '@/lib/device';
import {
  buildCookieOptions,
  DEVICE_COOKIE_NAME,
  DEVICE_COOKIE_TTL_SECONDS,
  generateOpaqueToken,
  getClientIp,
  hashToken,
} from '@/lib/security';
import { TrustedDeviceView } from '@/lib/types';

export async function GET(req: NextRequest) {
  const ctx = await getSessionContext(req);
  if (!ctx) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 });
  }

  const { user, session } = ctx;
  let currentDeviceId = session.device_id || null;
  let newlyBoundDeviceToken: string | null = null;

  // Backfill legacy session created prior to migration 004 without firing a new-device alert
  if (!currentDeviceId) {
    const incomingCookie = req.cookies.get(DEVICE_COOKIE_NAME)?.value?.trim();
    let existing = incomingCookie
      ? await db.findTrustedDeviceByTokenHash(user.id, hashToken(incomingCookie))
      : null;

    if (!existing) {
      const rawUa = session.user_agent || req.headers.get('user-agent') || null;
      const parsed = parseDeviceFromUserAgent(rawUa);
      const rawDeviceToken = incomingCookie || generateOpaqueToken();
      if (!incomingCookie) newlyBoundDeviceToken = rawDeviceToken;
      existing = await db.createTrustedDevice({
        user_id: user.id,
        device_token_hash: hashToken(rawDeviceToken),
        device_name: parsed.deviceName,
        device_type: parsed.deviceType,
        browser: parsed.browser,
        os: parsed.os,
        user_agent: rawUa,
        ip_address: session.ip_address || getClientIp(req),
      });
    }

    await db.attachDeviceToSession(session.id, existing.id);
    currentDeviceId = existing.id;
  }

  const [devices, activeSessions, passkeys] = await Promise.all([
    db.listUserTrustedDevices(user.id),
    db.listActiveUserSessions(user.id),
    db.listUserPasskeys(user.id),
  ]);

  const sessionCountByDevice = new Map<string, number>();
  for (const s of activeSessions) {
    if (s.device_id) {
      sessionCountByDevice.set(s.device_id, (sessionCountByDevice.get(s.device_id) || 0) + 1);
    }
  }

  const deviceViews: TrustedDeviceView[] = devices.map((d) => {
    const count = sessionCountByDevice.get(d.id) || 0;
    return {
      id: d.id,
      device_name: d.device_name,
      device_type: d.device_type,
      browser: d.browser,
      os: d.os,
      ip_address: d.ip_address,
      is_trusted: d.is_trusted,
      is_current: d.id === currentDeviceId,
      has_active_session: count > 0,
      active_session_count: count,
      last_active_at: d.last_active_at,
      created_at: d.created_at,
    };
  });

  const safePasskeys = passkeys.map((pk) => ({
    id: pk.id,
    friendly_name: pk.friendly_name,
    device_type: pk.device_type,
    backed_up: pk.backed_up,
    created_at: pk.created_at,
    last_used_at: pk.last_used_at,
  }));

  const res = NextResponse.json({
    ok: true,
    currentDeviceId,
    devices: deviceViews,
    passkeys: safePasskeys,
  });

  if (newlyBoundDeviceToken) {
    res.cookies.set(
      DEVICE_COOKIE_NAME,
      newlyBoundDeviceToken,
      buildCookieOptions(DEVICE_COOKIE_TTL_SECONDS)
    );
  }

  return res;
}
