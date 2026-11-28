import { NextRequest, NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { db } from '@/lib/db';
import { checkRateLimit, getClientIp, verifyOrigin } from '@/lib/security';
import { attachAuthCookies, issueAuthenticatedDeviceSession } from '@/lib/trusted-device-session';
import { getWebAuthnRpConfig } from '@/lib/webauthn';

function extractChallengeFromClientData(clientDataB64Url?: string): string | null {
  if (!clientDataB64Url) return null;
  try {
    const json = JSON.parse(Buffer.from(clientDataB64Url, 'base64url').toString('utf8')) as {
      challenge?: string;
    };
    return typeof json.challenge === 'string' ? json.challenge : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(`passkey-login-ver:${ip}`, 30, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'محاولات كثيرة، يرجى المحاولة بعد قليل' },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as { response?: AuthenticationResponseJSON };
    const authResponse = body.response;
    if (
      !authResponse ||
      !authResponse.id ||
      !authResponse.response?.clientDataJSON ||
      !authResponse.response?.authenticatorData ||
      !authResponse.response?.signature
    ) {
      return NextResponse.json(
        { error: 'بيانات التحقق البيومتري غير مكتملة' },
        { status: 400 }
      );
    }

    const clientChallenge = extractChallengeFromClientData(
      authResponse.response.clientDataJSON
    );
    if (!clientChallenge) {
      return NextResponse.json({ error: 'تحدي الأمان غير صالح' }, { status: 400 });
    }

    const passkey = await db.getUserPasskeyByCredentialId(authResponse.id);
    if (!passkey) {
      return NextResponse.json(
        { error: 'مفتاح المرور غير مسجل في ZarnixPay، يرجى الدخول برمز التحقق SMS' },
        { status: 401 }
      );
    }

    const challengeRecord = await db.consumeWebAuthnChallenge(
      clientChallenge,
      'authenticate'
    );
    if (!challengeRecord) {
      return NextResponse.json(
        { error: 'انتهت صلاحية تحدي الدخول أو تم استخدامه مسبقاً' },
        { status: 400 }
      );
    }

    if (challengeRecord.user_id && challengeRecord.user_id !== passkey.user_id) {
      return NextResponse.json(
        { error: 'مفتاح المرور لا يطابق الحساب المحدد' },
        { status: 403 }
      );
    }

    const user = await db.getUserById(passkey.user_id);
    if (!user) {
      return NextResponse.json({ error: 'الحساب غير موجود' }, { status: 404 });
    }
    if (user.is_banned) {
      return NextResponse.json(
        { error: 'تم حظر هذا الحساب، يرجى التواصل مع الدعم الفني' },
        { status: 403 }
      );
    }

    const rpConfig = getWebAuthnRpConfig(req);
    const verification = await verifyAuthenticationResponse({
      response: authResponse,
      expectedChallenge: challengeRecord.challenge,
      expectedOrigin: rpConfig.expectedOrigins,
      expectedRPID: Array.from(new Set([passkey.rp_id, rpConfig.rpID])),
      credential: {
        id: passkey.credential_id,
        publicKey: Uint8Array.from(Buffer.from(passkey.public_key, 'base64url')),
        counter: Number(passkey.counter || 0),
        transports: passkey.transports || [],
      },
      requireUserVerification: true,
    });

    if (!verification.verified) {
      return NextResponse.json(
        { error: 'تعذر التحقق من التوقيع البيومتري' },
        { status: 401 }
      );
    }

    await db.updateUserPasskeyUsage(
      passkey.id,
      verification.authenticationInfo.newCounter
    );

    const issued = await issueAuthenticatedDeviceSession({
      req,
      user,
      loginMethod: 'passkey',
    });
    const freshUser = (await db.getUserById(user.id)) || user;

    const res = NextResponse.json({
      ok: true,
      user: freshUser,
      token: issued.rawSessionToken,
      deviceId: issued.device.id,
      isNewDevice: issued.isNewDevice,
      needsTerms: !freshUser.terms_accepted_at,
      needsOnboarding: !freshUser.onboarding_completed,
    });
    attachAuthCookies(res, issued);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'فشل تسجيل الدخول البيومتري' },
      { status: 401 }
    );
  }
}
