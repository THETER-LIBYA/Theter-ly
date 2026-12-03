import { NextRequest, NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { getClientIp, verifyOrigin } from '@/lib/security';
import type { CryptoNetwork } from '@/lib/types';

export async function GET(req: NextRequest) {
  const check = await requireAdminPermission(req);
  if (!check.ok) return check.response;

  const hasAccess = check.admin.permissions.some(
    (p) => p === 'overview' || p === 'orders' || p === 'rates' || p === 'payments'
  );
  if (!hasAccess) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية استعراض إعدادات الشبكات' },
      { status: 403 }
    );
  }

  const settings = await db.getNetworkControlSettings();
  return NextResponse.json({ settings });
}

export async function PATCH(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const check = await requireAdminPermission(req);
  if (!check.ok) return check.response;
  const { admin } = check;

  const canManage =
    admin.permissions.includes('payments') || admin.permissions.includes('rates');
  if (!canManage) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل إعدادات شبكات التحويل' },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      bep20_enabled?: boolean;
      trc20_enabled?: boolean;
      default_network?: string;
    };

    let defaultNetwork: CryptoNetwork | undefined;
    if (body.default_network !== undefined) {
      const normalized = String(body.default_network).trim().toUpperCase();
      if (normalized !== 'BEP20' && normalized !== 'TRC20') {
        return NextResponse.json(
          { error: 'الشبكة الافتراضية يجب أن تكون BEP20 أو TRC20' },
          { status: 400 }
        );
      }
      defaultNetwork = normalized;
    }

    const settings = await db.updateNetworkControlSettings({
      bep20_enabled: typeof body.bep20_enabled === 'boolean' ? body.bep20_enabled : undefined,
      trc20_enabled: typeof body.trc20_enabled === 'boolean' ? body.trc20_enabled : undefined,
      default_network: defaultNetwork,
    });

    await db.appendAuditLog({
      actor_id: admin.actorId,
      actor_role: admin.actorRole,
      action: 'NETWORK_SETTINGS_UPDATED',
      target_type: 'network_settings',
      target_id: 'default',
      details_json: {
        bep20_enabled: settings.bep20_enabled,
        trc20_enabled: settings.trc20_enabled,
        default_network: settings.default_network,
      },
      ip_address: getClientIp(req),
    });

    return NextResponse.json({ ok: true, settings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر تحديث إعدادات الشبكات' },
      { status: 400 }
    );
  }
}
