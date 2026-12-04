import { NextRequest, NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/auth';
import { db, SUPER_ADMIN_ACTOR_ID } from '@/lib/db';
import {
  formatLydFromFils,
  formatUsdFromCents,
  formatUsdtFromMicro,
} from '@/lib/referral-math';
import {
  adminAdjustReferrerBalance,
  approvePendingReferralReward,
  rejectPendingReferralReward,
  reverseReferralRewardForOrder,
} from '@/lib/referrals';
import { getClientIp, verifyOrigin } from '@/lib/security';

function csvEscape(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(req: NextRequest) {
  const check = await requireAdminPermission(req, 'referrals');
  if (!check.ok) return check.response;

  const format = req.nextUrl.searchParams.get('format');
  const [settings, attributions, rewards, ledger, auditLogs, users, orders, rates] =
    await Promise.all([
      db.getReferralSettings(),
      db.listReferralAttributions(),
      db.listReferralRewards(),
      db.listReferralLedger({ limit: 400 }),
      db.listReferralAuditLogs(200),
      db.listUsers(),
      db.listOrders({ type: 'buy', limit: 1000 }),
      db.getExchangeRates(),
    ]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const orderMap = new Map(orders.map((o) => [o.id, o]));

  const enrichedAttributions = attributions.map((attr) => {
    const referrer = userMap.get(attr.referrer_user_id);
    const referred = userMap.get(attr.referred_user_id);
    return {
      ...attr,
      cumulative_usdt_formatted: formatUsdtFromMicro(attr.cumulative_eligible_micro_usdt, 2),
      cumulative_rewarded_usd: formatUsdFromCents(attr.cumulative_rewarded_cents),
      referrer_name: referrer?.full_name || 'غير معروف',
      referrer_phone: referrer?.phone || '',
      referred_name: referred?.full_name || 'غير معروف',
      referred_phone: referred?.phone || '',
      referred_kyc_status: referred?.kyc_status || 'unverified',
    };
  });

  const enrichedRewards = rewards.map((r) => {
    const referrer = userMap.get(r.referrer_user_id);
    const referred = userMap.get(r.referred_user_id);
    const order = orderMap.get(r.order_id);
    return {
      ...r,
      order_usdt_formatted: formatUsdtFromMicro(r.order_usdt_micro, 2),
      cumulative_usdt_after_formatted: formatUsdtFromMicro(r.cumulative_usdt_micro_after, 2),
      reward_usd: formatUsdFromCents(r.reward_cents),
      lyd_formatted: r.lyd_amount_fils !== null ? formatLydFromFils(r.lyd_amount_fils) : null,
      referrer_name: referrer?.full_name || 'غير معروف',
      referrer_phone: referrer?.phone || '',
      referred_name: referred?.full_name || 'غير معروف',
      referred_phone: referred?.phone || '',
      referred_kyc_status: referred?.kyc_status || 'unverified',
      order_status: order?.status || 'completed',
      order_lyd_amount: order ? Number(order.lyd_amount) : null,
    };
  });

  const enrichedLedger = ledger.map((l) => {
    const referrer = userMap.get(l.referrer_user_id);
    const referred = l.referred_user_id ? userMap.get(l.referred_user_id) : undefined;
    return {
      ...l,
      amount_usd_formatted: formatUsdFromCents(l.amount_usd_cents),
      amount_lyd_formatted:
        l.amount_lyd_fils !== null ? formatLydFromFils(l.amount_lyd_fils) : null,
      referrer_name: referrer?.full_name || 'غير معروف',
      referrer_phone: referrer?.phone || '',
      referred_name: referred?.full_name || null,
    };
  });

  if (format === 'csv') {
    const headers = [
      'Reward ID',
      'Created At',
      'Order Number',
      'Referrer Name',
      'Referrer Phone',
      'Referred Name',
      'Referred Phone',
      'Referred KYC',
      'Order USDT',
      'Cumulative USDT',
      'Reward USD',
      'Status',
      'Applied Rate',
      'Locked LYD',
      'Note',
    ];
    const lines = [headers.map(csvEscape).join(',')];
    for (const r of enrichedRewards) {
      lines.push(
        [
          r.id,
          r.created_at,
          r.order_number,
          r.referrer_name,
          r.referrer_phone,
          r.referred_name,
          r.referred_phone,
          r.referred_kyc_status,
          r.order_usdt_formatted,
          r.cumulative_usdt_after_formatted,
          r.reward_usd,
          r.status,
          r.exchange_rate_applied ?? '',
          r.lyd_formatted ?? '',
          r.admin_note ?? '',
        ]
          .map(csvEscape)
          .join(',')
      );
    }
    const bom = '\uFEFF';
    return new NextResponse(bom + lines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="zarnixpay-referrals-report-${new Date().toISOString().slice(0, 10)}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const pendingCents = rewards
    .filter((r) => r.status === 'pending')
    .reduce((sum, r) => sum + r.reward_cents, 0);
  const approvedCents = rewards
    .filter((r) => r.status === 'approved')
    .reduce((sum, r) => sum + r.reward_cents, 0);
  const paidCents = rewards
    .filter((r) => r.status === 'paid')
    .reduce((sum, r) => sum + r.reward_cents, 0);
  const reversedCents = rewards
    .filter((r) => r.status === 'reversed' || r.status === 'rejected')
    .reduce((sum, r) => sum + r.reward_cents, 0);
  const totalEligibleUsdtMicro = attributions.reduce(
    (sum, a) => sum + a.cumulative_eligible_micro_usdt,
    0
  );

  return NextResponse.json({
    settings,
    currentUsdLydRate: Number(rates.base_usd_lyd || 11.4),
    campaignStats: {
      totalAttributions: attributions.length,
      qualifiedCount: enrichedAttributions.filter((a) => a.referred_kyc_status === 'verified').length,
      pendingKycCount: enrichedAttributions.filter((a) => a.referred_kyc_status !== 'verified').length,
      suspiciousCount: enrichedAttributions.filter((a) => a.is_suspicious || a.status === 'flagged').length,
      totalEligibleUsdtFormatted: formatUsdtFromMicro(totalEligibleUsdtMicro, 2),
      pendingRewardsCount: rewards.filter((r) => r.status === 'pending').length,
      pendingCents,
      pendingUsd: formatUsdFromCents(pendingCents),
      approvedCents,
      approvedUsd: formatUsdFromCents(approvedCents),
      paidCents,
      paidUsd: formatUsdFromCents(paidCents),
      reversedCents,
      reversedUsd: formatUsdFromCents(reversedCents),
    },
    attributions: enrichedAttributions,
    rewards: enrichedRewards,
    ledger: enrichedLedger,
    auditLogs,
  });
}

export async function PATCH(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const check = await requireAdminPermission(req, 'referrals');
  if (!check.ok) return check.response;
  const { admin } = check;
  const ip = getClientIp(req);

  try {
    const body = (await req.json()) as {
      action?:
        | 'update_settings'
        | 'approve_reward'
        | 'reject_reward'
        | 'reverse_reward'
        | 'resolve_attribution'
        | 'adjust_balance';
      // update_settings
      is_enabled?: boolean;
      require_kyc_verified?: boolean;
      auto_approve_rewards?: boolean;
      reward_cents?: number;
      qualifying_usdt?: number;
      min_withdrawal_cents?: number;
      max_reward_per_user_cents?: number | null;
      // reward actions
      rewardId?: string;
      orderId?: string;
      adminNote?: string;
      reason?: string;
      // attribution actions
      attributionId?: string;
      decision?: 'clear_to_qualified' | 'reject';
      // balance adjustment
      referrerUserId?: string;
      amountUsdCents?: number;
    };

    if (body.action === 'update_settings') {
      const updated = await db.updateReferralSettings({
        ...(typeof body.is_enabled === 'boolean' ? { is_enabled: body.is_enabled } : {}),
        ...(typeof body.require_kyc_verified === 'boolean'
          ? { require_kyc_verified: body.require_kyc_verified }
          : {}),
        ...(typeof body.auto_approve_rewards === 'boolean'
          ? { auto_approve_rewards: body.auto_approve_rewards }
          : {}),
        ...(body.reward_cents !== undefined ? { reward_cents: Number(body.reward_cents) } : {}),
        ...(body.qualifying_usdt !== undefined
          ? { qualifying_usdt: Number(body.qualifying_usdt) }
          : {}),
        ...(body.min_withdrawal_cents !== undefined
          ? { min_withdrawal_cents: Number(body.min_withdrawal_cents) }
          : {}),
        ...(body.max_reward_per_user_cents !== undefined
          ? {
              max_reward_per_user_cents:
                body.max_reward_per_user_cents === null || body.max_reward_per_user_cents === 0
                  ? null
                  : Number(body.max_reward_per_user_cents),
            }
          : {}),
        updated_by: admin.actorId,
      });

      await db.appendReferralAuditLog({
        actor_id: admin.actorId,
        actor_role: admin.actorRole,
        action: 'REFERRAL_SETTINGS_UPDATED',
        target_type: 'referral_settings',
        target_id: 'default',
        reason: 'Admin updated referral program settings',
        details_json: updated as unknown as Record<string, unknown>,
        ip_address: ip,
      });

      await db.appendAuditLog({
        actor_id: admin.actorId,
        actor_role: admin.actorRole,
        action: 'REFERRAL_SETTINGS_UPDATED',
        target_type: 'referral_settings',
        target_id: 'default',
        details_json: updated as unknown as Record<string, unknown>,
        ip_address: ip,
      });

      return NextResponse.json({ ok: true, settings: updated });
    }

    if (body.action === 'approve_reward') {
      if (!body.rewardId) {
        return NextResponse.json({ error: 'معرف المكافأة مطلوب' }, { status: 400 });
      }
      const res = await approvePendingReferralReward({
        rewardId: body.rewardId,
        actorId: admin.actorId || SUPER_ADMIN_ACTOR_ID,
        actorRole: admin.actorRole,
        adminNote: body.adminNote,
        ipAddress: ip,
      });
      return NextResponse.json({ ok: true, reward: res.reward });
    }

    if (body.action === 'reject_reward') {
      if (!body.rewardId) {
        return NextResponse.json({ error: 'معرف المكافأة مطلوب' }, { status: 400 });
      }
      const reward = await rejectPendingReferralReward({
        rewardId: body.rewardId,
        actorId: admin.actorId || SUPER_ADMIN_ACTOR_ID,
        actorRole: admin.actorRole,
        reason: body.reason || '',
        ipAddress: ip,
      });
      return NextResponse.json({ ok: true, reward });
    }

    if (body.action === 'reverse_reward') {
      let targetOrderId = body.orderId;
      if (!targetOrderId && body.rewardId) {
        const rw = await db.getReferralRewardById(body.rewardId);
        targetOrderId = rw?.order_id;
      }
      if (!targetOrderId) {
        return NextResponse.json({ error: 'معرف الطلب أو المكافأة مطلوب' }, { status: 400 });
      }
      const res = await reverseReferralRewardForOrder({
        orderId: targetOrderId,
        actorId: admin.actorId || SUPER_ADMIN_ACTOR_ID,
        actorRole: admin.actorRole,
        reason: body.reason || '',
        ipAddress: ip,
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (body.action === 'resolve_attribution') {
      if (!body.attributionId || !body.decision) {
        return NextResponse.json({ error: 'معرف الإحالة والقرار مطلوبان' }, { status: 400 });
      }
      const reason = (body.reason || '').trim();
      if (reason.length < 3) {
        return NextResponse.json({ error: 'سبب القرار الإداري إلزامي (3 أحرف على الأقل)' }, { status: 400 });
      }
      const attr = await db.getReferralAttributionById(body.attributionId);
      if (!attr) {
        return NextResponse.json({ error: 'سجل الإحالة غير موجود' }, { status: 404 });
      }
      const referredUser = await db.getUserById(attr.referred_user_id);
      const nextStatus =
        body.decision === 'reject'
          ? 'rejected'
          : referredUser?.kyc_status === 'verified'
            ? 'qualified'
            : 'pending_kyc';

      const updated = await db.updateReferralAttribution(attr.id, {
        status: nextStatus,
        is_suspicious: body.decision === 'clear_to_qualified' ? false : attr.is_suspicious,
      });

      await db.appendReferralAuditLog({
        actor_id: admin.actorId,
        actor_role: admin.actorRole,
        action:
          body.decision === 'reject'
            ? 'REFERRAL_ATTRIBUTION_REJECTED'
            : 'REFERRAL_ATTRIBUTION_CLEARED',
        target_type: 'referral_attribution',
        target_id: attr.id,
        reason,
        details_json: { previous_status: attr.status, next_status: nextStatus },
        ip_address: ip,
      });

      return NextResponse.json({ ok: true, attribution: updated });
    }

    if (body.action === 'adjust_balance') {
      if (!body.referrerUserId || typeof body.amountUsdCents !== 'number') {
        return NextResponse.json(
          { error: 'معرف المحيل وقيمة التعديل بالـ سنت مطلوبة' },
          { status: 400 }
        );
      }
      const entry = await adminAdjustReferrerBalance({
        referrerUserId: body.referrerUserId,
        amountUsdCents: body.amountUsdCents,
        reason: body.reason || '',
        actorId: admin.actorId || SUPER_ADMIN_ACTOR_ID,
        actorRole: admin.actorRole,
        ipAddress: ip,
      });
      return NextResponse.json({ ok: true, entry });
    }

    return NextResponse.json({ error: 'إجراء إداري غير صالح' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر تنفيذ الإجراء' },
      { status: 400 }
    );
  }
}
