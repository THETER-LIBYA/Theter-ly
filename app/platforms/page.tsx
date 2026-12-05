import { cookies } from 'next/headers';
import type { Metadata } from 'next';
import { PlatformsDirectoryClient } from '@/components/PlatformsDirectoryClient';
import { getSessionUser, requireOnboardedUser } from '@/lib/auth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'اختر المنصة — شحن حسابات التداول | ZarnixPay',
  description: 'اختر منصة العملات الرقمية أو الفوركس لشحن حساب تداولك مباشرة بـ USDT.',
};

export default async function PlatformsPage({
  searchParams,
}: {
  searchParams: Promise<{ guest?: string }>;
}) {
  const [params, cookieStore, siteContent, platforms] = await Promise.all([
    searchParams,
    cookies(),
    db.getSiteContent(),
    db.listTradingPlatforms(true),
  ]);

  const sessionUser = await getSessionUser();
  const isGuestMode =
    !sessionUser && (params.guest === '1' || cookieStore.get('tl_guest')?.value === '1');

  if (!sessionUser && !isGuestMode) {
    await requireOnboardedUser('/platforms');
  }

  const user = sessionUser && sessionUser.terms_accepted_at && sessionUser.onboarding_completed
    ? sessionUser
    : null;

  const notifs = user ? await db.listUserNotifications(user.id, 50) : [];
  const unreadNotifications = notifs.filter((n) => !n.is_read).length;

  return (
    <PlatformsDirectoryClient
      platforms={platforms}
      siteContent={siteContent}
      user={user}
      unreadNotifications={unreadNotifications}
      isGuest={Boolean(!user && isGuestMode)}
    />
  );
}
