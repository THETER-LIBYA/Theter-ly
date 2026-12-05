import type { Metadata } from 'next';
import { AccountClient } from '@/components/AccountClient';
import { AppShell } from '@/components/AppShell';
import { requireOnboardedUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserDailyLimitSummary } from '@/lib/limits';
import { formatUsdFromCents } from '@/lib/referral-math';
import { computeReferrerBalances, ensureUserReferralCode } from '@/lib/referrals';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'الملف الشخصي والإعدادات — ZarnixPay',
  robots: { index: false, follow: false },
};

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; section?: string; reverify?: string }>;
}) {
  const user = await requireOnboardedUser('/account');
  const [siteContent, notifs, orders, rates, params, refSettings, refCodeObj, refAttributions] =
    await Promise.all([
      db.getSiteContent(),
      db.listUserNotifications(user.id, 50),
      db.listOrders({ userId: user.id, limit: 200 }),
      db.getExchangeRates(),
      searchParams,
      db.getReferralSettings().catch(() => null),
      ensureUserReferralCode(user.id).catch(() => null),
      db.listReferralAttributions({ referrerUserId: user.id }).catch(() => []),
    ]);
  const unread = notifs.filter((n) => !n.is_read).length;
  const completedCount = orders.filter((o) => o.status === 'completed').length;
  const dailyLimit = getUserDailyLimitSummary(user, rates, orders);
  const balances = await computeReferrerBalances(user.id, Number(rates.base_usd_lyd || 11.4)).catch(
    () => null
  );

  const openSettingsInitially =
    params.tab === 'settings' || params.reverify === '1' || Boolean(params.section);
  const initialSection =
    params.reverify === '1'
      ? 'kyc'
      : params.section === 'profile' ||
          params.section === 'security' ||
          params.section === 'preferences' ||
          params.section === 'kyc'
        ? params.section
        : 'kyc';

  const referralSummary =
    refCodeObj && refSettings
      ? {
          code: refCodeObj.code,
          isEnabled: refSettings.is_enabled,
          requireKycVerified: refSettings.require_kyc_verified,
          approvedUsdFormatted: balances ? formatUsdFromCents(balances.approvedCents) : '0.00',
          pendingUsdFormatted: balances ? formatUsdFromCents(balances.pendingCents) : '0.00',
          invitedCount: refAttributions.length,
          rewardCentsPerUnit: refSettings.reward_cents,
          qualifyingUsdt: refSettings.qualifying_usdt,
        }
      : undefined;

  return (
    <AppShell siteContent={siteContent} user={user} unreadNotifications={unread}>
      <AccountClient
        user={user}
        stats={{ ordersCount: orders.length, completedCount }}
        dailyLimit={dailyLimit}
        referralSummary={referralSummary}
        initialOpenSettings={openSettingsInitially}
        initialSettingsSection={initialSection}
      />
    </AppShell>
  );
}
