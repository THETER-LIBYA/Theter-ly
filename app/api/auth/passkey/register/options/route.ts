import { NextRequest, NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkRateLimit, getClientIp, verifyOrigin } from '@/lib/security';
import { getWebAuthnRpConfig } from '@/lib/webauthn';

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(`passkey-reg-opt:${user.id}:${ip}`, 15, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'محاولات كثيرة، يرجى المحاولة بعد قليل' },
      { status: 429 }
    );
  }

  try {
    const existingPasskeys = await db.listUserPasskeys(user.id);
    const rpConfig = getWebAuthnRpConfig(req);

    const options = await generateRegistrationOptions({
      rpName: rpConfig.rpName,
      rpID: rpConfig.rpID,
      userName: `+${user.phone}`,
      userDisplayName: user.full_name || `+${user.phone}`,
      userID: new TextEncoder().encode(user.id),
      attestationType: 'none',
      excludeCredentials: existingPasskeys.map((pk) => ({
        id: pk.credential_id,
        transports: Array.isArray(pk.transports) ? pk.transports : [],
      })),
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'required',
        userVerification: 'required',
      },
      preferredAuthenticatorType: 'localDevice',
      timeout: 120000,
    });

    await db.createWebAuthnChallenge({
      challenge: options.challenge,
      user_id: user.id,
      purpose: 'register',
      rp_id: rpConfig.rpID,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });

    return NextResponse.json({ ok: true, options });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر بدء تفعيل البصمة' },
      { status: 500 }
    );
  }
}
