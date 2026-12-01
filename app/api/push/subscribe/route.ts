import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, isAdminAuthenticated } from '@/lib/auth';
import { db } from '@/lib/db';
import { verifyOrigin } from '@/lib/security';

async function resolveActorId(
  req: NextRequest,
  scope: 'admin' | 'user' | 'auto'
): Promise<string | null> {
  if (scope === 'admin') {
    const admin = await isAdminAuthenticated(req);
    return admin.authorized && admin.actorId ? admin.actorId : null;
  }
  if (scope === 'user') {
    const user = await getSessionUser(req);
    return user ? user.id : null;
  }
  const user = await getSessionUser(req);
  if (user) return user.id;
  const admin = await isAdminAuthenticated(req);
  if (admin.authorized && admin.actorId) return admin.actorId;
  return null;
}

export async function GET(req: NextRequest) {
  const scopeParam = req.nextUrl.searchParams.get('scope');
  const scope: 'admin' | 'user' | 'auto' =
    scopeParam === 'admin' ? 'admin' : scopeParam === 'user' ? 'user' : 'auto';
  const endpointParam = req.nextUrl.searchParams.get('endpoint')?.trim() || '';

  const actorId = await resolveActorId(req, scope);
  if (!actorId) {
    return NextResponse.json({
      subscribedCount: 0,
      adminTotalSubscriptions: 0,
      hasActiveSubscription: false,
      currentDeviceRegistered: false,
    });
  }

  const subs = await db.listUserPushSubscriptions(actorId);
  const currentDeviceRegistered = endpointParam
    ? subs.some((s) => s.endpoint === endpointParam)
    : subs.length > 0;

  let adminTotalSubscriptions = 0;
  if (scope === 'admin') {
    const allAdminSubs = await db.listAdminPushSubscriptions();
    adminTotalSubscriptions = allAdminSubs.length;
  }

  return NextResponse.json({
    subscribedCount: subs.length,
    adminTotalSubscriptions,
    hasActiveSubscription: subs.length > 0,
    currentDeviceRegistered,
  });
}

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    endpoint?: string;
    previousEndpoint?: string;
    keys?: { p256dh?: string; auth?: string };
    scope?: 'admin' | 'user' | 'auto';
    autoSync?: boolean;
  };

  const scope: 'admin' | 'user' | 'auto' =
    body.scope === 'admin' ? 'admin' : body.scope === 'user' ? 'user' : 'auto';

  const actorId = await resolveActorId(req, scope);
  if (!actorId) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول لتفعيل الإشعارات الفورية' }, { status: 401 });
  }

  const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  const p256dh = typeof body.keys?.p256dh === 'string' ? body.keys.p256dh.trim() : '';
  const auth = typeof body.keys?.auth === 'string' ? body.keys.auth.trim() : '';

  if (!endpoint || !endpoint.startsWith('https://') || !p256dh || !auth) {
    return NextResponse.json({ error: 'بيانات الاشتراك غير مكتملة' }, { status: 400 });
  }

  const userAgent = req.headers.get('user-agent') || null;
  const previousEndpoint =
    typeof body.previousEndpoint === 'string' && body.previousEndpoint.trim().startsWith('https://')
      ? body.previousEndpoint.trim()
      : '';

  if (previousEndpoint && previousEndpoint !== endpoint) {
    await db.migratePushSubscriptionEndpoint(previousEndpoint, {
      endpoint,
      p256dh,
      auth,
      user_agent: userAgent,
    });
  }

  await db.savePushSubscription({
    user_id: actorId,
    endpoint,
    p256dh,
    auth,
    user_agent: userAgent,
  });

  await db.upsertUserNotificationPreferences(actorId, { web_push_enabled: true });

  return NextResponse.json({ ok: true, preservedAdminScope: false });
}

export async function DELETE(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    endpoint?: string;
    scope?: 'admin' | 'user' | 'auto';
  };
  const scope: 'admin' | 'user' | 'auto' =
    body.scope === 'admin' ? 'admin' : body.scope === 'user' ? 'user' : 'auto';

  const actorId = await resolveActorId(req, scope);
  if (!actorId) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  let hasOtherBindings = false;
  if (endpoint) {
    const result = await db.deactivatePushSubscription(endpoint, actorId);
    hasOtherBindings = result.hasOtherBindings;
  }
  await db.upsertUserNotificationPreferences(actorId, { web_push_enabled: false });
  return NextResponse.json({ ok: true, hasOtherBindings });
}
