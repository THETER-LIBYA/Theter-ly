import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Headphones, PauseCircle, Wrench } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { BuyOrderForm } from '@/components/BuyOrderForm';
import { requireOnboardedUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserDailyLimitSummary } from '@/lib/limits';
import { getOrRefreshRates } from '@/lib/prices';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'شحن حساب التداول — ZarnixPay',
  robots: { index: false, follow: false },
};

export default async function BuyPage({
  searchParams,
}: {
  searchParams: Promise<{ platform?: string }>;
}) {
  const user = await requireOnboardedUser('/buy');
  const [
    params,
    { rates },
    paymentAccounts,
    siteContent,
    notifs,
    userOrders,
    walletBalance,
    walletSettings,
    networkSettings,
    platforms,
  ] = await Promise.all([
    searchParams,
    getOrRefreshRates(false),
    db.listPaymentAccounts(true),
    db.getSiteContent(),
    db.listUserNotifications(user.id, 50),
    db.listOrders({ userId: user.id, limit: 200 }),
    db.getUserWalletBalance(user.id),
    db.getWalletControlSettings(),
    db.getNetworkControlSettings(),
    db.listTradingPlatforms(true),
  ]);

  const unreadNotifications = notifs.filter((n) => !n.is_read).length;
  const dailyLimit = getUserDailyLimitSummary(user, rates, userOrders);

  return (
    <AppShell
      siteContent={siteContent}
      user={user}
      unreadNotifications={unreadNotifications}
    >
      {siteContent.maintenance_mode ? (
        <div className="tl-glass-card rounded-3xl p-6 text-center max-w-md mx-auto my-6 space-y-4 border border-amber-400/40">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
            <Wrench className="w-7 h-7" />
          </div>
          <h1 className="text-lg font-extrabold text-amber-300">المنصة في وضع الصيانة</h1>
          <p className="text-xs text-slate-200 leading-relaxed">{siteContent.maintenance_message}</p>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة للرئيسية</span>
          </Link>
        </div>
      ) : !rates.buy_enabled ? (
        <div className="tl-glass-card rounded-3xl p-6 text-center max-w-md mx-auto my-6 space-y-4 border border-rose-500/40">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-400/35 flex items-center justify-center text-rose-300">
            <PauseCircle className="w-7 h-7" />
          </div>
          <h1 className="text-lg font-extrabold text-white">عمليات شحن حسابات التداول متوقفة مؤقتاً</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            تم إيقاف استقبال طلبات الشحن الجديدة مؤقتاً من قبل الإدارة. يمكنك متابعة طلباتك الحالية أو التواصل مع فريق الدعم الفني.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl tl-gold-btn text-xs font-extrabold transition"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة للرئيسية</span>
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition"
            >
              <Headphones className="w-4 h-4" />
              <span>الدعم الفني</span>
            </Link>
          </div>
        </div>
      ) : (
        <BuyOrderForm
          rates={rates}
          paymentAccounts={paymentAccounts}
          user={user}
          dailyLimit={dailyLimit}
          walletBalance={walletBalance}
          walletSettings={walletSettings}
          networkSettings={networkSettings}
          platforms={platforms}
          initialPlatformSlug={params.platform || ''}
        />
      )}
    </AppShell>
  );
}
