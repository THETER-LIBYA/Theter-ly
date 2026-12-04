import { NextRequest, NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { dispatchNotification } from '@/lib/push';
import { getClientIp, verifyOrigin } from '@/lib/security';
import { toAdminSupportThread } from '@/lib/support-chat';
import type { SupportMessage } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const check = await requireAdminPermission(req, 'support');
  if (!check.ok) return check.response;

  const messages = await db.listSupportMessages(200);
  const threads = messages.map((m) => toAdminSupportThread(m));
  return NextResponse.json(
    { ok: true, messages, threads },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }
  const check = await requireAdminPermission(req, 'support');
  if (!check.ok) return check.response;
  const { admin } = check;

  const body = (await req.json()) as {
    id?: string;
    reply?: string;
    status?: SupportMessage['status'];
  };

  if (!body.id) {
    return NextResponse.json({ error: 'معرف المحادثة مطلوب' }, { status: 400 });
  }
  const replyText = typeof body.reply === 'string' ? body.reply.trim() : '';
  if (!replyText) {
    return NextResponse.json({ error: 'يرجى كتابة نص الرد' }, { status: 400 });
  }
  if (replyText.length > 2000) {
    return NextResponse.json({ error: 'الرد طويل جداً' }, { status: 400 });
  }

  const nextStatus =
    body.status && ['open', 'in_progress', 'resolved'].includes(body.status)
      ? body.status
      : undefined;

  const result = await db.appendAdminSupportChatReply({
    id: body.id,
    adminName: admin.actorName || 'الدعم الفني',
    reply: replyText,
    status: nextStatus,
  });

  if (!result) {
    return NextResponse.json({ error: 'المحادثة غير موجودة' }, { status: 404 });
  }

  if (result.userId) {
    await dispatchNotification({
      userId: result.userId,
      type: 'admin_alerts',
      fallbackTitle: 'رد جديد من الدعم الفني',
      fallbackBody: replyText.slice(0, 160),
      actionUrl: '/?support=1',
      forceDeliver: true,
    }).catch(() => undefined);
  }

  await db.appendAuditLog({
    actor_id: admin.actorId,
    actor_role: admin.actorRole,
    action: 'SUPPORT_CHAT_REPLY',
    target_type: 'support_message',
    target_id: result.row.id,
    details_json: {
      reply_length: replyText.length,
      status: result.row.status,
    },
    ip_address: getClientIp(req),
  });

  return NextResponse.json({
    ok: true,
    message: result.row,
    thread: result.thread,
  });
}

export async function PATCH(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }
  const check = await requireAdminPermission(req, 'support');
  if (!check.ok) return check.response;
  const { admin } = check;

  const body = (await req.json()) as {
    id?: string;
    status?: SupportMessage['status'];
    admin_reply_note?: string | null;
    markRead?: boolean;
  };

  if (!body.id) {
    return NextResponse.json({ error: 'معرف الرسالة مطلوب' }, { status: 400 });
  }

  const nextStatus =
    body.status && ['open', 'in_progress', 'resolved'].includes(body.status)
      ? body.status
      : undefined;

  const result = await db.updateAdminSupportThreadState({
    id: body.id,
    status: nextStatus,
    markRead: Boolean(body.markRead),
    plainNote: typeof body.admin_reply_note === 'string' ? body.admin_reply_note : undefined,
  });

  if (!result) {
    return NextResponse.json({ error: 'الرسالة غير موجودة' }, { status: 404 });
  }

  if (nextStatus || typeof body.admin_reply_note === 'string') {
    await db.appendAuditLog({
      actor_id: admin.actorId,
      actor_role: admin.actorRole,
      action: 'SUPPORT_MESSAGE_UPDATED',
      target_type: 'support_message',
      target_id: result.row.id,
      details_json: {
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(typeof body.admin_reply_note === 'string' ? { note_updated: true } : {}),
      },
      ip_address: getClientIp(req),
    });
  }

  return NextResponse.json({
    ok: true,
    message: result.row,
    thread: result.thread,
  });
}
