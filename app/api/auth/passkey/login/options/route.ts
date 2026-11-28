import { NextRequest, NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { db } from '@/lib/db';
import {
  checkRateLimit,
  getClientIp,
  normalizeLibyanPhone,
  verifyOrigin,
} from '@/lib/security';
import { getWebAuthnRpConfig } from '@/lib/webauthn';

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(`passkey-login-opt:${ip}`, 30, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'محاولات كثيرة، يرجى المحاولة بعد قليل' },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { phone?: string };
    const rawPhone = (body.phone || '').trim();

    let scopedUserId: string | null = null;
    let allowCredentials: { id: string; transports?: string[] }[] | undefined;

    if (rawPhone) {
      const normalizedPhone = normalizeLibyanPhone(rawPhone);
      if (!normalizedPhone) {
        return NextResponse.json(
          { error: 'صيغة رقم الهاتف الليبي غير صحيحة' },
          { status: 400 }
        );
      }

      const user = await db.getUserByPhone(normalizedPhone);
      if (!user) {
        return NextResponse.json(
          { error: 'لا يوجد حساب مفعل بالبصمة لهذا الرقم، استخدم رمز التحقق SMS' },
          { status: 404 }
        );
      }
      if (user.is_banned) {
        return NextResponse.json(
          { error: 'تم حظر هذا الحساب، يرجى التواصل مع الدعم الفني' },
          { status: 403 }
        );
      }

      const passkeys = await db.listUserPasskeys(user.id);
      if (passkeys.length === 0) {
        return NextResponse.json(
          {
            error:
              'لم يتم تفعيل الدخول بالبصمة / Face ID على هذا الحساب بعد. سجل الدخول برمز SMS ثم فعّلها من إعدادات الحساب.',
          },
          { status: 404 }
        );
      }

      scopedUserId = user.id;
      allowCredentials = passkeys.map((pk) => ({
        id: pk.credential_id,
        transports: Array.isArray(pk.transports) ? pk.transports : [],
      }));
    }

    const rpConfig = getWebAuthnRpConfig(req);
    const options = await generateAuthenticationOptions({
      rpID: rpConfig.rpID,
      allowCredentials,
      userVerification: 'required',
      timeout: 120000,
    });

    await db.createWebAuthnChallenge({
      challenge: options.challenge,
      user_id: scopedUserId,
      purpose: 'authenticate',
      rp_id: rpConfig.rpID,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });

    return NextResponse.json({ ok: true, options });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر بدء تسجيل الدخول البيومتري' },
      { status: 500 }
    );
  }
}
