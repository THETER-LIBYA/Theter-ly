import { NextRequest, NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { getClientIp, verifyOrigin } from '@/lib/security';
import type { EnrichedWalletTopupRequest, WalletTopupStatus } from '@/lib/types';

export async function GET(req: NextRequest) {
  const check = await requireAdminPermission(req);
  if (!check.ok) return check.response;
  const hasAccess = check.admin.permissions.some(
    (p) => p === 'overview' || p === 'orders' || p === 'rates'
  );
  if (!hasAccess) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية استعراض بيانات المحفظة' },
      { status: 403 }
    );
  }

  const statusParam = req.nextUrl.searchParams.get('status') as WalletTopupStatus | null;
  const [settings, topups, users, accounts, balancesMap] = await Promise.all([
    db.getWalletControlSettings(),
    db.listWalletTopups({ status: statusParam || undefined, limit: 300 }),
    db.listUsers(),
    db.listPaymentAccounts(),
    db.getAllWalletBalancesMap(),
  ]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const accMap = new Map(accounts.map((a) => [a.id, a]));

  const enriched: EnrichedWalletTopupRequest[] = topups.map((t) => ({
    ...t,
    user: userMap.get(t.user_id) || null,
    bank_account: t.bank_account_id ? accMap.get(t.bank_account_id) || null : null,
  }));

  const pendingTopupsCount = topups.filter((t) =>
    ['pending_review', 'under_review', 'needs_edit'].includes(t.status)
  ).length;
  const completedTopupsTotalLyd = topups
    .filter((t) => t.status === 'completed')
    .reduce((acc, t) => acc + Number(t.amount_lyd || 0), 0);
  const totalUserBalancesLyd = Object.values(balancesMap).reduce(
    (acc, b) => acc + Number(b.balance_lyd || 0),
    0
  );

  return NextResponse.json({
    settings,
    topups: enriched,
    stats: {
      pendingTopupsCount,
      completedTopupsTotalLyd,
      totalUserBalancesLyd,
    },
  });
}

export async function PATCH(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }
  const check = await requireAdminPermission(req, 'rates');
  if (!check.ok) return check.response;
  const { admin } = check;

  try {
    const body = (await req.json()) as {
      wallet_topup_enabled?: boolean;
      wallet_buy_only?: boolean;
      min_topup_lyd?: number;
      max_topup_lyd?: number;
    };

    const settings = await db.updateWalletControlSettings({
      wallet_topup_enabled:
        typeof body.wallet_topup_enabled === 'boolean' ? body.wallet_topup_enabled : undefined,
      wallet_buy_only:
        typeof body.wallet_buy_only === 'boolean' ? body.wallet_buy_only : undefined,
      min_topup_lyd: body.min_topup_lyd !== undefined ? Number(body.min_topup_lyd) : undefined,
      max_topup_lyd: body.max_topup_lyd !== undefined ? Number(body.max_topup_lyd) : undefined,
    });

    await db.appendAuditLog({
      actor_id: admin.actorId,
      actor_role: admin.actorRole,
      action: 'WALLET_SETTINGS_UPDATED',
      target_type: 'wallet_settings',
      target_id: 'default',
      details_json: {
        wallet_topup_enabled: settings.wallet_topup_enabled,
        wallet_buy_only: settings.wallet_buy_only,
        min_topup_lyd: settings.min_topup_lyd,
        max_topup_lyd: settings.max_topup_lyd,
      },
      ip_address: getClientIp(req),
    });

    return NextResponse.json({ ok: true, settings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر تحديث إعدادات المحفظة' },
      { status: 400 }
    );
  }
}
