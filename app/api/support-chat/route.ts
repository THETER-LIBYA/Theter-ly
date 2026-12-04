import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { notifyAllAdmins } from '@/lib/push';
import { checkRateLimit, verifyOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json(
      { error: 'يرجى تسجيل الدخول لاستخدام الدعم المباشر' },
      { status: 401, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }

  const markRead = req.nextUrl.searchParams.get('markRead') === '1';
  const ownerKey = `user:${user.id}`;
  const thread = await db.getPrivateSupportThreadByOwner(ownerKey, markRead);

  return NextResponse.json(
    {
      ok: true,
      customerName: user.full_name,
      thread,
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json(
      { error: 'يرجى تسجيل الدخول لاستخدام الدعم المباشر' },
      { status: 401 }
    );
  }

  const limit = checkRateLimit(`support-chat:u:${user.id}`, 15, 5 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `يرجى الانتظار ${limit.retryAfterSec} ثانية قبل إرسال رسالة جديدة` },
      { status: 429 }
    );
  }

  let body: { message?: string };
  try {
    body = (await req.json()) as { message?: string };
  } catch {
    return NextResponse.json({ error: 'بيانات غير صالحة' }, { status: 400 });
  }

  const messageText = typeof body.message === 'string' ? body.message.trim() : '';
  if (!messageText) {
    return NextResponse.json({ error: 'يرجى كتابة نص الرسالة' }, { status: 400 });
  }
  if (messageText.length > 1500) {
    return NextResponse.json(
      { error: 'الرسالة طويلة جداً (الحد الأقصى 1500 حرف)' },
      { status: 400 }
    );
  }

  const siteContent = await db.getSiteContent();
  const appName = siteContent.app_name_ar || 'ZarnixPay';
  const senderName = user.full_name?.trim() || 'عميل';
  const ownerKey = `user:${user.id}`;

  const { thread } = await db.appendCustomerSupportChatMessage({
    ownerKey,
    userId: user.id,
    isRegistered: true,
    name: senderName,
    phone: user.phone,
    text: messageText,
    appName,
  });

  await notifyAllAdmins({
    fallbackTitle: `رسالة دعم مباشر جديدة من ${senderName}`,
    fallbackBody: messageText.slice(0, 140),
    actionUrl: '/admin?tab=support',
  }).catch(() => undefined);

  return NextResponse.json(
    {
      ok: true,
      customerName: senderName,
      thread,
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}
