import { NextRequest, NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { isTelegramConfigured, isVapidEnvConfigured } from '@/lib/push';
import { formatUsdFromCents } from '@/lib/referral-math';
import { isResalaConfigured } from '@/lib/resala';
import { isSupabaseConfigured } from '@/lib/supabase';

function toTripoliDayKey(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Tripoli',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function toDayMonthLabel(dayKey: string): string {
  const [, month, day] = dayKey.split('-');
  return day && month ? `${day}/${month}` : dayKey;
}

export async function GET(req: NextRequest) {
  const check = await requireAdminPermission(req, 'overview');
  if (!check.ok) return check.response;

  const [
    users,
    orders,
    ledger,
    rates,
    auditLogs,
    adminPushSubs,
    walletStore,
    networkSettings,
    activeWallets,
    referralSettings,
    referralAttributions,
    referralRewards,
    referralSchemaReady,
  ] = await Promise.all([
    db.listUsers(),
    db.listOrders({ limit: 1000 }),
    db.listLedgerEntries(500),
    db.getExchangeRates(),
    db.listAuditLogs(20),
    db.listAdminPushSubscriptions(),
    db.getWalletStore(),
    db.getNetworkControlSettings(),
    db.listPlatformWallets(true),
    db.getReferralSettings().catch(() => null),
    db.listReferralAttributions().catch(() => []),
    db.listReferralRewards().catch(() => []),
    db.checkReferralTablesReady().catch(() => false),
  ]);

  const pendingTopupsCount = walletStore.topups.filter((t) =>
    ['pending_review', 'under_review', 'needs_edit'].includes(t.status)
  ).length;
  const totalUserBalancesLyd = Object.values(walletStore.balances).reduce(
    (sum, b) => sum + Number(b.balance_lyd || 0),
    0
  );

  const buyOrders = orders.filter((o) => o.type === 'buy');
  const sellOrders = orders.filter((o) => o.type === 'sell');
  const pendingOrders = orders.filter((o) =>
    ['pending_review', 'under_review', 'needs_edit', 'approved'].includes(o.status)
  );
  const completedOrders = orders.filter((o) => o.status === 'completed');
  const rejectedOrders = orders.filter((o) => o.status === 'rejected');

  const totalVolumeUsdt = completedOrders.reduce((sum, o) => sum + Number(o.usdt_amount || 0), 0);
  const totalVolumeLyd = completedOrders.reduce((sum, o) => sum + Number(o.lyd_amount || 0), 0);

  const totalMarginProfitLyd = ledger
    .filter((l) => l.entry_type === 'platform_margin' && l.currency === 'LYD')
    .reduce((sum, l) => sum + Number(l.amount || 0), 0);

  // Build continuous 90-day window in Africa/Tripoli timezone
  const dailySeriesMap = new Map<
    string,
    { date: string; label: string; buyCount: number; sellCount: number; usdt: number; count: number; profitLyd: number }
  >();
  const now = new Date();
  for (let offset = 89; offset >= 0; offset -= 1) {
    const d = new Date(now.getTime() - offset * 24 * 60 * 60 * 1000);
    const key = toTripoliDayKey(d);
    if (key && !dailySeriesMap.has(key)) {
      dailySeriesMap.set(key, {
        date: key,
        label: toDayMonthLabel(key),
        buyCount: 0,
        sellCount: 0,
        usdt: 0,
        count: 0,
        profitLyd: 0,
      });
    }
  }

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const key = toTripoliDayKey(order.created_at);
    const bucket = dailySeriesMap.get(key);
    if (!bucket) continue;
    if (order.type === 'buy') bucket.buyCount += 1;
    else if (order.type === 'sell') bucket.sellCount += 1;
    bucket.count += 1;
    if (order.status === 'completed') {
      const estProfit =
        order.type === 'buy'
          ? Number(order.usdt_amount) * Math.max(0, Number(rates.buy_margin))
          : Number(order.usdt_amount) * Math.max(0, Math.abs(Number(rates.sell_margin)));
      bucket.usdt += Number(order.usdt_amount || 0);
      bucket.profitLyd += estProfit;
    }
  }

  const dailyActivity90d = Array.from(dailySeriesMap.values());

  // Legacy completed daily/monthly summaries
  const dailyMap = new Map<string, { date: string; usdt: number; count: number; profitLyd: number }>();
  const monthlyMap = new Map<string, { month: string; usdt: number; count: number; profitLyd: number }>();

  for (const order of completedOrders) {
    const day = order.created_at.slice(0, 10);
    const month = order.created_at.slice(0, 7);
    const estProfit =
      order.type === 'buy'
        ? Number(order.usdt_amount) * Math.max(0, Number(rates.buy_margin))
        : Number(order.usdt_amount) * Math.max(0, Math.abs(Number(rates.sell_margin)));

    const d = dailyMap.get(day) || { date: day, usdt: 0, count: 0, profitLyd: 0 };
    d.usdt += Number(order.usdt_amount);
    d.count += 1;
    d.profitLyd += estProfit;
    dailyMap.set(day, d);

    const m = monthlyMap.get(month) || { month, usdt: 0, count: 0, profitLyd: 0 };
    m.usdt += Number(order.usdt_amount);
    m.count += 1;
    m.profitLyd += estProfit;
    monthlyMap.set(month, m);
  }

  const pendingReferralCents = referralRewards
    .filter((r) => r.status === 'pending')
    .reduce((sum, r) => sum + r.reward_cents, 0);
  const approvedReferralCents = referralRewards
    .filter((r) => r.status === 'approved')
    .reduce((sum, r) => sum + r.reward_cents, 0);

  return NextResponse.json({
    kpis: {
      totalUsers: users.length,
      buyOrdersCount: buyOrders.length,
      sellOrdersCount: sellOrders.length,
      pendingOrdersCount: pendingOrders.length,
      completedOrdersCount: completedOrders.length,
      rejectedOrdersCount: rejectedOrders.length,
      totalVolumeUsdt,
      totalVolumeLyd,
      totalMarginProfitLyd,
      pendingTopupsCount,
      totalUserBalancesLyd,
    },
    walletSettings: walletStore.settings,
    networkSettings,
    activeWalletNetworks: {
      BEP20: activeWallets.some((w) => w.network === 'BEP20'),
      TRC20: activeWallets.some((w) => w.network === 'TRC20'),
    },
    referralsSummary: {
      isEnabled: referralSettings ? Boolean(referralSettings.is_enabled) : true,
      requireKycVerified: referralSettings ? Boolean(referralSettings.require_kyc_verified) : true,
      autoApproveRewards: referralSettings ? Boolean(referralSettings.auto_approve_rewards) : false,
      rewardCents: referralSettings?.reward_cents ?? 10,
      qualifyingUsdt: referralSettings?.qualifying_usdt ?? 25,
      totalInvited: referralAttributions.length,
      pendingRewardsCount: referralRewards.filter((r) => r.status === 'pending').length,
      pendingUsdFormatted: formatUsdFromCents(pendingReferralCents),
      approvedUsdFormatted: formatUsdFromCents(approvedReferralCents),
      suspiciousCount: referralAttributions.filter((a) => a.is_suspicious || a.status === 'flagged').length,
      schemaReady: referralSchemaReady,
    },
    rates: {
      buy_enabled: Boolean(rates.buy_enabled),
      sell_enabled: Boolean(rates.sell_enabled),
      buy_rate: Number(rates.buy_rate),
      sell_rate: Number(rates.sell_rate),
      source: rates.source,
    },
    dailyActivity90d,
    dailyStats: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)).slice(-14),
    monthlyStats: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)).slice(-12),
    recentOrders: orders.slice(0, 8),
    recentAuditLogs: auditLogs,
    integrations: {
      supabaseConnected: isSupabaseConfigured(),
      resalaConnected: isResalaConfigured(),
      vapidEnvConfigured: isVapidEnvConfigured(),
      adminPasscodeEnvConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
      telegramConfigured: isTelegramConfigured(),
      adminPushSubscriptionsCount: adminPushSubs.length,
    },
  });
}
