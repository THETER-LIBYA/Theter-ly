import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, Clock, ShoppingCart } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { requireOnboardedUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { formatTripoliDateParts } from '@/lib/format';
import { parsePlatformOrderMeta } from '@/lib/platforms';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'سجل العمليات — ZarnixPay',
  robots: { index: false, follow: false },
};

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  completed: { label: 'مكتملة', cls: 'bg-[#064E3B] text-[#10F5A6] border-[#10F5A6]/35' },
  approved: { label: 'معتمدة', cls: 'bg-sky-950 text-sky-300 border-sky-400/35' },
  under_review: { label: 'تحت المراجعة', cls: 'bg-amber-950 text-amber-300 border-amber-400/35' },
  pending_review: { label: 'قيد المراجعة', cls: 'bg-amber-950/70 text-amber-300 border-amber-400/30' },
  needs_edit: { label: 'يتطلب تعديل', cls: 'bg-orange-950 text-orange-300 border-orange-400/35' },
  rejected: { label: 'مرفوضة', cls: 'bg-rose-950 text-rose-300 border-rose-400/35' },
  cancelled: { label: 'ملغاة', cls: 'bg-slate-800 text-slate-300 border-slate-600' },
};

export default async function OrdersPage() {
  const user = await requireOnboardedUser('/orders');
  const [siteContent, orders, notifs] = await Promise.all([
    db.getSiteContent(),
    db.listOrders({ userId: user.id, limit: 100 }),
    db.listUserNotifications(user.id, 50),
  ]);
  const unread = notifs.filter((n) => !n.is_read).length;

  return (
    <AppShell siteContent={siteContent} user={user} unreadNotifications={unread}>
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h1 className="text-xl font-extrabold text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#F5B731] shrink-0" />
            <span>سجل العمليات ({orders.length})</span>
          </h1>
          <div className="flex items-center gap-2">
            <Link
              href="/platforms"
              className="min-h-[40px] h-auto px-3.5 py-2 rounded-xl tl-gold-btn font-bold text-xs inline-flex items-center justify-center overflow-hidden"
            >
              شحن جديد
            </Link>
            <Link
              href="/sell"
              className="min-h-[40px] h-auto px-3.5 py-2 rounded-xl bg-sky-500 text-white font-bold text-xs inline-flex items-center justify-center overflow-hidden"
            >
              سحب أرباح / بيع
            </Link>
          </div>
        </div>

        {orders.length === 0 ? (
          <div className="tl-glass-card rounded-3xl p-8 text-center space-y-3">
            <p className="text-sm font-bold text-white">لا توجد عمليات مسجلة في حسابك بعد</p>
            <p className="text-xs text-slate-400">اختر منصة التداول وابدأ أول عملية شحن أو سحب أرباح الآن.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {orders.map((order) => {
              const st = STATUS_LABELS[order.status] || STATUS_LABELS.pending_review;
              const { dateStr: date, timeStr: time } = formatTripoliDateParts(order.created_at);
              const meta = parsePlatformOrderMeta(order);
              return (
                <Link
                  key={order.id}
                  href={`/orders/${order.id}`}
                  className="tl-glass-card rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#F5B731]/45 overflow-hidden transition"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-full bg-[#F5B731]/12 border border-[#F5B731]/35 flex items-center justify-center text-[#F5B731] shrink-0">
                      {order.type === 'buy' ? <ShoppingCart className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4 text-[#10F5A6]" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
                        <span className="truncate">
                          {order.type === 'buy'
                            ? meta.platformName
                              ? `شحن ${meta.platformName}`
                              : 'شحن حساب تداول'
                            : 'سحب أرباح (بيع USDT)'}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">#{order.order_number}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums mt-0.5 truncate">
                        {date} · {time} · {Number(order.lyd_amount).toFixed(3)} د.ل · {meta.deliveryMode === 'uid' ? 'UID' : order.network}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10">
                    <div className="text-right sm:text-left">
                      <div className="text-sm font-extrabold text-[#F5B731] tabular-nums">
                        {Number(order.usdt_amount).toFixed(2)} USDT
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        بسعر {Number(order.rate_applied).toFixed(3)}
                      </div>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
