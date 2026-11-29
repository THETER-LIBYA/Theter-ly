import type { DailyLimitSummary, ExchangeRates, Order, User } from './types';

export function getTripoliDateKey(isoOrDate: string | Date = new Date()): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Tripoli',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function getUserDailyLimitSummary(
  user: Pick<User, 'kyc_status'>,
  rates: Pick<ExchangeRates, 'unverified_daily_limit_usdt' | 'verified_daily_limit_usdt'>,
  userOrders: Pick<Order, 'usdt_amount' | 'status' | 'created_at'>[]
): DailyLimitSummary {
  const isVerified = user.kyc_status === 'verified';
  const isPendingKyc = user.kyc_status === 'pending';
  const needsReverification = user.kyc_status === 'needs_reverification';

  const unverifiedRaw = Number(rates.unverified_daily_limit_usdt);
  const verifiedRaw = Number(rates.verified_daily_limit_usdt);

  const unverifiedLimitUsdt =
    Number.isFinite(unverifiedRaw) && unverifiedRaw > 0 ? Math.round(unverifiedRaw * 100) / 100 : 100;
  const verifiedLimitUsdt =
    Number.isFinite(verifiedRaw) && verifiedRaw > 0
      ? Math.max(unverifiedLimitUsdt, Math.round(verifiedRaw * 100) / 100)
      : Math.max(unverifiedLimitUsdt, 1000);

  const dailyLimitUsdt = isVerified ? verifiedLimitUsdt : unverifiedLimitUsdt;
  const todayKey = getTripoliDateKey(new Date());

  const usedTodayRaw = userOrders.reduce((sum, order) => {
    if (order.status === 'rejected' || order.status === 'cancelled') return sum;
    if (getTripoliDateKey(order.created_at) !== todayKey) return sum;
    return sum + (Number(order.usdt_amount) || 0);
  }, 0);

  const usedTodayUsdt = Math.round(usedTodayRaw * 100) / 100;
  const remainingUsdt = Math.max(0, Math.round((dailyLimitUsdt - usedTodayUsdt) * 100) / 100);
  const progressPercent =
    dailyLimitUsdt > 0 ? Math.min(100, Math.round((usedTodayUsdt / dailyLimitUsdt) * 100)) : 100;

  return {
    isVerified,
    isPendingKyc,
    needsReverification,
    dailyLimitUsdt,
    unverifiedLimitUsdt,
    verifiedLimitUsdt,
    usedTodayUsdt,
    remainingUsdt,
    progressPercent,
  };
}
