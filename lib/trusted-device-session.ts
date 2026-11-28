import { NextRequest, NextResponse } from 'next/server';
import { db } from './db';
import { parseDeviceFromUserAgent } from './device';
import { formatTripoliDateTime } from './format';
import { dispatchNotification } from './push';
import {
  buildCookieOptions,
  DEVICE_COOKIE_NAME,
  DEVICE_COOKIE_TTL_SECONDS,
  generateOpaqueToken,
  getClientIp,
  hashToken,
  SESSION_COOKIE_NAME,
  USER_SESSION_TTL_SECONDS,
} from './security';
import { TrustedDevice, User } from './types';

export interface IssuedDeviceSession {
  rawSessionToken: string;
  rawDeviceToken: string;
  device: TrustedDevice;
  isNewDevice: boolean;
}

/**
 * Registers or touches a trusted device ONLY after strong authentication (OTP or WebAuthn Passkey),
 * creates a device-bound opaque user session, and notifies the user on new-device logins.
 * Never relies on User-Agent or device cookie alone as authentication proof.
 */
export async function issueAuthenticatedDeviceSession(params: {
  req: NextRequest;
  user: User;
  loginMethod: 'otp' | 'passkey';
}): Promise<IssuedDeviceSession> {
  const { req, user, loginMethod } = params;
  const rawUa = req.headers.get('user-agent') || null;
  const ip = getClientIp(req);
  const parsed = parseDeviceFromUserAgent(rawUa);

  const existingDeviceCount = await db.countActiveTrustedDevices(user.id);
  const incomingDeviceCookie = req.cookies.get(DEVICE_COOKIE_NAME)?.value?.trim();

  let device: TrustedDevice | null = null;
  let rawDeviceToken = incomingDeviceCookie || '';
  let isNewDevice = false;

  if (incomingDeviceCookie) {
    const existing = await db.findTrustedDeviceByTokenHash(
      user.id,
      hashToken(incomingDeviceCookie)
    );
    if (existing) {
      device =
        (await db.touchTrustedDevice(existing.id, {
          device_name: parsed.deviceName,
          device_type: parsed.deviceType,
          browser: parsed.browser,
          os: parsed.os,
          user_agent: rawUa,
          ip_address: ip,
        })) || existing;
    }
  }

  if (!device) {
    isNewDevice = true;
    rawDeviceToken = generateOpaqueToken();
    device = await db.createTrustedDevice({
      user_id: user.id,
      device_token_hash: hashToken(rawDeviceToken),
      device_name: parsed.deviceName,
      device_type: parsed.deviceType,
      browser: parsed.browser,
      os: parsed.os,
      user_agent: rawUa,
      ip_address: ip,
    });
  }

  const rawSessionToken = generateOpaqueToken();
  await db.createUserSession({
    user_id: user.id,
    device_id: device.id,
    token_hash: hashToken(rawSessionToken),
    user_agent: rawUa,
    ip_address: ip,
    expires_at: new Date(Date.now() + USER_SESSION_TTL_SECONDS * 1000).toISOString(),
  });

  await db.updateUser(user.id, { last_active_at: new Date().toISOString() });

  // Notify on login from a new device (whenever account already existed / had prior devices or onboarding)
  if (isNewDevice && (existingDeviceCount > 0 || user.onboarding_completed)) {
    const nowFormatted = formatTripoliDateTime(new Date().toISOString());
    const methodLabel = loginMethod === 'passkey' ? 'البصمة / Passkey' : 'رمز التحقق SMS';
    await dispatchNotification({
      userId: user.id,
      type: 'admin_alerts',
      fallbackTitle: 'تنبيه أمني: تسجيل دخول من جهاز جديد',
      fallbackBody: `تم تسجيل الدخول إلى حسابك في ZarnixPay عبر ${methodLabel} من جهاز ${device.device_name} (${device.os}) بتاريخ ${nowFormatted}. إذا لم تكن أنت، أزل الجهاز فوراً من إعدادات الحساب.`,
      actionUrl: '/account#trusted-devices',
      forceDeliver: true,
    }).catch(() => {});
  }

  return {
    rawSessionToken,
    rawDeviceToken,
    device,
    isNewDevice,
  };
}

export function attachAuthCookies(
  res: NextResponse,
  issued: Pick<IssuedDeviceSession, 'rawSessionToken' | 'rawDeviceToken'>
): void {
  res.cookies.set(
    SESSION_COOKIE_NAME,
    issued.rawSessionToken,
    buildCookieOptions(USER_SESSION_TTL_SECONDS)
  );
  res.cookies.set(
    DEVICE_COOKIE_NAME,
    issued.rawDeviceToken,
    buildCookieOptions(DEVICE_COOKIE_TTL_SECONDS)
  );
}
