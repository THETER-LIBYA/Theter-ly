import { AppShell } from '@/components/AppShell';
import { HomeDashboard } from '@/components/HomeDashboard';
import { JsonLd } from '@/components/JsonLd';
import { LoginClient } from '@/components/LoginClient';
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserDailyLimitSummary } from '@/lib/limits';
import { getOrRefreshRates } from '@/lib/prices';
import { getOfficialSiteUrl, toOfficialAbsoluteUrl } from '@/lib/seo';
import type { Order } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const baseUrl = getOfficialSiteUrl();
  const [siteContent, user] = await Promise.all([
    db.getSiteContent(),
    getSessionUser(),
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
      description: 'منصة ZarnixPay لشراء وبيع USDT بالدينار الليبي مباشرة عبر LYPay وOnePay وشبكة TRON.',
    },
  ];

  const gateSiteContent = { ...siteContent, public_pages_json: {} };

  // 1. Unauthenticated -> Show Login / Register Screen first
  if (!user) {
    return (
      <>
        <JsonLd data={schemaData} />
        <AppShell siteContent={gateSiteContent} hideBottomNav>
          <LoginClient nextPath="/" appName={siteContent.app_name_ar} isHomeGate />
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
  const [{ rates }, userOrders, notifs, walletBalance] = await Promise.all([
    getOrRefreshRates(false),
    db.listOrders({ userId: user.id, limit: 200 }) as Promise<Order[]>,
    db.listUserNotifications(user.id, 50),
    db.getUserWalletBalance(user.id),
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
      />
    </>
  );
}
