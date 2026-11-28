'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  ClipboardList,
  Crown,
  Globe,
  Headphones,
  Home,
  Image as ImageIcon,
  Loader2,
  LogOut,
  RefreshCw,
  Shield,
  ShieldCheck,
  Tag,
  User as UserIcon,
  Users,
  Wallet,
} from 'lucide-react';
import { formatTripoliDateTime } from '@/lib/format';
import { usePWA } from '@/hooks/usePWA';
import {
  type AdminAuditLog,
  type AdminPermission,
  type AppNotification,
  type ExchangeRates,
  type LedgerEntry,
  type NotificationTemplate,
  type PaymentAccount,
  type PlatformWallet,
  type SeoSetting,
  type SiteContent,
  STAFF_ROLE_LABELS,
  type SupportMessage,
} from '@/lib/types';
import { AdminAuthGate, type AuthenticatedAdminActor } from './AdminAuthGate';
import { AdminContentTab, AdminSeoTab } from './AdminContentSeoTab';
import { AdminOrdersTab, type EnrichedOrder } from './AdminOrdersTab';
import { AdminOverviewSection, type AdminOverviewData } from './AdminOverviewSection';
import { AdminPaymentsWalletsTab, AdminRatesTab } from './AdminRatesPaymentsTab';
import { AdminStaffTab, type RoleSummary, type StaffAccountSummary } from './AdminStaffTab';
import {
  AdminNotificationsTab,
  AdminSupportMessagesTab,
  AdminUsersTab,
  type EnrichedAdminUser,
  type NotificationRecipient,
} from './AdminUsersNotifsTab';

type AdminTab = AdminPermission;

