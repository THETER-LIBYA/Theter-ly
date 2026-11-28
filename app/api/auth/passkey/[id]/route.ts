import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { verifyOrigin } from '@/lib/security';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }

  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: 'معرف المفتاح غير صالح' }, { status: 400 });
  }

  const deleted = await db.deleteUserPasskey(user.id, id);
  if (!deleted) {
    return NextResponse.json({ error: 'مفتاح المرور غير موجود' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
