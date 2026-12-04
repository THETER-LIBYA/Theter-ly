import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { LoginClient } from '@/components/LoginClient';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { REFERRAL_COOKIE_NAME } from '@/lib/referral-math';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'تسجيل الدخول — ZarnixPay',
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; ref?: string }>;
}) {
  const [user, params, cookieStore] = await Promise.all([
    getSessionUser(),
    searchParams,
    cookies(),
  ]);
  const nextPath =
    params.next && params.next.startsWith('/') && !params.next.startsWith('//')
      ? params.next
      : '/';
  if (user) {
    redirect(nextPath);
  }

  const siteContent = await db.getSiteContent();
  const hasReferralInvite =
    params.ref === '1' || Boolean(cookieStore.get(REFERRAL_COOKIE_NAME)?.value);

  return (
    <AppShell siteContent={{ ...siteContent, public_pages_json: {} }} hideBottomNav>
      <LoginClient
        nextPath={nextPath}
        appName={siteContent.app_name_ar}
        isHomeGate
        hasReferralInvite={hasReferralInvite}
      />
    </AppShell>
  );
}
