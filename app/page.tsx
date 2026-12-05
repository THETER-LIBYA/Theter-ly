import { cookies } from 'next/headers';
import { AppShell } from '@/components/AppShell';
import { HomeDashboard } from '@/components/HomeDashboard';
import { JsonLd } from '@/components/JsonLd';
import { LoginClient } from '@/components/LoginClient';
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserDailyLimitSummary } from '@/lib/limits';
import { getOrRefreshRates } from '@/lib/prices';
import { REFERRAL_COOKIE_NAME } from '@/lib/referral-math';
import { getOfficialSiteUrl, toOfficialAbsoluteUrl } from '@/lib/seo';
import type { Order } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ guest?: string }>;
}) {
  const baseUrl = getOfficialSiteUrl();
  const [siteContent, user, params, cookieStore] = await Promise.all([
    db.getSiteContent(),
    getSessionUser(),
    searchParams,
    cookies(),
  ]);

  const brandDisplayName =
    siteContent.app_name_ar &&
    siteContent.app_name_en &&
    siteContent.app_name_ar !== siteContent.app_name_en
      ? `${siteContent.app_name_ar} | ${siteContent.app_name_en}`
      : siteContent.app_name_ar || siteContent.app_name_en || 'ZarnixPay';

  const schemaData = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: brandDisplayName,
      url: baseUrl,
      logo: toOfficialAbsoluteUrl(siteContent.logo_url, '/images/brand-icon.png'),
      contactPoint: {
        '@type': 'ContactPoint',
        telephone: siteContent.support_phone,
        contactType: 'customer service',
        availableLanguage: ['Arabic'],
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: siteContent.app_name_ar || 'ZarnixPay',
      url: baseUrl,
      inLanguage: 'ar',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: brandDisplayName,
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Android, iOS, Web',
      description: 'منصة ZarnixPay لشحن حسابات التداول في الأسواق العالمية ومنصات العملات الرقمية والفوركس بالدينار الليبي عبر LYPay وOnePay.',
    },
  ];

  const gateSiteContent = { ...siteContent, public_pages_json: {} };
  const isGuestMode =
    !user && (params.guest === '1' || cookieStore.get('tl_guest')?.value === '1');

  // 1. Unauthenticated -> Guest Preview Dashboard OR Login / Register Screen
  if (!user) {
    if (isGuestMode) {
      const [{ rates }, platforms] = await Promise.all([
        getOrRefreshRates(false),
        db.listTradingPlatforms(true),
      ]);
      return (
        <>
          <JsonLd data={schemaData} />
          <HomeDashboard
            initialRates={rates}
            siteContent={siteContent}
            user={null}
            recentOrders={[]}
            unreadNotifications={0}
            platforms={platforms}
            isGuest
          />
        </>
      );
    }

    return (
      <>
        <JsonLd data={schemaData} />
        <AppShell siteContent={gateSiteContent} hideBottomNav>
          <LoginClient
            nextPath="/"
            appName={siteContent.app_name_ar}
            isHomeGate
            hasReferralInvite={Boolean(cookieStore.get(REFERRAL_COOKIE_NAME)?.value)}
          />
        </AppShell>
      </>
    );
  }

  // 2. Authenticated but Legal Terms or Basic Profile not yet completed -> Onboarding Gate
  if (!user.terms_accepted_at || !user.onboarding_completed) {
    const rates = await db.getExchangeRates();
    return (
      <>
        <JsonLd data={schemaData} />
        <AppShell siteContent={gateSiteContent} user={user} hideBottomNav>
          <OnboardingFlow
            user={user}
            appName={siteContent.app_name_ar}
            unverifiedLimitUsdt={rates.unverified_daily_limit_usdt}
            verifiedLimitUsdt={rates.verified_daily_limit_usdt}
          />
        </AppShell>
      </>
    );
  }

  // 3. Authenticated & Onboarded -> Live Rates + User Dashboard
  const [{ rates }, userOrders, notifs, walletBalance, platforms] = await Promise.all([
    getOrRefreshRates(false),
    db.listOrders({ userId: user.id, limit: 200 }) as Promise<Order[]>,
    db.listUserNotifications(user.id, 50),
    db.getUserWalletBalance(user.id),
    db.listTradingPlatforms(true),
  ]);
  const unreadNotifications = notifs.filter((n) => !n.is_read).length;
  const dailyLimit = getUserDailyLimitSummary(user, rates, userOrders);

  return (
    <>
      <JsonLd data={schemaData} />
      <HomeDashboard
        initialRates={rates}
        siteContent={siteContent}
        user={user}
        recentOrders={userOrders.slice(0, 5)}
        unreadNotifications={unreadNotifications}
        dailyLimit={dailyLimit}
        walletBalanceLyd={walletBalance.balance_lyd}
        platforms={platforms}
      />
    </>
  );
}
