import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getOrRefreshRates } from '@/lib/prices';
import {
  formatLydFromFils,
  formatUsdFromCents,
  formatUsdtFromMicro,
} from '@/lib/referral-math';
import {
  computeReferrerBalances,
  ensureUserReferralCode,
  transferApprovedReferralBalanceToWallet,
} from '@/lib/referrals';
import { checkRateLimit, getClientIp, verifyOrigin } from '@/lib/security';

function resolvePublicOrigin(req: NextRequest): string {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (host) {
    const proto =
      req.headers.get('x-forwarded-proto') ||
      (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  return process.env.NEXT_PUBLIC_SITE_URL || 'https://zarnixpay.ly';
}

function maskPhone(phone: string): string {
  const clean = phone.replace(/\D/g, '');
  if (clean.length < 6) return '***';
  return `+${clean.slice(0, 5)}***${clean.slice(-3)}`;
}

export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 });
  }

  const [settings, referralCode, attributions, rewards, ledger, rateRes, allUsers] =
    await Promise.all([
      db.getReferralSettings(),
      ensureUserReferralCode(user.id),
      db.listReferralAttributions({ referrerUserId: user.id }),
      db.listReferralRewards({ referrerUserId: user.id }),
      db.listReferralLedger({ referrerUserId: user.id, limit: 200 }),
      getOrRefreshRates(false).catch(async () => ({
        rates: await db.getExchangeRates(),
        syncedFromPricesLy: false,
      })),
      db.listUsers(),
    ]);

  const currentUsdLydRate = Number(rateRes.rates.base_usd_lyd || 11.4);
  const balances = await computeReferrerBalances(user.id, currentUsdLydRate);

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const invitedUsers = attributions.map((attr) => {
    const refUser = userMap.get(attr.referred_user_id);
    const displayFirst = refUser?.first_name?.trim() || refUser?.full_name?.split(' ')[0] || 'عميل';
    return {
      id: attr.id,
      displayName: displayFirst,
      maskedPhone: refUser ? maskPhone(refUser.phone) : '***',
      kycStatus: refUser?.kyc_status || 'unverified',
      status: attr.status,
      cumulativeUsdtMicro: attr.cumulative_eligible_micro_usdt,
      cumulativeUsdtFormatted: formatUsdtFromMicro(attr.cumulative_eligible_micro_usdt, 2),
      cumulativeRewardedCents: attr.cumulative_rewarded_cents,
      cumulativeRewardedUsd: formatUsdFromCents(attr.cumulative_rewarded_cents),
      isSuspicious: attr.is_suspicious,
      qualifiedAt: attr.qualified_at,
      createdAt: attr.created_at,
    };
  });

  const totalInvited = attributions.length;
  const qualifiedKycCount = invitedUsers.filter((u) => u.kycStatus === 'verified').length;
  const pendingKycCount = invitedUsers.filter((u) => u.kycStatus !== 'verified').length;
  const totalEligibleUsdtMicro = attributions.reduce(
    (sum, a) => sum + Number(a.cumulative_eligible_micro_usdt || 0),
    0
  );

  const origin = resolvePublicOrigin(req);
  const referralUrl = `${origin}/r/${referralCode.code}`;

  return NextResponse.json({
    settings: {
      is_enabled: settings.is_enabled,
      require_kyc_verified: settings.require_kyc_verified,
      reward_cents: settings.reward_cents,
      qualifying_usdt: settings.qualifying_usdt,
      min_withdrawal_cents: settings.min_withdrawal_cents,
      max_reward_per_user_cents: settings.max_reward_per_user_cents,
    },
    referralCode: referralCode.code,
    referralUrl,
    currentUsdLydRate,
    stats: {
      totalInvited,
      qualifiedKycCount,
      pendingKycCount,
      totalEligibleUsdtMicro,
      totalEligibleUsdtFormatted: formatUsdtFromMicro(totalEligibleUsdtMicro, 2),
    },
    balances: {
      ...balances,
      pendingUsd: formatUsdFromCents(balances.pendingCents),
      approvedUsd: formatUsdFromCents(balances.approvedCents),
      paidUsd: formatUsdFromCents(balances.paidCents),
      totalEarnedUsd: formatUsdFromCents(balances.totalEarnedCents),
      approvedLyd: formatLydFromFils(balances.approvedLydFils),
      pendingLyd: formatLydFromFils(balances.pendingLydFils),
      paidLyd: formatLydFromFils(balances.paidLydFils),
    },
    invitedUsers,
    rewards: rewards.map((r) => ({
      id: r.id,
      orderNumber: r.order_number,
      orderUsdtFormatted: formatUsdtFromMicro(r.order_usdt_micro, 2),
      cumulativeUsdtAfterFormatted: formatUsdtFromMicro(r.cumulative_usdt_micro_after, 2),
      rewardCents: r.reward_cents,
      rewardUsd: formatUsdFromCents(r.reward_cents),
      status: r.status,
      exchangeRateApplied: r.exchange_rate_applied,
      lydFormatted: r.lyd_amount_fils !== null ? formatLydFromFils(r.lyd_amount_fils) : null,
      createdAt: r.created_at,
      approvedAt: r.approved_at,
      paidAt: r.paid_at,
    })),
    ledger: ledger.map((l) => ({
      id: l.id,
      entryType: l.entry_type,
      amountUsdCents: l.amount_usd_cents,
      amountUsdFormatted: formatUsdFromCents(l.amount_usd_cents),
      exchangeRateApplied: l.exchange_rate_applied,
      amountLydFils: l.amount_lyd_fils,
      amountLydFormatted: l.amount_lyd_fils !== null ? formatLydFromFils(l.amount_lyd_fils) : null,
      balanceAfterApprovedCents: l.balance_after_approved_cents,
      description: l.description,
      createdAt: l.created_at,
    })),
  });
}

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(`ref-transfer:${user.id}:${ip}`, 10, 5 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'محاولات متكررة، يرجى الانتظار قليلاً قبل إعادة المحاولة' },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: 'transfer_to_wallet';
      amountCents?: number;
    };

    if (body.action !== 'transfer_to_wallet') {
      return NextResponse.json({ error: 'إجراء غير مدعوم' }, { status: 400 });
    }

    const result = await transferApprovedReferralBalanceToWallet({
      userId: user.id,
      amountCents: body.amountCents,
      ipAddress: ip,
    });

    return NextResponse.json({
      ok: true,
      result,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر تحويل رصيد المكافآت للمحفظة' },
      { status: 400 }
    );
  }
}
