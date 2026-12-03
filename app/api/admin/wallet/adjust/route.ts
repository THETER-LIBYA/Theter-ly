import { NextRequest, NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { dispatchNotification } from '@/lib/push';
import { getClientIp, verifyOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const check = await requireAdminPermission(req, 'users');
  if (!check.ok) return check.response;
  const { admin } = check;

  try {
    const body = (await req.json()) as {
      userId?: string;
      direction?: 'credit' | 'debit';
      action?: 'credit' | 'debit';
      amountLyd?: number | string;
      note?: string;
      reason?: string;
    };

    const userId = (body.userId || '').trim();
    const direction = body.direction || body.action;
    const amountLyd = Number(body.amountLyd);
    const note = (body.note || body.reason || '').trim();

    if (!userId) {
      return NextResponse.json({ error: 'معرف العميل مطلوب' }, { status: 400 });
    }
    if (direction !== 'credit' && direction !== 'debit') {
      return NextResponse.json({ error: 'نوع العملية غير صالح' }, { status: 400 });
    }
    if (!Number.isFinite(amountLyd) || amountLyd <= 0) {
      return NextResponse.json({ error: 'المبلغ بالدينار يجب أن يكون أكبر من صفر' }, { status: 400 });
    }
    if (note.length < 3) {
      return NextResponse.json({ error: 'يرجى كتابة سبب أو وصف للعملية الإدارية' }, { status: 400 });
    }

    const user = await db.getUserById(userId);
    if (!user) {
      return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 });
    }

    const actorId = admin.actorId || 'super_admin';
    const { balance, transaction } = await db.adjustUserWalletBalance({
      userId,
      direction,
      amountLyd,
      note,
      actorId,
    });

    await db.appendAuditLog({
      actor_id: actorId,
      actor_role: admin.actorRole,
      action: direction === 'credit' ? 'WALLET_ADMIN_CREDIT' : 'WALLET_ADMIN_DEBIT',
      target_type: 'user_wallet',
      target_id: userId,
      details_json: {
        amount_lyd: transaction.amount_lyd,
        balance_after_lyd: balance.balance_lyd,
        note,
      },
      ip_address: getClientIp(req),
    });

    await dispatchNotification({
      userId,
      type: 'order_updates',
      fallbackTitle:
        direction === 'credit'
          ? `تم إضافة ${transaction.amount_lyd.toFixed(3)} د.ل لمحفظتك`
          : `تم خصم ${transaction.amount_lyd.toFixed(3)} د.ل من محفظتك`,
      fallbackBody: `${note} · رصيدك الحالي: ${balance.balance_lyd.toFixed(3)} د.ل`,
      actionUrl: '/wallet',
    });

    return NextResponse.json({ ok: true, balance, transaction });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر تعديل رصيد المحفظة' },
      { status: 400 }
    );
  }
}
