import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserDailyLimitSummary } from '@/lib/limits';
import { dispatchNotification, notifyAllAdmins } from '@/lib/push';
import { isValidWalletAddressForNetwork, sanitizeUrl, verifyOrigin } from '@/lib/security';
import type { CryptoNetwork } from '@/lib/types';
import { roundLyd } from '@/lib/wallet';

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
      usdtAmount?: number | string;
      paymentMethod?: 'wallet_lyd' | 'lypay' | 'onepay' | 'bank_transfer';
      bankAccountId?: string;
      senderName?: string;
      senderBank?: string;
      transferReference?: string;
      receiptUrl?: string;
      customerWalletAddress?: string;
      network?: string;
      idempotencyKey?: string;
    };

    const [rates, siteContent, userOrders, walletSettings, walletBalance, networkSettings] = await Promise.all([
      db.getExchangeRates(),
      db.getSiteContent(),
      db.listOrders({ userId: user.id, limit: 200 }),
      db.getWalletControlSettings(),
      db.getUserWalletBalance(user.id),
      db.getNetworkControlSettings(),
    ]);

    if (siteContent.maintenance_mode) {
      return NextResponse.json(
        { error: siteContent.maintenance_message || 'المنصة تحت الصيانة حالياً' },
        { status: 503 }
      );
    }
    if (!rates.buy_enabled) {
      return NextResponse.json(
        { error: 'خدمة شراء USDT متوقفة مؤقتاً من قبل الإدارة' },
        { status: 403 }
      );
    }

    const usdtAmount = Number(body.usdtAmount);
    if (!Number.isFinite(usdtAmount) || usdtAmount <= 0) {
      return NextResponse.json({ error: 'مبلغ USDT غير صالح' }, { status: 400 });
    }
    if (usdtAmount < rates.min_order_usdt || usdtAmount > rates.max_order_usdt) {
      return NextResponse.json(
        {
          error: `الحد المسموح للشراء بين ${rates.min_order_usdt} و ${rates.max_order_usdt} USDT`,
        },
        { status: 400 }
      );
    }

    const dailyLimit = getUserDailyLimitSummary(user, rates, userOrders);
    if (usdtAmount > dailyLimit.remainingUsdt) {
      return NextResponse.json(
        {
          error: dailyLimit.isVerified
            ? `تجاوزت الحد اليومي المتاح للحساب الموثق (${dailyLimit.dailyLimitUsdt} USDT). المتبقي لك اليوم: ${dailyLimit.remainingUsdt.toFixed(2)} USDT.`
            : `تجاوزت الحد اليومي للحساب غير الموثق (${dailyLimit.dailyLimitUsdt} USDT). المتبقي لك اليوم: ${dailyLimit.remainingUsdt.toFixed(2)} USDT. يمكنك توثيق حسابك من الإعدادات لرفع الحد إلى ${dailyLimit.verifiedLimitUsdt} USDT يومياً.`,
          code: 'DAILY_LIMIT_EXCEEDED',
          dailyLimit,
        },
        { status: 403 }
      );
    }

    if (!networkSettings.bep20_enabled && !networkSettings.trc20_enabled) {
      return NextResponse.json(
        { error: 'جميع شبكات التحويل متوقفة مؤقتاً من قبل الإدارة' },
        { status: 403 }
      );
    }

    const walletAddress = (body.customerWalletAddress || '').trim();
    const rawNetwork = body.network ? body.network.trim().toUpperCase() : '';
    let network: CryptoNetwork;
    if (rawNetwork) {
      if (rawNetwork !== 'BEP20' && rawNetwork !== 'TRC20') {
        return NextResponse.json(
          { error: 'يرجى اختيار شبكة مدعومة: BNB Smart Chain (BEP20) أو TRON (TRC20)' },
          { status: 400 }
        );
      }
      network = rawNetwork;
    } else {
      network = networkSettings.default_network;
      if (network === 'BEP20' && !networkSettings.bep20_enabled) network = 'TRC20';
      if (network === 'TRC20' && !networkSettings.trc20_enabled) network = 'BEP20';
    }

    if (network === 'BEP20' && !networkSettings.bep20_enabled) {
      return NextResponse.json(
        { error: 'شبكة BNB Smart Chain (BEP20) متوقفة مؤقتاً من قبل الإدارة' },
        { status: 403 }
      );
    }
    if (network === 'TRC20' && !networkSettings.trc20_enabled) {
      return NextResponse.json(
        { error: 'شبكة TRON (TRC20) متوقفة مؤقتاً من قبل الإدارة' },
        { status: 403 }
      );
    }

    if (!isValidWalletAddressForNetwork(walletAddress, network)) {
      return NextResponse.json(
        {
          error:
            network === 'BEP20'
              ? 'عنوان محفظة BNB Smart Chain (BEP20) غير صالح — يجب أن يبدأ بـ 0x ويتكون من 42 خانة'
              : 'عنوان محفظة TRON (TRC20) غير صالح — يجب أن يبدأ بحرف T ويتكون من 34 خانة',
        },
        { status: 400 }
      );
    }
    const networkLabel = network === 'BEP20' ? 'BNB Smart Chain (BEP20)' : 'TRON (TRC20)';

    // Server-authoritative LYD calculation
    const rateApplied = Number(rates.buy_rate);
    const lydAmount = roundLyd(usdtAmount * rateApplied);

    const requestedMethod = body.paymentMethod;
    const payFromWallet =
      walletSettings.wallet_buy_only ||
      !requestedMethod ||
      requestedMethod === 'wallet_lyd';

    if (payFromWallet) {
      const idempotencyKey =
        (body.idempotencyKey || '').trim() || `buy-wallet-${user.id}-${crypto.randomUUID()}`;
      const existing = await db.getOrderByIdempotencyKey(idempotencyKey);
      if (existing) {
        return NextResponse.json({ ok: true, order: existing, deduplicated: true });
      }

      const currentBalanceLyd = roundLyd(walletBalance.balance_lyd);
      if (currentBalanceLyd < lydAmount) {
        const shortfallLyd = roundLyd(lydAmount - currentBalanceLyd);
        return NextResponse.json(
          {
            error: `رصيد محفظتك الحالي (${currentBalanceLyd.toFixed(3)} د.ل) غير كافٍ لشراء ${usdtAmount} USDT (المطلوب ${lydAmount.toFixed(3)} د.ل). يرجى شحن المحفظة بمبلغ ${shortfallLyd.toFixed(3)} د.ل على الأقل أولاً.`,
            code: 'INSUFFICIENT_WALLET_BALANCE',
            requiredLyd: lydAmount,
            currentBalanceLyd,
            shortfallLyd,
          },
          { status: 400 }
        );
      }

      // Create order first, then perform atomic mutex wallet debit (rollback-cancel if raced)
      const order = await db.createOrder({
        idempotency_key: idempotencyKey,
        user_id: user.id,
        type: 'buy',
        usdt_amount: usdtAmount,
        rate_applied: rateApplied,
        lyd_amount: lydAmount,
        payment_method: null,
        bank_account_id: null,
        platform_wallet_id: null,
        sender_name: user.full_name,
        sender_bank: 'ZarnixPay Wallet',
        transfer_reference: `WALLET-${Date.now().toString().slice(-6)}`,
        receipt_url: null,
        customer_wallet_address: walletAddress,
        network,
        tx_hash: null,
        recipient_full_name: null,
        recipient_bank: null,
        recipient_account_number: null,
        recipient_iban: null,
        status: 'pending_review',
        admin_notes: null,
        outbound_transfer_ref: null,
        outbound_proof_url: null,
        reviewed_by: null,
      });

      const debit = await db.debitUserWalletForBuyOrder({
        userId: user.id,
        amountLyd: lydAmount,
        orderId: order.id,
        orderNumber: order.order_number,
      });

      if (!debit.ok) {
        await db.updateOrder(
          order.id,
          {
            status: 'cancelled',
            admin_notes: 'ملغي تلقائياً لعدم كفاية رصيد المحفظة أثناء التنفيذ المتزامن.',
          },
          {
            fromStatus: 'pending_review',
            toStatus: 'cancelled',
            changedBy: user.id,
            note: 'إلغاء تلقائي لعدم كفاية رصيد المحفظة',
          }
        );
        const shortfallLyd = roundLyd(Math.max(0, lydAmount - debit.currentBalanceLyd));
        return NextResponse.json(
          {
            error: `رصيد محفظتك الحالي (${debit.currentBalanceLyd.toFixed(3)} د.ل) غير كافٍ. يرجى شحن المحفظة أولاً.`,
            code: 'INSUFFICIENT_WALLET_BALANCE',
            requiredLyd: lydAmount,
            currentBalanceLyd: debit.currentBalanceLyd,
            shortfallLyd,
          },
          { status: 400 }
        );
      }

      await dispatchNotification({
        userId: user.id,
        templateKey: 'order_created',
        type: 'order_updates',
        fallbackTitle: `تم استلام طلب الشراء #${order.order_number}`,
        fallbackBody: `تم خصم ${order.lyd_amount} د.ل من رصيد محفظتك لشراء ${order.usdt_amount} USDT (رصيدك المتبقي: ${debit.balanceAfterLyd.toFixed(3)} د.ل). جارٍ إرسال USDT لمحفظتك.`,
        vars: {
          order_number: order.order_number,
          order_type: 'شراء USDT من المحفظة',
          usdt_amount: order.usdt_amount,
          lyd_amount: order.lyd_amount,
        },
        orderId: order.id,
        actionUrl: `/orders/${order.id}`,
      });

      await notifyAllAdmins({
        templateKey: 'admin_new_order',
        fallbackTitle: `طلب شراء جديد من المحفظة #${order.order_number}`,
        fallbackBody: `شراء ${order.usdt_amount} USDT (${order.lyd_amount} د.ل مدفوعة من رصيد المحفظة) عبر ${networkLabel} — العميل: ${user.full_name}.`,
        vars: {
          order_number: order.order_number,
          order_type: 'شراء USDT (رصيد المحفظة)',
          usdt_amount: order.usdt_amount,
          lyd_amount: order.lyd_amount,
          customer_name: user.full_name,
          customer_phone: user.phone,
        },
        orderId: order.id,
        actionUrl: `/admin?tab=orders&orderId=${order.id}`,
      }).catch(() => undefined);

      return NextResponse.json(
        {
          ok: true,
          order,
          walletBalanceAfterLyd: debit.balanceAfterLyd,
        },
        { status: 201 }
      );
    }

    // Legacy Direct-Pay Mode (only available when Admin disables wallet_buy_only)
    const paymentMethod = requestedMethod;
    if (!paymentMethod || !['lypay', 'onepay', 'bank_transfer'].includes(paymentMethod)) {
      return NextResponse.json({ error: 'يرجى اختيار وسيلة دفع صالحة (LYPay أو OnePay)' }, { status: 400 });
    }

    const accounts = await db.listPaymentAccounts(true);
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
      return NextResponse.json({ error: 'يرجى رفع صورة إيصال دفع صالحة عبر المنصة' }, { status: 400 });
    }

    const idempotencyKey =
      (body.idempotencyKey || '').trim() || `buy-${user.id}-${crypto.randomUUID()}`;
    const existing = await db.getOrderByIdempotencyKey(idempotencyKey);
    if (existing) {
      return NextResponse.json({ ok: true, order: existing, deduplicated: true });
    }

    const order = await db.createOrder({
      idempotency_key: idempotencyKey,
      user_id: user.id,
      type: 'buy',
      usdt_amount: usdtAmount,
      rate_applied: rateApplied,
      lyd_amount: lydAmount,
      payment_method: paymentMethod,
      bank_account_id: bankAccount.id,
      platform_wallet_id: null,
      sender_name: senderName,
      sender_bank: senderBank,
      transfer_reference: transferReference,
      receipt_url: receiptUrl,
      customer_wallet_address: walletAddress,
      network,
      tx_hash: null,
      recipient_full_name: null,
      recipient_bank: null,
      recipient_account_number: null,
      recipient_iban: null,
      status: 'pending_review',
      admin_notes: null,
      outbound_transfer_ref: null,
      outbound_proof_url: null,
      reviewed_by: null,
    });

    await dispatchNotification({
      userId: user.id,
      templateKey: 'order_created',
      type: 'order_updates',
      fallbackTitle: `تم استلام طلب الشراء #${order.order_number}`,
      fallbackBody: `طلب شراء ${order.usdt_amount} USDT بقيمة ${order.lyd_amount} د.ل قيد المراجعة الإدارية.`,
      vars: {
        order_number: order.order_number,
        order_type: 'شراء USDT',
        usdt_amount: order.usdt_amount,
        lyd_amount: order.lyd_amount,
      },
      orderId: order.id,
      actionUrl: `/orders/${order.id}`,
    });

    await notifyAllAdmins({
      templateKey: 'admin_new_order',
      fallbackTitle: `طلب شراء جديد #${order.order_number}`,
      fallbackBody: `طلب شراء ${order.usdt_amount} USDT (${order.lyd_amount} د.ل) عبر ${paymentMethod.toUpperCase()} — العميل: ${user.full_name}.`,
      vars: {
        order_number: order.order_number,
        order_type: 'شراء USDT',
        usdt_amount: order.usdt_amount,
        lyd_amount: order.lyd_amount,
        customer_name: user.full_name,
        customer_phone: user.phone,
      },
      orderId: order.id,
      actionUrl: `/admin?tab=orders&orderId=${order.id}`,
    }).catch(() => undefined);

    return NextResponse.json({ ok: true, order }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر إنشاء طلب الشراء' },
      { status: 500 }
    );
  }
}
