import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { notifyAllAdmins } from '@/lib/push';
import {
  bindReferralAttributionOnSignup,
  ensureUserReferralCode,
} from '@/lib/referrals';
import { REFERRAL_COOKIE_NAME } from '@/lib/referral-math';
import {
  checkRateLimit,
  getClientIp,
  hashOtp,
  normalizeLibyanPhone,
  verifyOrigin,
} from '@/lib/security';
import {
  attachAuthCookies,
  issueAuthenticatedDeviceSession,
} from '@/lib/trusted-device-session';

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`verify-otp-ip:${ip}`, 20, 10 * 60 * 1000);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: 'محاولات تحقق كثيرة، يرجى المحاولة بعد قليل' },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      phone?: string;
      code?: string;
      fullName?: string;
      referralCode?: string;
    };

    const phone = normalizeLibyanPhone(body.phone || '');
    const code = (body.code || '').trim();
    if (!phone || !/^\d{4,8}$/.test(code)) {
      return NextResponse.json(
        { error: 'رقم الهاتف أو رمز التحقق غير صالح' },
        { status: 400 }
      );
    }

    const otpSession = await db.getLatestOtpSession(phone);
    if (!otpSession) {
      return NextResponse.json(
        { error: 'لا يوجد رمز تحقق نشط لهذا الرقم، يرجى طلب رمز جديد' },
        { status: 400 }
      );
    }

    if (new Date(otpSession.expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { error: 'انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد' },
        { status: 400 }
      );
    }

    if (otpSession.attempts >= 5) {
      return NextResponse.json(
        { error: 'تم تجاوز عدد المحاولات المسموح بها، يرجى طلب رمز جديد' },
        { status: 429 }
      );
    }

    const submittedHash = hashOtp(phone, code);
    const a = Buffer.from(submittedHash, 'hex');
    const b = Buffer.from(otpSession.pin_hash, 'hex');
    const isMatch = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!isMatch) {
      await db.updateOtpSession(otpSession.id, { attempts: otpSession.attempts + 1 });
      return NextResponse.json(
        { error: 'رمز التحقق غير صحيح' },
        { status: 401 }
      );
    }

    await db.updateOtpSession(otpSession.id, { verified_at: new Date().toISOString() });

    let user = await db.getUserByPhone(phone);
    const isNewUser = !user;
    if (!user) {
      user = await db.upsertUserByPhone(phone, {
        full_name: body.fullName?.trim() || 'عميل ZarnixPay',
        kyc_status: 'unverified',
        onboarding_completed: false,
      });
    } else if (body.fullName?.trim() && (user.full_name === 'عميل ZarnixPay' || user.full_name === 'عميل تيتر ليبيا')) {
      user = (await db.updateUser(user.id, { full_name: body.fullName.trim() })) || user;
    }

    if (user.is_banned) {
      return NextResponse.json(
        { error: 'تم حظر هذا الحساب، يرجى التواصل مع الدعم الفني' },
        { status: 403 }
      );
    }

    const issued = await issueAuthenticatedDeviceSession({
      req,
      user,
      loginMethod: 'otp',
    });
    user = (await db.getUserById(user.id)) || user;

    // Ensure every user has a unique referral code
    await ensureUserReferralCode(user.id).catch(() => undefined);

    // Attribute ONLY newly registered accounts (never existing accounts!)
    let referralBound = false;
    if (isNewUser) {
      const refCookie = req.cookies.get(REFERRAL_COOKIE_NAME)?.value;
      const candidateRefCode = refCookie || body.referralCode;
      if (candidateRefCode) {
        const attrRes = await bindReferralAttributionOnSignup({
          referredUser: user,
          rawCode: candidateRefCode,
          signupIp: ip,
          signupDeviceHash: issued.device.device_token_hash,
        }).catch(() => ({ bound: false }));
        referralBound = Boolean(attrRes.bound);
      }

      await notifyAllAdmins({
        fallbackTitle: 'مستخدم جديد سجّل في ZarnixPay',
        fallbackBody: `انضم عميل جديد برقم الهاتف +${user.phone} (${user.full_name}).`,
        actionUrl: '/admin?tab=users',
      }).catch(() => undefined);
    }

    const res = NextResponse.json({
      ok: true,
      user,
      token: issued.rawSessionToken,
      deviceId: issued.device.id,
      isNewDevice: issued.isNewDevice,
      referralBound,
      needsTerms: !user.terms_accepted_at,
      needsOnboarding: !user.onboarding_completed,
    });
    attachAuthCookies(res, issued);
    if (referralBound || isNewUser) {
      res.cookies.set(REFERRAL_COOKIE_NAME, '', { path: '/', maxAge: 0 });
    }
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'فشل التحقق من الرمز' },
      { status: 500 }
    );
  }
}
