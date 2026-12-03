import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getOrRefreshRates } from '@/lib/prices';
import { dispatchNotification, notifyAllAdmins } from '@/lib/push';
import { sanitizeUrl, verifyOrigin } from '@/lib/security';
import { roundLyd } from '@/lib/wallet';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 });
  }

  const [balance, settings, topups, transactions, paymentAccounts, { rates }] = await Promise.all([
    db.getUserWalletBalance(user.id),
    db.getWalletControlSettings(),
    db.listWalletTopups({ userId: user.id, limit: 60 }),
    db.listUserWalletTransactions(user.id, 80),
    db.listPaymentAccounts(true),
    getOrRefreshRates(false),
  ]);

  return NextResponse.json(
    {
      wallet: balance,
      settings,
      topups,
      transactions,
      paymentAccounts,
      buyRate: Number(rates.buy_rate),
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 });
  }
  if (!user.terms_accepted_at || !user.onboarding_completed) {
    return NextResponse.json(
      { error: 'يرجى الموافقة على الشروط والأحكام واستكمال بياناتك الأساسية أولاً' },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      amountLyd?: number | string;
      paymentMethod?: 'lypay' | 'onepay' | 'bank_transfer';
      bankAccountId?: string;
      senderName?: string;
      senderBank?: string;
      transferReference?: string;
      receiptUrl?: string;
      idempotencyKey?: string;
    };

    const [siteContent, settings, accounts] = await Promise.all([
      db.getSiteContent(),
      db.getWalletControlSettings(),
      db.listPaymentAccounts(true),
    ]);

    if (siteContent.maintenance_mode) {
      return NextResponse.json(
        { error: siteContent.maintenance_message || 'المنصة تحت الصيانة حالياً' },
        { status: 503 }
      );
    }

    if (!settings.wallet_topup_enabled) {
      return NextResponse.json(
        { error: 'خدمة شحن المحفظة متوقفة مؤقتاً من قبل الإدارة' },
        { status: 403 }
      );
    }

    const amountLyd = roundLyd(Number(body.amountLyd));
    if (!Number.isFinite(amountLyd) || amountLyd <= 0) {
      return NextResponse.json({ error: 'يرجى إدخال مبلغ شحن صالح بالدينار الليبي' }, { status: 400 });
    }
    if (amountLyd < settings.min_topup_lyd || amountLyd > settings.max_topup_lyd) {
      return NextResponse.json(
        {
          error: `الحد المسموح لشحن المحفظة بين ${settings.min_topup_lyd} و ${settings.max_topup_lyd} د.ل`,
        },
        { status: 400 }
      );
    }

    const paymentMethod = body.paymentMethod;
    if (!paymentMethod || !['lypay', 'onepay', 'bank_transfer'].includes(paymentMethod)) {
      return NextResponse.json(
        { error: 'يرجى اختيار وسيلة دفع صالحة (LYPay أو OnePay)' },
        { status: 400 }
      );
    }

    const bankAccount =
      accounts.find((a) => a.id === body.bankAccountId && a.method === paymentMethod) ||
      accounts.find((a) => a.method === paymentMethod);
    if (!bankAccount) {
      return NextResponse.json({ error: 'وسيلة الدفع المختارة غير متاحة حالياً' }, { status: 400 });
    }

    const senderName = (body.senderName || '').trim();
    const senderBank = (body.senderBank || '').trim();
    const transferReference = (body.transferReference || '').trim();
    const receiptUrl = sanitizeUrl(body.receiptUrl);

    if (senderName.length < 3 || senderBank.length < 2 || transferReference.length < 3) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم المحوّل والمصرف ورقم التحويل بشكل صحيح' },
        { status: 400 }
      );
    }
    if (!receiptUrl || !receiptUrl.startsWith('/api/files/receipts/')) {
      return NextResponse.json({ error: 'يرجى رفع صورة إيصال التحويل المصرفي عبر المنصة' }, { status: 400 });
    }

    const idempotencyKey =
      (body.idempotencyKey || '').trim() || `topup-${user.id}-${crypto.randomUUID()}`;

    const { topup, deduplicated } = await db.createWalletTopupRequest({
      idempotencyKey,
      userId: user.id,
      amountLyd,
      paymentMethod,
      bankAccountId: bankAccount.id,
      senderName,
      senderBank,
      transferReference,
      receiptUrl,
    });

    if (deduplicated) {
      return NextResponse.json({ ok: true, topup, deduplicated: true });
    }

    await dispatchNotification({
      userId: user.id,
      type: 'order_updates',
      fallbackTitle: `تم استلام طلب شحن المحفظة #${topup.request_number}`,
      fallbackBody: `طلب شحن رصيد بقيمة ${topup.amount_lyd.toFixed(3)} د.ل عبر ${paymentMethod.toUpperCase()} قيد المراجعة وسيتم إضافته لمحفظتك فور الاعتماد.`,
      actionUrl: '/wallet',
    });

    await notifyAllAdmins({
      fallbackTitle: `طلب شحن محفظة جديد #${topup.request_number}`,
      fallbackBody: `طلب شحن بقيمة ${topup.amount_lyd.toFixed(3)} د.ل عبر ${paymentMethod.toUpperCase()} — العميل: ${user.full_name} (+${user.phone}).`,
      actionUrl: `/admin?tab=wallet_topups&topupId=${topup.id}`,
    }).catch(() => undefined);

    return NextResponse.json({ ok: true, topup }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'تعذر إنشاء طلب شحن المحفظة';
    const status = /مستخدم بالفعل/.test(message) ? 409 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
