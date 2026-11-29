import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  isTelegramConfigured,
  isVapidEnvConfigured,
  sendAdminTestExternalNotification,
} from '@/lib/push';
import { checkRateLimit, verifyOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await isAdminAuthenticated(req);
  if (!admin.authenticated || !admin.authorized || !admin.actorId) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: admin.authenticated ? 403 : 401 });
  }

  const [alerts, mySubs, allAdminSubs] = await Promise.all([
    db.listUserNotifications(admin.actorId, 40),
    db.listUserPushSubscriptions(admin.actorId),
    db.listAdminPushSubscriptions(),
  ]);

  const unreadCount = alerts.filter((a) => !a.is_read).length;

  return NextResponse.json({
    alerts,
    unreadCount,
    myPushSubscriptions: mySubs.length,
    totalAdminPushSubscriptions: allAdminSubs.length,
    telegramConfigured: isTelegramConfigured(),
    vapidEnvConfigured: isVapidEnvConfigured(),
  });
}

export async function PATCH(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }
  const admin = await isAdminAuthenticated(req);
  if (!admin.authenticated || !admin.authorized || !admin.actorId) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: admin.authenticated ? 403 : 401 });
  }

  const body = (await req.json().catch(() => ({}))) as { notificationId?: string };
  await db.markNotificationsRead(admin.actorId, body.notificationId);

  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }
  const admin = await isAdminAuthenticated(req);
  if (!admin.authenticated || !admin.authorized || !admin.actorId) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: admin.authenticated ? 403 : 401 });
  }

  const limit = checkRateLimit(`admin-test-alert:${admin.actorId}`, 12, 5 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `يرجى الانتظار ${limit.retryAfterSec} ثانية قبل إرسال اختبار جديد` },
      { status: 429 }
    );
  }

  const result = await sendAdminTestExternalNotification(admin.actorId);
  return NextResponse.json({ ok: true, ...result });
}
