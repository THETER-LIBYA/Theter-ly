'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Headphones,
  Loader2,
  Lock,
  MessageCircle,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { formatTripoliDateParts } from '@/lib/format';
import type { PublicSupportChatThread, User } from '@/lib/types';

interface SupportChatWidgetProps {
  user: User;
  appName?: string;
  bottomOffsetClass?: string;
}

export function SupportChatWidget({
  user,
  appName = 'ZarnixPay',
  bottomOffsetClass = 'bottom-20',
}: SupportChatWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [thread, setThread] = useState<PublicSupportChatThread | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const openedByQueryRef = useRef(false);

  const fetchPrivateThread = useCallback(async (markRead: boolean) => {
    try {
      const res = await fetch(`/api/support-chat${markRead ? '?markRead=1' : ''}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        thread?: PublicSupportChatThread | null;
      };
      if (data.ok) {
        setThread(data.thread ?? null);
      }
    } catch {
      // Ignore transient polling errors
    }
  }, []);

  // Open automatically if navigated via /?support=1 notification link
  useEffect(() => {
    if (openedByQueryRef.current || typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('support') === '1') {
      openedByQueryRef.current = true;
      const t = window.setTimeout(() => {
        setIsOpen(true);
      }, 150);
      return () => window.clearTimeout(t);
    }
  }, []);

  // Sync thread when opened / closed / focused
  useEffect(() => {
    let active = true;
    const load = async (markRead: boolean) => {
      if (!active) return;
      await fetchPrivateThread(markRead);
    };

    const initTimer = window.setTimeout(() => {
      void load(isOpen);
    }, 100);

    const intervalMs = isOpen ? 5000 : 25000;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load(isOpen);
      }
    }, intervalMs);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void load(isOpen);
      }
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isOpen, user.id, fetchPrivateThread]);

  // Auto-scroll to latest message inside chat
  const turnsCount = thread?.turns?.length ?? 0;
  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 60);
    return () => window.clearTimeout(t);
  }, [isOpen, turnsCount]);

  const handleToggleOpen = async () => {
    const next = !isOpen;
    setIsOpen(next);
    setError('');
    if (next) {
      setLoadingInitial(true);
      try {
        await fetchPrivateThread(true);
      } finally {
        setLoadingInitial(false);
      }
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError('');

    const cleanMessage = draft.trim();
    if (!cleanMessage) {
      setError('يرجى كتابة رسالتك أولاً');
      return;
    }

    setSending(true);
    try {
      const res = await fetch('/api/support-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: cleanMessage }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        thread?: PublicSupportChatThread;
      };
      if (!res.ok || !data.thread) {
        setError(data.error || 'تعذر إرسال الرسالة، يرجى المحاولة مرة أخرى');
        return;
      }
      setThread(data.thread);
      setDraft('');
    } catch {
      setError('حدث خطأ في الاتصال، يرجى المحاولة مجدداً');
    } finally {
      setSending(false);
    }
  };

  const unreadCount = thread?.unread_by_user ?? 0;
  const displayName = user.full_name || 'عميلنا العزيز';

  return (
    <div className={`fixed ${bottomOffsetClass} left-4 z-40 flex flex-col items-start gap-3`}>
      <AnimatePresence>
        {isOpen && (
          <motion.section
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            aria-label="محادثة الدعم الفني الخاصة"
            className="w-[calc(100vw-2rem)] max-w-[370px] h-[470px] max-h-[72dvh] rounded-3xl bg-[#07132B]/95 backdrop-blur-xl border border-[#10F5A6]/35 shadow-[0_20px_60px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3 bg-gradient-to-l from-[#0B1E40] to-[#081630] border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#10F5A6]/25 to-sky-500/20 border border-[#10F5A6]/45 flex items-center justify-center text-[#10F5A6] shrink-0 shadow-[0_0_16px_rgba(16,245,166,0.2)]">
                  <Headphones className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-xs sm:text-sm font-extrabold text-white truncate">
                      دعم {appName} المباشر
                    </h2>
                    <span className="w-2 h-2 rounded-full bg-[#10F5A6] shrink-0" />
                  </div>
                  <p className="text-[10px] text-emerald-200/85 flex items-center gap-1 mt-0.5">
                    <Lock className="w-2.5 h-2.5 text-[#10F5A6] shrink-0" />
                    <span>محادثة خاصة بك وحدك</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="إغلاق نافذة الدعم"
                className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Messages Thread */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 bg-[#050D1E]/75">
              {/* Automatic Personalized Intro Bubble */}
              <div className="flex items-start gap-2">
                <div className="w-7 h-7 rounded-xl bg-emerald-500/15 border border-[#10F5A6]/35 flex items-center justify-center text-[#10F5A6] shrink-0 mt-0.5">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#0D1E3D] border border-white/10 px-3.5 py-2.5 text-xs text-slate-100 leading-relaxed">
                  مرحباً <span className="font-extrabold text-[#10F5A6]">{displayName}</span> 👋، كيف يمكننا مساعدتك اليوم؟ اكتب استفسارك هنا وسيرد عليك فريق الدعم مباشرة في محادثتك الخاصة.
                </div>
              </div>

              {loadingInitial && !thread && (
                <div className="flex items-center justify-center py-6 text-xs text-slate-400 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#10F5A6]" />
                  <span>جاري تحميل محادثتك الخاصة...</span>
                </div>
              )}

              {thread?.turns.map((turn) => {
                const isUser = turn.sender === 'user';
                return (
                  <div
                    key={turn.id}
                    className={`flex flex-col ${isUser ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${
                        isUser
                          ? 'rounded-tr-sm bg-gradient-to-br from-[#0CD494] to-[#059669] text-slate-950 font-semibold'
                          : 'rounded-tl-sm bg-[#0E2042] border border-sky-400/20 text-slate-100'
                      }`}
                    >
                      {!isUser && (
                        <div className="flex items-center gap-1 text-[10px] font-bold text-[#10F5A6] mb-1">
                          <ShieldCheck className="w-3 h-3 shrink-0" />
                          <span>{turn.sender_name}</span>
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words">{turn.text}</p>
                      <div
                        className={`mt-1 text-[10px] tabular-nums ${
                          isUser ? 'text-emerald-950/75' : 'text-slate-400'
                        }`}
                      >
                        {formatTripoliDateParts(turn.created_at).timeStr}
                      </div>
                    </div>
                  </div>
                );
              })}

              {thread?.status === 'resolved' && (
                <div className="text-center text-[11px] text-slate-400 bg-white/5 border border-white/10 rounded-xl py-1.5 px-3">
                  تم إغلاق التذكرة مؤقتاً — يمكنك إرسال رسالة جديدة لإعادة فتح المحادثة.
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Composer (direct message only - identity resolved automatically) */}
            <form
              onSubmit={handleSend}
              className="p-3 bg-[#08152E] border-t border-white/10 space-y-2 shrink-0"
            >
              {error && (
                <p className="text-[11px] text-rose-300 font-semibold px-1">{error}</p>
              )}

              <div className="flex items-end gap-2">
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend(e);
                    }
                  }}
                  placeholder="اكتب رسالتك أو استفسارك هنا..."
                  className="flex-1 resize-none max-h-24 rounded-2xl bg-[#050E20] border border-white/15 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#10F5A6]"
                />
                <button
                  type="submit"
                  disabled={sending}
                  aria-label="إرسال الرسالة"
                  className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0CD494] to-[#059669] text-slate-950 flex items-center justify-center shadow-lg hover:brightness-105 disabled:opacity-60 transition shrink-0"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </div>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Floating Glass Watermark Button */}
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={isOpen ? 'إغلاق الدعم المباشر' : 'فتح محادثة الدعم المباشر'}
        className="group relative inline-flex items-center gap-2 rounded-full bg-[#081734]/80 hover:bg-[#0B2046]/95 backdrop-blur-xl border border-[#10F5A6]/45 pl-3.5 pr-2.5 py-2 shadow-[0_8px_28px_rgba(16,245,166,0.2)] transition-all active:scale-95"
      >
        <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#10F5A6]/25 to-sky-500/25 border border-[#10F5A6]/50 text-[#10F5A6]">
          {isOpen ? (
            <X className="w-4 h-4" />
          ) : (
            <MessageCircle className="w-4 h-4" />
          )}
          {!isOpen && (
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#10F5A6] ring-2 ring-[#081734]" />
          )}
        </span>

        <span className="text-xs font-extrabold text-slate-100/95 tracking-tight whitespace-nowrap">
          {isOpen ? 'إغلاق' : 'الدعم المباشر'}
        </span>

        {!isOpen && unreadCount > 0 && (
          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-extrabold flex items-center justify-center shadow-md tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    </div>
  );
}
