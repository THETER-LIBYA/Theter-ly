import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { db } from '@/lib/db';
import { getClientIp, sanitizeUrl, verifyOrigin } from '@/lib/security';
import type { PlatformDeliveryMode, TradingPlatformCategory } from '@/lib/types';

async function checkPlatformsAdmin(req: NextRequest) {
  const auth = await isAdminAuthenticated(req);
  if (!auth.authorized) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'غير مصرح' }, { status: 401 }),
    };
  }
  const canManage =
    auth.actorType === 'super_admin' ||
    auth.permissions.includes('payments') ||
    auth.permissions.includes('rates');
  if (!canManage) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: 'ليست لديك صلاحية إدارة منصات التداول' },
        { status: 403 }
      ),
    };
  }
  return { ok: true as const, admin: auth };
}

export async function GET(req: NextRequest) {
  const check = await checkPlatformsAdmin(req);
  if (!check.ok) return check.response;
  const platforms = await db.listTradingPlatforms(false);
  return NextResponse.json({ platforms });
}

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }
  const check = await checkPlatformsAdmin(req);
  if (!check.ok) return check.response;
  const { admin } = check;

  const body = (await req.json()) as {
    id?: string;
    name?: string;
    name_ar?: string;
    slug?: string;
    category?: TradingPlatformCategory;
    subtitle_ar?: string;
    banner_tagline_ar?: string;
    brand_color?: string;
    logo_url?: string | null;
    default_delivery_mode?: PlatformDeliveryMode;
    supports_wallet?: boolean;
    supports_uid?: boolean;
    uid_label_ar?: string;
    uid_placeholder_ar?: string;
    is_active?: boolean;
    display_order?: number;
  };

  const existing = body.id ? await db.getTradingPlatformBySlugOrId(body.id) : null;
  if (!existing && !body.name?.trim()) {
    return NextResponse.json({ error: 'اسم المنصة مطلوب' }, { status: 400 });
  }
  const category: TradingPlatformCategory | undefined =
    body.category === 'crypto' || body.category === 'forex' || body.category === 'other'
      ? body.category
      : existing
        ? undefined
        : 'crypto';
  const cleanLogo = body.logo_url ? sanitizeUrl(body.logo_url) || null : null;

  try {
    const saved = await db.saveTradingPlatform({
      id: body.id,
      name: body.name,
      name_ar: body.name_ar,
      slug: body.slug,
      category,
      subtitle_ar: body.subtitle_ar,
      banner_tagline_ar: body.banner_tagline_ar,
      brand_color: body.brand_color,
      logo_url: body.logo_url === null ? null : cleanLogo !== null ? cleanLogo : undefined,
      default_delivery_mode: body.default_delivery_mode,
      supports_wallet: body.supports_wallet,
      supports_uid: body.supports_uid,
      uid_label_ar: body.uid_label_ar,
      uid_placeholder_ar: body.uid_placeholder_ar,
      is_active: body.is_active,
      display_order: body.display_order,
    });

    await db.appendAuditLog({
      actor_id: admin.actorId,
      actor_role: admin.actorRole,
      action: body.id ? 'TRADING_PLATFORM_UPDATED' : 'TRADING_PLATFORM_CREATED',
      target_type: 'trading_platform',
      target_id: saved.id,
      details_json: {
        name: saved.name,
        category: saved.category,
        is_active: saved.is_active,
        supports_wallet: saved.supports_wallet,
        supports_uid: saved.supports_uid,
      },
      ip_address: getClientIp(req),
    });

    const platforms = await db.listTradingPlatforms(false);
    return NextResponse.json({ ok: true, platform: saved, platforms });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر حفظ المنصة' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  return POST(req);
}

export async function DELETE(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }
  const check = await checkPlatformsAdmin(req);
  if (!check.ok) return check.response;
  const { admin } = check;

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'معرف المنصة مطلوب' }, { status: 400 });
  }

  const deleted = await db.deleteTradingPlatform(id);
  if (!deleted) {
    return NextResponse.json({ error: 'المنصة غير موجودة' }, { status: 404 });
  }

  await db.appendAuditLog({
    actor_id: admin.actorId,
    actor_role: admin.actorRole,
    action: 'TRADING_PLATFORM_DELETED',
    target_type: 'trading_platform',
    target_id: id,
    details_json: {},
    ip_address: getClientIp(req),
  });

  const platforms = await db.listTradingPlatforms(false);
  return NextResponse.json({ ok: true, platforms });
}
