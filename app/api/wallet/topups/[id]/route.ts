import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { notifyAllAdmins } from '@/lib/push';
import { sanitizeUrl, verifyOrigin } from '@/lib/security';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول' }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const body = (await req.json()) as {
      senderName?: string;
      senderBank?: string;
      transferReference?: string;
      receiptUrl?: string;
    };

    let cleanReceipt: string | undefined;
    if (body.receiptUrl !== undefined) {
      const sanitized = sanitizeUrl(body.receiptUrl);
      if (!sanitized || !sanitized.startsWith('/api/files/receipts/')) {
        return NextResponse.json({ error: 'رابط صورة الإيصال غير صالح' }, { status: 400 });
      }
      cleanReceipt = sanitized;
    }
    const updated = await db.resubmitWalletTopupRequest(id, user.id, {
      senderName: body.senderName,
      senderBank: body.senderBank,
      transferReference: body.transferReference,
      receiptUrl: cleanReceipt,
    });

    await notifyAllAdmins({
      fallbackTitle: `تحديث بيانات شحن المحفظة #${updated.request_number}`,
      fallbackBody: `قام العميل ${user.full_name} بتحديث إيصال/بيانات طلب الشحن #${updated.request_number} وإعادته للمراجعة.`,
      actionUrl: `/admin?tab=wallet_topups&topupId=${updated.id}`,
    }).catch(() => undefined);

    return NextResponse.json({ ok: true, topup: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'تعذر تحديث طلب الشحن';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
