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

  const body = (await req.json()) as {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
    scope?: 'admin' | 'user';
    autoSync?: boolean;
  };

  const scope: 'admin' | 'user' | 'auto' =
    body.scope === 'admin' ? 'admin' : body.scope === 'user' ? 'user' : 'auto';

  const actorId = await resolveActorId(req, scope);
  if (!actorId) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول لتفعيل الإشعارات الفورية' }, { status: 401 });
  }

  if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
    return NextResponse.json({ error: 'بيانات الاشتراك غير مكتملة' }, { status: 400 });
  }

  // If a browser is already registered as an Admin push receiver on this endpoint,
  // don't let background customer-page autoSync hijack its user_id away from the admin actor.
  if (scope !== 'admin' && body.autoSync) {
    const [existing, adminIds, adminAuth] = await Promise.all([
      db.getPushSubscriptionByEndpoint(body.endpoint),
      db.listNotifiableAdminIds(),
      isAdminAuthenticated(req),
    ]);
    if (
      existing &&
      existing.is_active &&
      adminIds.includes(existing.user_id) &&
      adminAuth.authorized
    ) {
      return NextResponse.json({ ok: true, preservedAdminScope: true });
    }
  }

  await db.savePushSubscription({
    user_id: actorId,
    endpoint: body.endpoint,
    p256dh: body.keys.p256dh,
    auth: body.keys.auth,
    user_agent: req.headers.get('user-agent') || null,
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
    scope?: 'admin' | 'user';
  };
  const scope: 'admin' | 'user' | 'auto' =
    body.scope === 'admin' ? 'admin' : body.scope === 'user' ? 'user' : 'auto';

  const actorId = await resolveActorId(req, scope);
  if (!actorId) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  if (body.endpoint) {
    await db.deactivatePushSubscription(body.endpoint);
  }
  await db.upsertUserNotificationPreferences(actorId, { web_push_enabled: false });
  return NextResponse.json({ ok: true });
}
