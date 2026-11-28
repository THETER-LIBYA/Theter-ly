import { NextRequest, NextResponse } from 'next/server';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { parseDeviceFromUserAgent } from '@/lib/device';
import { checkRateLimit, getClientIp, verifyOrigin } from '@/lib/security';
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

  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(`passkey-reg-ver:${user.id}:${ip}`, 15, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'محاولات كثيرة، يرجى المحاولة بعد قليل' },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      response?: RegistrationResponseJSON;
      friendlyName?: string;
    };

    if (!body.response || !body.response.id || !body.response.response?.clientDataJSON) {
      return NextResponse.json(
        { error: 'بيانات التحقق البيومتري غير مكتملة' },
        { status: 400 }
      );
    }

    const clientChallenge = extractChallengeFromClientData(
      body.response.response.clientDataJSON
    );
    if (!clientChallenge) {
      return NextResponse.json({ error: 'تحدي الأمان غير صالح' }, { status: 400 });
    }

    const challengeRecord = await db.consumeWebAuthnChallenge(
      clientChallenge,
      'register',
      user.id
    );
    if (!challengeRecord) {
      return NextResponse.json(
        { error: 'انتهت صلاحية طلب التفعيل أو تم استخدامه مسبقاً، أعد المحاولة' },
        { status: 400 }
      );
    }

    const rpConfig = getWebAuthnRpConfig(req);
    const verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: challengeRecord.challenge,
      expectedOrigin: rpConfig.expectedOrigins,
      expectedRPID: challengeRecord.rp_id || rpConfig.rpID,
      requireUserPresence: true,
      requireUserVerification: true,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: 'فشل التحقق التشفيري لمفتاح المرور' },
        { status: 400 }
      );
    }

    const { credential, credentialDeviceType, credentialBackedUp, aaguid } =
      verification.registrationInfo;

    const existing = await db.getUserPasskeyByCredentialId(credential.id);
    if (existing) {
      return NextResponse.json(
        { error: 'مفتاح المرور هذا مسجل بالفعل في الحساب' },
        { status: 409 }
      );
    }

    const parsedDevice = parseDeviceFromUserAgent(req.headers.get('user-agent'));
    const requestedName = (body.friendlyName || '').trim().slice(0, 80);
    const friendlyName = requestedName || parsedDevice.deviceName;

    const passkey = await db.createUserPasskey({
      user_id: user.id,
      credential_id: credential.id,
      public_key: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      device_type: credentialDeviceType,
      backed_up: credentialBackedUp,
      transports: Array.isArray(credential.transports) ? credential.transports : [],
      aaguid: aaguid || null,
      friendly_name: friendlyName,
      rp_id: challengeRecord.rp_id || rpConfig.rpID,
    });

    return NextResponse.json({
      ok: true,
      passkey: {
        id: passkey.id,
        friendly_name: passkey.friendly_name,
        device_type: passkey.device_type,
        backed_up: passkey.backed_up,
        created_at: passkey.created_at,
        last_used_at: passkey.last_used_at,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر تسجيل مفتاح المرور البيومتري' },
      { status: 400 }
    );
  }
}
