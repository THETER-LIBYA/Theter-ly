import type { Metadata } from 'next';
import { AppShell } from '@/components/AppShell';
import { WalletClient } from '@/components/WalletClient';
import { requireOnboardedUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getOrRefreshRates } from '@/lib/prices';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'المحفظة والشحن — ZarnixPay',
  robots: { index: false, follow: false },
};

export default async function WalletPage({
  searchParams,
}: {
  searchParams: Promise<{ amount?: string }>;
}) {
  const user = await requireOnboardedUser('/wallet');
  const sp = await searchParams;
  const parsedSuggested = sp?.amount ? Number(sp.amount) : undefined;
  const suggestedAmountLyd =
    parsedSuggested && Number.isFinite(parsedSuggested) && parsedSuggested > 0
      ? parsedSuggested
      : undefined;

  const [
    siteContent,
    notifs,
    walletBalance,
    walletSettings,
    topups,
    transactions,
    paymentAccounts,
    { rates },
  ] = await Promise.all([
    db.getSiteContent(),
    db.listUserNotifications(user.id, 50),
    db.getUserWalletBalance(user.id),
    db.getWalletControlSettings(),
    db.listWalletTopups({ userId: user.id, limit: 60 }),
    db.listUserWalletTransactions(user.id, 80),
    db.listPaymentAccounts(true),
    getOrRefreshRates(false),
  ]);

  const unreadNotifications = notifs.filter((n) => !n.is_read).length;

  return (
    <AppShell
      siteContent={siteContent}
      user={user}
      unreadNotifications={unreadNotifications}
    >
      <WalletClient
        user={user}
        initialBalance={walletBalance}
        initialSettings={walletSettings}
        initialTopups={topups}
        initialTransactions={transactions}
        paymentAccounts={paymentAccounts}
        buyRate={Number(rates.buy_rate)}
        suggestedAmountLyd={suggestedAmountLyd}
      />
    </AppShell>
  );
}
