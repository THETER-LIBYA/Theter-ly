import { NextRequest, NextResponse } from 'next/server';
import { getSessionContext } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  buildCookieOptions,
  DEVICE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  verifyOrigin,
} from '@/lib/security';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const ctx = await getSessionContext(req);
  if (!ctx) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: 'معرف الجهاز غير صالح' }, { status: 400 });
  }

  const device = await db.getTrustedDeviceById(id);
  if (!device || device.user_id !== ctx.user.id || device.revoked_at) {
    return NextResponse.json({ error: 'الجهاز غير موجود' }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (body.action !== 'revoke_session') {
    return NextResponse.json({ error: 'إجراء غير مدعوم' }, { status: 400 });
  }

  const isCurrent = ctx.session.device_id === device.id;
  const revokedCount = await db.revokeDeviceSessionsOnly(ctx.user.id, device.id);

  const res = NextResponse.json({
    ok: true,
    revokedSessionsCount: revokedCount,
    signedOutCurrent: isCurrent,
  });

  if (isCurrent) {
    res.cookies.set(SESSION_COOKIE_NAME, '', buildCookieOptions(0));
  }

  return res;
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const ctx = await getSessionContext(req);
  if (!ctx) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: 'معرف الجهاز غير صالح' }, { status: 400 });
  }

  const isCurrent = ctx.session.device_id === id;
  const result = await db.revokeAndRemoveTrustedDevice(ctx.user.id, id);

  if (!result.deviceFound) {
    return NextResponse.json({ error: 'الجهاز غير موجود' }, { status: 404 });
  }

  const res = NextResponse.json({
    ok: true,
    revokedSessionsCount: result.revokedSessionsCount,
    removedCurrent: isCurrent,
  });

  if (isCurrent) {
    res.cookies.set(SESSION_COOKIE_NAME, '', buildCookieOptions(0));
    res.cookies.set(DEVICE_COOKIE_NAME, '', buildCookieOptions(0));
  }

  return res;
}
