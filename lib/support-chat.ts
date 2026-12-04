import crypto from 'crypto';
import type {
  AdminSupportChatThread,
  PublicSupportChatThread,
  SupportChatMeta,
  SupportChatTurn,
  SupportMessage,
} from './types';

export function safeOwnerMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function parseSupportChatMeta(rawNote: string | null | undefined): SupportChatMeta | null {
  if (!rawNote) return null;
  const trimmed = rawNote.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<SupportChatMeta>;
    if (parsed && parsed.__chat_v1 === true && typeof parsed.owner_key === 'string' && Array.isArray(parsed.turns)) {
      return {
        __chat_v1: true,
        owner_key: parsed.owner_key,
        user_id: typeof parsed.user_id === 'string' ? parsed.user_id : null,
        is_registered: Boolean(parsed.is_registered),
        unread_by_admin: Number.isFinite(Number(parsed.unread_by_admin))
          ? Math.max(0, Number(parsed.unread_by_admin))
          : 0,
        unread_by_user: Number.isFinite(Number(parsed.unread_by_user))
          ? Math.max(0, Number(parsed.unread_by_user))
          : 0,
        turns: parsed.turns.filter(
          (t): t is SupportChatTurn =>
            Boolean(t) &&
            typeof t.id === 'string' &&
            (t.sender === 'user' || t.sender === 'admin' || t.sender === 'welcome') &&
            typeof t.sender_name === 'string' &&
            typeof t.text === 'string' &&
            typeof t.created_at === 'string'
        ),
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function serializeSupportChatMeta(meta: SupportChatMeta): string {
  return JSON.stringify(meta);
}

export function buildWelcomeGreetingText(name: string, reopened = false, appName = 'ZarnixPay'): string {
  const cleanName = name.trim() || 'عميلنا العزيز';
  if (reopened) {
    return `أهلاً بك مجدداً ${cleanName}! تم إعادة فتح محادثتك الخاصة، وسيقوم فريق دعم ${appName} بالرد عليك قريباً.`;
  }
  return `أهلاً بك ${cleanName}! تم استلام رسالتك بنجاح في محادثتك الخاصة، وسيقوم فريق دعم ${appName} بالرد عليك هنا في أقرب وقت.`;
}

export function toPublicSupportThread(
  row: SupportMessage,
  meta: SupportChatMeta
): PublicSupportChatThread {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    status: row.status,
    unread_by_user: meta.unread_by_user,
    turns: meta.turns,
    updated_at: row.updated_at,
  };
}

export function toAdminSupportThread(row: SupportMessage): AdminSupportChatThread {
  const meta = parseSupportChatMeta(row.admin_reply_note);
  if (meta) {
    const lastTurn = meta.turns[meta.turns.length - 1];
    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      subject: row.subject,
      status: row.status,
      is_registered: meta.is_registered,
      user_id: meta.user_id,
      unread_by_admin: meta.unread_by_admin,
      unread_by_user: meta.unread_by_user,
      last_message: lastTurn?.text || row.message,
      turns: meta.turns,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  // Legacy plain-text contact ticket compatibility
  const legacyTurns: SupportChatTurn[] = [
    {
      id: `${row.id}:init`,
      sender: 'user',
      sender_name: row.name,
      text: row.message,
      created_at: row.created_at,
    },
  ];
  if (row.admin_reply_note && row.admin_reply_note.trim()) {
    legacyTurns.push({
      id: `${row.id}:legacy-note`,
      sender: 'admin',
      sender_name: 'الدعم الفني',
      text: row.admin_reply_note.trim(),
      created_at: row.updated_at,
    });
  }

  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    subject: row.subject,
    status: row.status,
    is_registered: false,
    user_id: null,
    unread_by_admin: row.status === 'open' ? 1 : 0,
    unread_by_user: 0,
    last_message: legacyTurns[legacyTurns.length - 1]?.text || row.message,
    turns: legacyTurns,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
