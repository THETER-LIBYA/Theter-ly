import type { Metadata } from 'next';
import { AccountClient } from '@/components/AccountClient';
import { AppShell } from '@/components/AppShell';
import { requireOnboardedUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserDailyLimitSummary } from '@/lib/limits';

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
  const [siteContent, notifs, orders, rates, params] = await Promise.all([
    db.getSiteContent(),
    db.listUserNotifications(user.id, 50),
    db.listOrders({ userId: user.id, limit: 200 }),
    db.getExchangeRates(),
    searchParams,
  ]);
  const unread = notifs.filter((n) => !n.is_read).length;
  const completedCount = orders.filter((o) => o.status === 'completed').length;
  const dailyLimit = getUserDailyLimitSummary(user, rates, orders);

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

  return (
    <AppShell siteContent={siteContent} user={user} unreadNotifications={unread}>
      <AccountClient
        user={user}
        stats={{ ordersCount: orders.length, completedCount }}
        dailyLimit={dailyLimit}
        initialOpenSettings={openSettingsInitially}
        initialSettingsSection={initialSection}
      />
    </AppShell>
  );
}