export function AdminDashboard() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [actor, setActor] = useState<AuthenticatedAdminActor | null>(null);
  const [needsFirstRunClaim, setNeedsFirstRunClaim] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [initialOrderId, setInitialOrderId] = useState<string>('');
  const [loadingData, setLoadingData] = useState(false);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [orders, setOrders] = useState<EnrichedOrder[]>([]);
  const [rates, setRates] = useState<ExchangeRates | null>(null);
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);
  const [wallets, setWallets] = useState<PlatformWallet[]>([]);
  const [users, setUsers] = useState<EnrichedAdminUser[]>([]);
  const [recipients, setRecipients] = useState<NotificationRecipient[]>([]);
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [notifLogs, setNotifLogs] = useState<AppNotification[]>([]);
  const [content, setContent] = useState<SiteContent | null>(null);
  const [seoList, setSeoList] = useState<SeoSetting[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [staffList, setStaffList] = useState<StaffAccountSummary[]>([]);
  const [rolesList, setRolesList] = useState<RoleSummary[]>([]);
  const [adminPushNote, setAdminPushNote] = useState('');
  const [togglingField, setTogglingField] = useState<'buy_enabled' | 'sell_enabled' | null>(null);
  const [toggleFeedback, setToggleFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const {
    pushSupported,
    isPushSubscribed,
    syncingPush,
    subscribeToPush,
  } = usePWA({ userId: actor?.actorId || null });

  const loadPermittedAdminData = useCallback(async (currentActor: AuthenticatedAdminActor) => {
    const perms = new Set<AdminPermission>(currentActor.permissions);
    setLoadingData(true);
    try {
      const tasks: Promise<void>[] = [];

      if (perms.has('overview')) {
        tasks.push(
          fetch('/api/admin/overview', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) setOverview(await res.json());
          })
        );
      }
      if (perms.has('orders')) {
        tasks.push(
          fetch('/api/admin/orders', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) setOrders(((await res.json()) as { orders: EnrichedOrder[] }).orders || []);
          })
        );
      }
      if (perms.has('rates')) {
        tasks.push(
          fetch('/api/admin/rates', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) setRates(((await res.json()) as { rates: ExchangeRates }).rates);
          })
        );
      }
      if (perms.has('payments')) {
        tasks.push(
          fetch('/api/admin/payment-accounts', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) setAccounts(((await res.json()) as { accounts: PaymentAccount[] }).accounts || []);
          }),
          fetch('/api/admin/wallets', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) setWallets(((await res.json()) as { wallets: PlatformWallet[] }).wallets || []);
          })
        );
      }
      if (perms.has('users')) {
        tasks.push(
          fetch('/api/admin/users', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) setUsers(((await res.json()) as { users: EnrichedAdminUser[] }).users || []);
          })
        );
      }
      if (perms.has('support')) {
        tasks.push(
          fetch('/api/admin/support-messages', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) {
              setSupportMessages(((await res.json()) as { messages: SupportMessage[] }).messages || []);
            }
          })
        );
      }
      if (perms.has('notifications')) {
        tasks.push(
          fetch('/api/admin/notifications', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) {
              const nd = (await res.json()) as {
                templates: NotificationTemplate[];
                logs: AppNotification[];
                recipients?: NotificationRecipient[];
              };
              setTemplates(nd.templates || []);
              setNotifLogs(nd.logs || []);
              setRecipients(nd.recipients || []);
            }
          })
        );
      }
      if (perms.has('content')) {
        tasks.push(
          fetch('/api/admin/content', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) setContent(((await res.json()) as { content: SiteContent }).content);
          })
        );
      }
      if (perms.has('seo')) {
        tasks.push(
          fetch('/api/admin/seo', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) setSeoList(((await res.json()) as { seoList: SeoSetting[] }).seoList || []);
          })
        );
      }
      if (perms.has('audit')) {
        tasks.push(
          fetch('/api/admin/audit-logs', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) {
              const ad = (await res.json()) as {
                auditLogs: AdminAuditLog[];
                ledgerEntries: LedgerEntry[];
              };
              setAuditLogs(ad.auditLogs || []);
              setLedgerEntries(ad.ledgerEntries || []);
            }
          })
        );
      }
      if (currentActor.actorType === 'super_admin' && perms.has('staff')) {
        tasks.push(
          fetch('/api/admin/staff', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) {
              const sd = (await res.json()) as {
                staff: StaffAccountSummary[];
                roles?: RoleSummary[];
              };
              setStaffList(sd.staff || []);
              if (sd.roles) setRolesList(sd.roles);
            }
          }),
          fetch('/api/admin/roles', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) {
              const rd = (await res.json()) as { roles: RoleSummary[] };
              setRolesList(rd.roles || []);
            }
          })
        );
      }

      await Promise.all(tasks);
    } finally {
      setLoadingData(false);
    }
  }, []);

  const checkAccess = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/admin-access', { cache: 'no-store' });
      const data = (await res.json()) as {
        authorized: boolean;
        actorId?: string | null;
        actorType?: 'super_admin' | 'staff' | null;
        actorName?: string;
        actorRole?: string;
        actorRoleLabel?: string;
        permissions?: AdminPermission[];
        needsFirstRunClaim: boolean;
      };

      setNeedsFirstRunClaim(data.needsFirstRunClaim);

      if (data.authorized && data.actorId && data.actorType) {
        const authedActor: AuthenticatedAdminActor = {
          actorId: data.actorId,
          actorType: data.actorType,
          actorName: data.actorName || 'المدير العام',
          actorRole: data.actorRole || 'super_admin',
          actorRoleLabel: data.actorRoleLabel,
          permissions: data.permissions || [],
        };
        setActor(authedActor);

        const sp = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const tabParam = sp?.get('tab') as AdminTab | null;
        const orderParam = sp?.get('orderId');
        if (orderParam) setInitialOrderId(orderParam);

        if (tabParam && authedActor.permissions.includes(tabParam)) {
          setActiveTab(tabParam);
        } else if (authedActor.permissions.length > 0 && !authedActor.permissions.includes('overview')) {
          setActiveTab(authedActor.permissions[0]);
        } else {
          setActiveTab('overview');
        }

        await loadPermittedAdminData(authedActor);
      } else {
        setActor(null);
      }
    } finally {
      setCheckingAuth(false);
    }
  }, [loadPermittedAdminData]);

  useEffect(() => {
    void checkAccess();
  }, [checkAccess]);

  const handleLogout = async () => {
    await fetch('/api/auth/admin-access', { method: 'DELETE' });
    setActor(null);
    await checkAccess();
  };

  const handleToggleTrade = async (
    field: 'buy_enabled' | 'sell_enabled',
    nextValue: boolean
  ) => {
    if (!actor || !actor.permissions.includes('rates')) return;
    setTogglingField(field);
    setToggleFeedback(null);
    try {
      const res = await fetch('/api/admin/rates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: nextValue }),
      });
      const data = (await res.json()) as { rates?: ExchangeRates; error?: string };
      if (!res.ok || !data.rates) {
        setToggleFeedback({
          type: 'err',
          text: data.error || 'تعذر تحديث حالة التداول',
        });
        return;
      }

      const updatedRates = data.rates;
      setRates(updatedRates);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              rates: {
                buy_enabled: Boolean(updatedRates.buy_enabled),
                sell_enabled: Boolean(updatedRates.sell_enabled),
                buy_rate: Number(updatedRates.buy_rate),
                sell_rate: Number(updatedRates.sell_rate),
                source: updatedRates.source,
              },
            }
          : prev
      );

      setToggleFeedback({
        type: 'ok',
        text:
          field === 'buy_enabled'
            ? nextValue
              ? 'تم تفعيل عمليات الشراء بنجاح.'
              : 'تم إيقاف عمليات الشراء مؤقتاً — سيظهر تنبيه للعملاء عند محاولة الشراء.'
            : nextValue
              ? 'تم تفعيل عمليات البيع بنجاح.'
              : 'تم إيقاف عمليات البيع مؤقتاً — سيظهر تنبيه للعملاء عند محاولة البيع.',
      });
    } catch {
      setToggleFeedback({ type: 'err', text: 'تعذر الاتصال بالخادم لتحديث الحالة.' });
    } finally {
      setTogglingField(null);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#040B1A]">
        <Loader2 className="w-8 h-8 animate-spin text-[#0D8BFF]" />
      </div>
    );
  }

  if (!actor) {
    return (
      <AdminAuthGate
        needsFirstRunClaim={needsFirstRunClaim}
        onAuthenticated={(authedActor) => {
          setActor(authedActor);
          if (authedActor.permissions.length > 0 && !authedActor.permissions.includes('overview')) {
            setActiveTab(authedActor.permissions[0]);
          } else {
            setActiveTab('overview');
          }
          void loadPermittedAdminData(authedActor);
        }}
      />
    );
  }

  const pendingOrdersBadge = orders.length
    ? orders.filter((o) => ['pending_review', 'under_review', 'needs_edit'].includes(o.status)).length
    : overview?.kpis.pendingOrdersCount || 0;

  const openSupportBadge = supportMessages.filter((m) => m.status !== 'resolved').length;

  const allTabs: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    superAdminOnly?: boolean;
  }> = [
    { id: 'overview', label: 'الرئيسية', icon: Home },
    { id: 'orders', label: 'الطلبات والمراجعة', icon: ClipboardList, badge: pendingOrdersBadge },
    { id: 'rates', label: 'إدارة التسعير', icon: Tag },
    { id: 'payments', label: 'الدفع والمحافظ', icon: Wallet },
    { id: 'users', label: 'العملاء والتوثيق', icon: Users },
    { id: 'support', label: 'رسائل الدعم', icon: Headphones, badge: openSupportBadge },
    { id: 'notifications', label: 'الإشعارات', icon: Bell },
    { id: 'content', label: 'المحتوى والهوية', icon: ImageIcon },
    { id: 'seo', label: 'إدارة SEO', icon: Globe },
    { id: 'audit', label: 'السجل المالي والتدقيق', icon: BarChart3 },
    { id: 'staff', label: 'طاقم العمل والأدوار', icon: Shield, superAdminOnly: true },
  ];

  const permittedTabs = allTabs.filter((tab) => {
    if (tab.superAdminOnly && actor.actorType !== 'super_admin') return false;
    return actor.permissions.includes(tab.id);
  });

  const roleDisplay =
    actor.actorRole === 'super_admin'
      ? 'Super Admin'
      : actor.actorRoleLabel ||
        STAFF_ROLE_LABELS[actor.actorRole as keyof typeof STAFF_ROLE_LABELS] ||
        actor.actorRole;

  const reloadCurrentActorData = () => {
    void loadPermittedAdminData(actor);
  };

  const buyEnabled = rates?.buy_enabled ?? overview?.rates?.buy_enabled ?? true;
  const sellEnabled = rates?.sell_enabled ?? overview?.rates?.sell_enabled ?? true;

  return (
    <div className="min-h-dvh bg-[#040B1A] text-slate-100 relative overflow-x-hidden">
      {/* Ambient top glow matching reference */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(14,116,232,0.16),transparent_65%)]"
      />

      <div className="relative z-10 max-w-[1480px] mx-auto px-3 sm:px-5 py-4 lg:py-5 flex flex-col lg:flex-row gap-5">
        {/* Desktop Sidebar (Right in RTL) */}
        <aside className="hidden lg:flex lg:w-64 shrink-0 flex-col justify-between gap-4 rounded-2xl bg-[#071124]/95 border border-white/10 p-4 min-h-[calc(100dvh-2.5rem)]">
          <div className="space-y-5">
            {/* Brand Header */}
            <div className="flex items-center gap-3 px-1 pt-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/brand-icon.png"
                alt="ZarnixPay"
                className="w-10 h-10 rounded-xl object-contain bg-[#040B1A] p-1 border border-sky-400/25 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-lg font-extrabold tracking-tight text-white leading-tight font-[family-name:var(--font-latin)]">
                  Zarnix<span className="text-[#0D8BFF]">Pay</span>
                </div>
                <div className="text-[11px] text-slate-400 font-[family-name:var(--font-latin)] truncate">
                  Trade with Confidence
                </div>
              </div>
            </div>

            {/* Navigation */}
            <nav className="space-y-1">
              {permittedTabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                      active
                        ? 'bg-gradient-to-l from-[#1E6FFF] to-[#0D8BFF] text-white shadow-[0_8px_22px_rgba(13,139,255,0.38)]'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                      <span className="truncate">{tab.label}</span>
                    </span>
                    {typeof tab.badge === 'number' && tab.badge > 0 && (
                      <span
                        className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-extrabold tabular-nums flex items-center justify-center ${
                          active
                            ? 'bg-white text-[#0D47A1]'
                            : 'bg-rose-500 text-white shadow-[0_0_10px_rgba(244,63,94,0.45)]'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Bottom Brand Card */}
          <div className="rounded-2xl bg-gradient-to-br from-[#0F2654] via-[#0A193B] to-[#060E23] border border-sky-400/30 p-4 text-center space-y-2.5 shadow-[0_12px_28px_-10px_rgba(13,139,255,0.3)]">
            <div className="flex items-center justify-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#0D8BFF]/20 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="text-right">
                <div className="text-sm font-extrabold text-white font-[family-name:var(--font-latin)] leading-tight">
                  Zarnix<span className="text-[#0D8BFF]">Pay</span>
                </div>
                <div className="text-[10px] text-slate-400 font-mono">v1.0.0</div>
              </div>
            </div>
            <div className="text-[11px] text-slate-300 font-semibold border-t border-white/10 pt-2">
              أمان . ثقة . تعامل أفضل
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 space-y-4">
          {/* Top Bar */}
          <header className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-[#0B1C42]/95 via-[#08132B] to-[#081226] border border-sky-400/20 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
            {/* Admin Identity (Right in RTL) */}
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-slate-800/90 border border-sky-400/30 flex items-center justify-center text-slate-200 shrink-0">
                <UserIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold text-white truncate">
                    {actor.actorName}
                  </span>
                  {actor.actorRole === 'super_admin' && (
                    <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-slate-300 font-[family-name:var(--font-latin)]">
                    {roleDisplay}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#10F5A6] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10F5A6]" />
                    <span>متصل الآن</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Action Cluster (Left in RTL) */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Notification Bell */}
              <button
                type="button"
                aria-label="الطلبات المعلقة"
                onClick={() => {
                  if (actor.permissions.includes('orders')) setActiveTab('orders');
                }}
                className="relative w-10 h-10 rounded-xl bg-[#0C1833] border border-white/10 hover:border-sky-400/40 flex items-center justify-center text-slate-200 transition cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {pendingOrdersBadge > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold tabular-nums flex items-center justify-center shadow">
                    {pendingOrdersBadge}
                  </span>
                )}
              </button>

              {/* Admin Push Pill */}
              {pushSupported && (
                isPushSubscribed ? (
                  <span className="px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-[#10F5A6]/35 text-xs text-[#10F5A6] font-bold inline-flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#10F5A6] shadow-[0_0_8px_#10F5A6]" />
                    <span>تنبيهات الإدارة مفعّلة</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={syncingPush}
                    onClick={async () => {
                      setAdminPushNote('');
                      const res = await subscribeToPush();
                      setAdminPushNote(
                        res.ok ? 'تم تفعيل تنبيهات الإدارة الخارجية بنجاح' : res.error || 'تعذر التفعيل'
                      );
                    }}
                    className="px-3.5 py-2 rounded-xl bg-sky-500/15 border border-sky-400/35 text-xs text-sky-200 font-bold inline-flex items-center gap-1.5 hover:bg-sky-500/25 transition cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>تفعيل تنبيهات الإدارة</span>
                  </button>
                )
              )}

              {/* Refresh Button */}
              <button
                type="button"
                onClick={reloadCurrentActorData}
                disabled={loadingData}
                className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-slate-100 hover:border-sky-400/40 inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                <span>{loadingData ? 'تحديث...' : 'تحديث'}</span>
              </button>

              {/* Logout Button */}
              <button
                type="button"
                onClick={handleLogout}
                className="px-3.5 py-2 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-300 font-bold inline-flex items-center gap-1.5 hover:bg-rose-500/25 transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>خروج</span>
              </button>
            </div>

            {adminPushNote && (
              <p className="w-full text-[11px] text-[#10F5A6] font-semibold">{adminPushNote}</p>
            )}
          </header>

          {/* Mobile Horizontal Nav */}
          <nav className="lg:hidden flex gap-2 overflow-x-auto pb-1">
            {permittedTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 border transition whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-gradient-to-l from-[#1E6FFF] to-[#0D8BFF] text-white border-sky-400/40'
                      : 'bg-[#081226] text-slate-300 border-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span
                      className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-extrabold tabular-nums flex items-center justify-center ${
                        active ? 'bg-white text-[#0D47A1]' : 'bg-rose-500 text-white'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Active Tab View */}
          {activeTab === 'overview' && actor.permissions.includes('overview') && overview && (
            <AdminOverviewSection
              overview={overview}
              buyEnabled={buyEnabled}
              sellEnabled={sellEnabled}
              canEditRates={actor.permissions.includes('rates')}
              canViewOrders={actor.permissions.includes('orders')}
              togglingField={togglingField}
              toggleFeedback={toggleFeedback}
              onToggleTrade={handleToggleTrade}
              onViewAllOrders={() => setActiveTab('orders')}
              onInspectOrder={(orderId) => {
                setInitialOrderId(orderId);
                setActiveTab('orders');
              }}
            />
          )}

          {activeTab === 'orders' && actor.permissions.includes('orders') && (
            <AdminOrdersTab
              orders={orders}
              initialOrderId={initialOrderId}
              onReload={reloadCurrentActorData}
            />
          )}

          {activeTab === 'rates' && actor.permissions.includes('rates') && rates && (
            <AdminRatesTab rates={rates} onReload={reloadCurrentActorData} />
          )}

          {activeTab === 'payments' && actor.permissions.includes('payments') && (
            <AdminPaymentsWalletsTab
              accounts={accounts}
              wallets={wallets}
              onReload={reloadCurrentActorData}
            />
          )}

          {activeTab === 'users' && actor.permissions.includes('users') && (
            <AdminUsersTab users={users} onReload={reloadCurrentActorData} />
          )}

          {activeTab === 'support' && actor.permissions.includes('support') && (
            <AdminSupportMessagesTab messages={supportMessages} onReload={reloadCurrentActorData} />
          )}

          {activeTab === 'notifications' && actor.permissions.includes('notifications') && (
            <AdminNotificationsTab
              recipients={recipients}
              templates={templates}
              logs={notifLogs}
              onReload={reloadCurrentActorData}
            />
          )}

          {activeTab === 'content' && actor.permissions.includes('content') && content && (
            <AdminContentTab content={content} onReload={reloadCurrentActorData} />
          )}

          {activeTab === 'seo' && actor.permissions.includes('seo') && (
            <AdminSeoTab seoList={seoList} onReload={reloadCurrentActorData} />
          )}

          {activeTab === 'audit' && actor.permissions.includes('audit') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#081226] border border-white/10 p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-white">
                  السجل المالي غير القابل للتعديل (Immutable Ledger)
                </h2>
                <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
                  {ledgerEntries.length === 0 ? (
                    <p className="text-slate-400">لا توجد قيود مالية مسجلة بعد.</p>
                  ) : (
                    ledgerEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl bg-[#040B1A] border border-white/10 p-3 flex justify-between gap-2"
                      >
                        <div>
                          <p className="font-bold text-white">{entry.description}</p>
                          <p className="text-[10px] text-slate-400">
                            {entry.entry_type} · {formatTripoliDateTime(entry.created_at)}
                          </p>
                        </div>
                        <span
                          className={`font-mono font-bold ${
                            entry.direction === 'credit' ? 'text-[#10F5A6]' : 'text-sky-300'
                          }`}
                        >
                          {entry.direction === 'credit' ? '+' : '-'}
                          {Number(entry.amount).toFixed(3)} {entry.currency}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-[#081226] border border-white/10 p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-white">سجل النشاط الإداري (Audit Log)</h2>
                <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
                  {auditLogs.length === 0 ? (
                    <p className="text-slate-400">لا توجد سجلات بعد.</p>
                  ) : (
                    auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl bg-[#040B1A] border border-white/10 p-3"
                      >
                        <div className="flex justify-between gap-2">
                          <span className="font-bold text-sky-300">{log.action}</span>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {formatTripoliDateTime(log.created_at)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 mt-1">
                          {log.actor_role} · {log.target_type} ({log.target_id.slice(0, 12)})
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'staff' && actor.actorType === 'super_admin' && (
            <AdminStaffTab
              staffList={staffList}
              roles={rolesList}
              onReload={reloadCurrentActorData}
            />
          )}
        </div>
      </div>
    </div>
  );
}
