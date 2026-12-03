import { NextRequest, NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { dispatchNotification } from '@/lib/push';
import { getClientIp, verifyOrigin } from '@/lib/security';
import type { WalletTopupStatus } from '@/lib/types';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const check = await requireAdminPermission(req, 'orders');
  if (!check.ok) return check.response;
  const { admin } = check;

  const { id } = await context.params;
  try {
    const body = (await req.json()) as {
      status?: WalletTopupStatus;
      adminNotes?: string;
    };

    const allowed: WalletTopupStatus[] = [
      'pending_review',
      'under_review',
      'needs_edit',
      'completed',
      'rejected',
    ];
    if (!body.status || !allowed.includes(body.status)) {
      return NextResponse.json({ error: 'حالة غير صالحة' }, { status: 400 });
    }

    const actorId = admin.actorId || 'super_admin';
    const result = await db.reviewWalletTopupRequest(id, {
      status: body.status,
      adminNotes: body.adminNotes,
      reviewedBy: actorId,
    });

    await db.appendAuditLog({
      actor_id: actorId,
      actor_role: admin.actorRole,
      action: 'WALLET_TOPUP_REVIEWED',
      target_type: 'wallet_topup',
      target_id: result.topup.id,
      details_json: {
        request_number: result.topup.request_number,
        user_id: result.topup.user_id,
        amount_lyd: result.topup.amount_lyd,
        status: result.topup.status,
        newlyCredited: result.newlyCredited,
        balanceAfterLyd: result.balanceAfterLyd,
        adminNotes: result.topup.admin_notes,
      },
      ip_address: getClientIp(req),
    });

    const noteSuffix = result.topup.admin_notes ? ` (${result.topup.admin_notes})` : '';
    let title = `تحديث طلب شحن المحفظة #${result.topup.request_number}`;
    let notifBody = `تم تحديث حالة طلب الشحن إلى ${result.topup.status}${noteSuffix}.`;

    if (result.topup.status === 'completed') {
      title = `تم شحن محفظتك بمبلغ ${result.topup.amount_lyd.toFixed(3)} د.ل`;
      notifBody = `تم اعتماد طلب الشحن #${result.topup.request_number} وإضافة ${result.topup.amount_lyd.toFixed(3)} د.ل إلى رصيد محفظتك. رصيدك الحالي: ${result.balanceAfterLyd.toFixed(3)} د.ل — يمكنك الآن شراء USDT مباشرة.`;
    } else if (result.topup.status === 'under_review') {
      notifBody = `طلب شحن المحفظة #${result.topup.request_number} قيد المراجعة والتدقيق الآن من قبل الإدارة.`;
    } else if (result.topup.status === 'needs_edit') {
      title = `يرجى تعديل بيانات شحن المحفظة #${result.topup.request_number}`;
      notifBody = `مطلوب تحديث بيانات أو إيصال الشحن${noteSuffix || ' — افتح صفحة المحفظة لإعادة الرفع'}.`;
    } else if (result.topup.status === 'rejected') {
      title = `تم رفض طلب شحن المحفظة #${result.topup.request_number}`;
      notifBody = `تعذر اعتماد طلب الشحن #${result.topup.request_number}${noteSuffix}.`;
    }

    await dispatchNotification({
      userId: result.topup.user_id,
      type: 'order_updates',
      fallbackTitle: title,
      fallbackBody: notifBody,
      actionUrl: result.topup.status === 'completed' ? '/buy' : '/wallet',
    });

    return NextResponse.json({
      ok: true,
      topup: result.topup,
      newlyCredited: result.newlyCredited,
      balanceAfterLyd: result.balanceAfterLyd,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر تحديث طلب شحن المحفظة' },
      { status: 400 }
    );
  }
}
