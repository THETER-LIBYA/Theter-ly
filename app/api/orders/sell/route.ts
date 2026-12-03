import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserDailyLimitSummary } from '@/lib/limits';
import { dispatchNotification, notifyAllAdmins } from '@/lib/push';
import { isValidTxHash, verifyOrigin } from '@/lib/security';
import type { CryptoNetwork } from '@/lib/types';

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
      network?: string;
      platformWalletId?: string;
      txHash?: string;
      recipientFullName?: string;
      recipientBank?: string;
      recipientAccountNumber?: string;
      recipientIban?: string;
      idempotencyKey?: string;
    };

    const [rates, siteContent, userOrders, networkSettings, wallets] = await Promise.all([
      db.getExchangeRates(),
      db.getSiteContent(),
      db.listOrders({ userId: user.id, limit: 200 }),
      db.getNetworkControlSettings(),
      db.listPlatformWallets(true),
    ]);
    if (siteContent.maintenance_mode) {
      return NextResponse.json(
        { error: siteContent.maintenance_message || 'المنصة تحت الصيانة حالياً' },
        { status: 503 }
      );
    }
    if (!rates.sell_enabled) {
      return NextResponse.json(
        { error: 'خدمة بيع USDT متوقفة مؤقتاً من قبل الإدارة' },
        { status: 403 }
      );
    }

    const usdtAmount = Number(body.usdtAmount);
    if (!Number.isFinite(usdtAmount) || usdtAmount <= 0) {
      return NextResponse.json({ error: 'كمية USDT غير صالحة' }, { status: 400 });
    }
    if (usdtAmount < rates.min_order_usdt || usdtAmount > rates.max_order_usdt) {
      return NextResponse.json(
        {
          error: `الحد المسموح للبيع بين ${rates.min_order_usdt} و ${rates.max_order_usdt} USDT`,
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
        { error: 'جميع شبكات الاستقبال متوقفة مؤقتاً من قبل الإدارة' },
        { status: 403 }
      );
    }

    const rawRequestedNet = body.network ? body.network.trim().toUpperCase() : '';
    if (rawRequestedNet && rawRequestedNet !== 'BEP20' && rawRequestedNet !== 'TRC20') {
      return NextResponse.json(
        { error: 'يرجى اختيار شبكة صالحة (BEP20 أو TRC20)' },
        { status: 400 }
      );
    }

    const matchedById = body.platformWalletId
      ? wallets.find((w) => w.id === body.platformWalletId)
      : undefined;

    let network: CryptoNetwork;
    if (rawRequestedNet === 'BEP20' || rawRequestedNet === 'TRC20') {
      network = rawRequestedNet;
    } else if (matchedById) {
      network = matchedById.network === 'BEP20' ? 'BEP20' : 'TRC20';
    } else {
      network = networkSettings.default_network;
      if (network === 'BEP20' && !networkSettings.bep20_enabled) network = 'TRC20';
      if (network === 'TRC20' && !networkSettings.trc20_enabled) network = 'BEP20';
    }

    if (network === 'BEP20' && !networkSettings.bep20_enabled) {
      return NextResponse.json(
        { error: 'استقبال USDT عبر شبكة BNB Smart Chain (BEP20) متوقف مؤقتاً من قبل الإدارة' },
        { status: 403 }
      );
    }
    if (network === 'TRC20' && !networkSettings.trc20_enabled) {
      return NextResponse.json(
        { error: 'استقبال USDT عبر شبكة TRON (TRC20) متوقف مؤقتاً من قبل الإدارة' },
        { status: 403 }
      );
    }

    const activeWallet =
      (matchedById && matchedById.network === network ? matchedById : undefined) ||
      wallets.find((w) => w.network === network);
    if (!activeWallet) {
      return NextResponse.json(
        {
          error:
            network === 'BEP20'
              ? 'لا توجد محفظة استقبال نشطة على شبكة BNB Smart Chain (BEP20) حالياً'
              : 'لا توجد محفظة استقبال نشطة على شبكة TRON (TRC20) حالياً',
        },
        { status: 400 }
      );
    }

    const rawTxHash = (body.txHash || '').trim();
    const txHash = network === 'BEP20' ? rawTxHash.toLowerCase() : rawTxHash;
    if (!isValidTxHash(txHash, network)) {
      return NextResponse.json(
        {
          error:
            network === 'BEP20'
              ? 'معرف المعاملة (TX Hash) على شبكة BEP20 غير صالح — يجب أن يبدأ بـ 0x ويتكون من 64 خانة ست عشرية'
              : 'معرف المعاملة (Transaction Hash) على شبكة TRON غير صالح — يجب أن يتكون من 64 خانة ست عشرية',
        },
        { status: 400 }
      );
    }

    const duplicateHash =
      (await db.getOrderByTxHash(txHash)) ||
      (rawTxHash !== txHash ? await db.getOrderByTxHash(rawTxHash) : null);
    if (duplicateHash) {
      return NextResponse.json(
        { error: 'معرف المعاملة (Transaction Hash) مستخدم مسبقاً في طلب آخر' },
        { status: 409 }
      );
    }

    const recipientFullName = (body.recipientFullName || '').trim();
    const recipientBank = (body.recipientBank || '').trim();
    const recipientAccountNumber = (body.recipientAccountNumber || '').trim();
    const recipientIban = (body.recipientIban || '').trim() || null;

    if (recipientFullName.length < 4 || recipientBank.length < 2 || recipientAccountNumber.length < 4) {
      return NextResponse.json(
        { error: 'يرجى إدخال الاسم الثلاثي والمصرف ورقم الحساب بشكل كامل' },
        { status: 400 }
      );
    }

    const idempotencyKey = (body.idempotencyKey || '').trim() || `sell-${user.id}-${txHash}`;
    const existing = await db.getOrderByIdempotencyKey(idempotencyKey);
    if (existing) {
      return NextResponse.json({ ok: true, order: existing, deduplicated: true });
    }

    // Server-authoritative LYD calculation
    const rateApplied = Number(rates.sell_rate);
    const lydAmount = Math.round(usdtAmount * rateApplied * 1000) / 1000;
    const networkLabel = network === 'BEP20' ? 'BNB Smart Chain (BEP20)' : 'TRON (TRC20)';

    const order = await db.createOrder({
      idempotency_key: idempotencyKey,
      user_id: user.id,
      type: 'sell',
      usdt_amount: usdtAmount,
      rate_applied: rateApplied,
      lyd_amount: lydAmount,
      payment_method: network === 'TRC20' ? 'tron_trc20' : null,
      bank_account_id: null,
      platform_wallet_id: network === 'TRC20' ? activeWallet.id : null,
      sender_name: null,
      sender_bank: network === 'BEP20' ? 'BNB Smart Chain (BEP20)' : null,
      transfer_reference: null,
      receipt_url: null,
      customer_wallet_address: activeWallet.address,
      network,
      tx_hash: txHash,
      recipient_full_name: recipientFullName,
      recipient_bank: recipientBank,
      recipient_account_number: recipientAccountNumber,
      recipient_iban: recipientIban,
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
      fallbackTitle: `تم استلام طلب البيع #${order.order_number}`,
      fallbackBody: `طلب بيع ${order.usdt_amount} USDT (${networkLabel}) بقيمة ${order.lyd_amount} د.ل قيد المراجعة الإدارية.`,
      vars: {
        order_number: order.order_number,
        order_type: 'بيع USDT',
        usdt_amount: order.usdt_amount,
        lyd_amount: order.lyd_amount,
      },
      orderId: order.id,
      actionUrl: `/orders/${order.id}`,
    });

    await notifyAllAdmins({
      templateKey: 'admin_new_order',
      fallbackTitle: `طلب بيع جديد #${order.order_number}`,
      fallbackBody: `وصل طلب بيع ${order.usdt_amount} USDT (${order.lyd_amount} د.ل) عبر شبكة ${networkLabel} — العميل: ${user.full_name}.`,
      vars: {
        order_number: order.order_number,
        order_type: 'بيع USDT',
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
      { error: err instanceof Error ? err.message : 'تعذر إنشاء طلب البيع' },
      { status: 500 }
    );
  }
}
