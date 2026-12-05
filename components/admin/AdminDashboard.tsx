'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BellRing,
  CheckCheck,
  ClipboardList,
  Coins,
  Crown,
  Gift,
  Globe,
  Headphones,
  Home,
  Image as ImageIcon,
  Loader2,
  LogOut,
  RefreshCw,
  Send,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Tag,
  User as UserIcon,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { formatTripoliDateTime } from '@/lib/format';
import { usePWA } from '@/hooks/usePWA';
import {
  type AdminAnalyticsResponse,
  type AdminAuditLog,
  type AdminPermission,
  type AdminSupportChatThread,
  type AnalyticsRange,
  type AppNotification,
  type EnrichedWalletTopupRequest,
  type ExchangeRates,
  type LedgerEntry,
  type NetworkControlSettings,
  type NotificationTemplate,
  type PaymentAccount,
  type PlatformWallet,
  type SeoSetting,
  type SiteContent,
  STAFF_ROLE_LABELS,
  type SupportMessage,
  type TradingPlatform,
  type WalletControlSettings,
} from '@/lib/types';
import { AdminAnalyticsTab } from './AdminAnalyticsTab';
import { AdminAuthGate, type AuthenticatedAdminActor } from './AdminAuthGate';
import { AdminContentTab, AdminSeoTab } from './AdminContentSeoTab';
import { AdminOrdersTab, type EnrichedOrder } from './AdminOrdersTab';
import { AdminOverviewSection, type AdminOverviewData } from './AdminOverviewSection';
import { AdminPaymentsWalletsTab, AdminRatesTab } from './AdminRatesPaymentsTab';
import { AdminReferralsTab, type AdminReferralsDataPayload } from './AdminReferralsTab';
import { AdminStaffTab, type RoleSummary, type StaffAccountSummary } from './AdminStaffTab';
import {
  AdminNotificationsTab,
  AdminSupportMessagesTab,
  AdminUsersTab,
  type EnrichedAdminUser,
  type NotificationRecipient,
} from './AdminUsersNotifsTab';
import { AdminWalletTopupsTab } from './AdminWalletTopupsTab';

type AdminTab = AdminPermission | 'analytics' | 'wallet_topups';

function playAdminAlertChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.24);
    });
    setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 700);
  } catch {
    // Ignore autoplay restriction before user interaction
  }
}

export function AdminDashboard() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [actor, setActor] = useState<AuthenticatedAdminActor | null>(null);
  const [needsFirstRunClaim, setNeedsFirstRunClaim] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [initialOrderId, setInitialOrderId] = useState<string>('');
  const [initialTopupId, setInitialTopupId] = useState<string>('');
  const [loadingData, setLoadingData] = useState(false);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [orders, setOrders] = useState<EnrichedOrder[]>([]);
  const [walletTopups, setWalletTopups] = useState<EnrichedWalletTopupRequest[]>([]);
  const [walletSettings, setWalletSettings] = useState<WalletControlSettings | null>(null);
  const [networkSettings, setNetworkSettings] = useState<NetworkControlSettings>({
    bep20_enabled: true,
    trc20_enabled: true,
    default_network: 'BEP20',
    updated_at: '',
  });
  const [walletStats, setWalletStats] = useState<{
    pendingTopupsCount: number;
    completedTopupsTotalLyd: number;
    totalUserBalancesLyd: number;
  }>({
    pendingTopupsCount: 0,
    completedTopupsTotalLyd: 0,
    totalUserBalancesLyd: 0,
  });
  const [rates, setRates] = useState<ExchangeRates | null>(null);
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);
  const [wallets, setWallets] = useState<PlatformWallet[]>([]);
  const [platforms, setPlatforms] = useState<TradingPlatform[]>([]);
  const [users, setUsers] = useState<EnrichedAdminUser[]>([]);
  const [recipients, setRecipients] = useState<NotificationRecipient[]>([]);
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [notifLogs, setNotifLogs] = useState<AppNotification[]>([]);
  const [content, setContent] = useState<SiteContent | null>(null);
  const [seoList, setSeoList] = useState<SeoSetting[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [supportThreads, setSupportThreads] = useState<AdminSupportChatThread[]>([]);
  const [referralsData, setReferralsData] = useState<AdminReferralsDataPayload | null>(null);
  const [staffList, setStaffList] = useState<StaffAccountSummary[]>([]);
  const [rolesList, setRolesList] = useState<RoleSummary[]>([]);
  const [adminPushNote, setAdminPushNote] = useState('');
  const [togglingField, setTogglingField] = useState<
    | 'buy_enabled'
    | 'sell_enabled'
    | 'wallet_topup_enabled'
    | 'wallet_buy_only'
    | 'bep20_enabled'
    | 'trc20_enabled'
    | 'default_network'
    | 'referral_enabled'
    | null
  >(null);
  const [toggleFeedback, setToggleFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Admin External Alerts & Inbox State
  const [adminAlerts, setAdminAlerts] = useState<AppNotification[]>([]);
  const [unreadAlertsCount, setUnreadAlertsCount] = useState(0);
  const [myAdminPushSubs, setMyAdminPushSubs] = useState(0);
  const [totalAdminPushSubs, setTotalAdminPushSubs] = useState(0);
  const [telegramConfigured, setTelegramConfigured] = useState(false);
  const [showInboxPopover, setShowInboxPopover] = useState(false);
  const [showPushSettingsModal, setShowPushSettingsModal] = useState(false);
  const [testingExternalPush, setTestingExternalPush] = useState(false);
  const [testPushResult, setTestPushResult] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [liveToast, setLiveToast] = useState<{ title: string; body: string; actionUrl?: string | null } | null>(null);
  const lastAlertIdRef = useRef<string | null>(null);
  const [analyticsData, setAnalyticsData] = useState<AdminAnalyticsResponse | null>(null);
  const [analyticsRange, setAnalyticsRange] = useState<AnalyticsRange>('7d');
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const analyticsRangeRef = useRef<AnalyticsRange>('7d');

  const {
    pushSupported,
    pushPermission,
    isIOS,
    isInstalled,
    isPushSubscribed,
    serverSubscribedCount,
    syncingPush,
    subscribeToPush,
    refreshPushStatus,
  } = usePWA({ userId: actor?.actorId || null, scope: 'admin' });

  const fetchAnalyticsData = useCallback(async (targetRange: AnalyticsRange, showSpinner = false) => {
    if (showSpinner) setLoadingAnalytics(true);
    try {
      const res = await fetch(`/api/admin/analytics?range=${targetRange}`, { cache: 'no-store' });
      if (res.ok) {
        setAnalyticsData((await res.json()) as AdminAnalyticsResponse);
      }
    } finally {
      if (showSpinner) setLoadingAnalytics(false);
    }
  }, []);

  const loadPermittedAdminData = useCallback(async (currentActor: AuthenticatedAdminActor) => {
    const perms = new Set<AdminPermission>(currentActor.permissions);
    setLoadingData(true);
    try {
      const tasks: Promise<void>[] = [];

      if (perms.has('overview')) {
        tasks.push(
          fetch('/api/admin/overview', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) {
              const ov = (await res.json()) as AdminOverviewData;
              setOverview(ov);
              if (ov.networkSettings) setNetworkSettings(ov.networkSettings);
            }
          }),
          fetch(`/api/admin/analytics?range=${analyticsRangeRef.current}`, { cache: 'no-store' }).then(
            async (res) => {
              if (res.ok) setAnalyticsData((await res.json()) as AdminAnalyticsResponse);
            }
          )
        );
      }
      if (perms.has('orders')) {
        tasks.push(
          fetch('/api/admin/orders', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) setOrders(((await res.json()) as { orders: EnrichedOrder[] }).orders || []);
          })
        );
      }
      if (perms.has('overview') || perms.has('orders') || perms.has('rates') || perms.has('payments')) {
        tasks.push(
          fetch('/api/admin/networks', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) {
              const nd = (await res.json()) as { settings?: NetworkControlSettings };
              if (nd.settings) setNetworkSettings(nd.settings);
            }
          })
        );
      }
      if (perms.has('orders') || perms.has('rates') || perms.has('overview')) {
        tasks.push(
          fetch('/api/admin/wallet', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) {
              const wd = (await res.json()) as {
                topups?: EnrichedWalletTopupRequest[];
                settings?: WalletControlSettings;
                stats?: {
                  pendingTopupsCount: number;
                  completedTopupsTotalLyd: number;
                  totalUserBalancesLyd: number;
                };
              };
              setWalletTopups(wd.topups || []);
              if (wd.settings) setWalletSettings(wd.settings);
              if (wd.stats) setWalletStats(wd.stats);
            }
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
      if (perms.has('payments') || perms.has('rates')) {
        tasks.push(
          fetch('/api/admin/platforms', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) {
              setPlatforms(((await res.json()) as { platforms: TradingPlatform[] }).platforms || []);
            }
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
              const sm = (await res.json()) as {
                messages: SupportMessage[];
                threads?: AdminSupportChatThread[];
              };
              setSupportMessages(sm.messages || []);
              setSupportThreads(sm.threads || []);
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
      if (perms.has('referrals')) {
        tasks.push(
          fetch('/api/admin/referrals', { cache: 'no-store' }).then(async (res) => {
            if (res.ok) {
              setReferralsData((await res.json()) as AdminReferralsDataPayload);
            }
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

      tasks.push(
        fetch('/api/admin/alerts', { cache: 'no-store' }).then(async (res) => {
          if (res.ok) {
            const al = (await res.json()) as {
              alerts: AppNotification[];
              unreadCount: number;
              myPushSubscriptions: number;
              totalAdminPushSubscriptions: number;
              telegramConfigured: boolean;
            };
            setAdminAlerts(al.alerts || []);
            setUnreadAlertsCount(al.unreadCount || 0);
            setMyAdminPushSubs(al.myPushSubscriptions || 0);
            setTotalAdminPushSubs(al.totalAdminPushSubscriptions || 0);
            setTelegramConfigured(Boolean(al.telegramConfigured));
            if (al.alerts?.[0]?.id) {
              lastAlertIdRef.current = al.alerts[0].id;
            }
          }
        })
      );

      await Promise.all(tasks);
    } finally {
      setLoadingData(false);
    }
  }, []);

  const refreshSupportThreadsOnly = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/support-messages', { cache: 'no-store' });
      if (!res.ok) return;
      const sm = (await res.json()) as {
        messages: SupportMessage[];
        threads?: AdminSupportChatThread[];
      };
      setSupportMessages(sm.messages || []);
      setSupportThreads(sm.threads || []);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    if (!actor || activeTab !== 'support' || !actor.permissions.includes('support')) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshSupportThreadsOnly();
      }
    }, 5000);
    return () => window.clearInterval(interval);
  }, [actor, activeTab, refreshSupportThreadsOnly]);

  const refreshAlertsOnly = useCallback(async (triggerToastOnNew = true) => {
    try {
      const res = await fetch('/api/admin/alerts', { cache: 'no-store' });
      if (!res.ok) return;
      const al = (await res.json()) as {
        alerts: AppNotification[];
        unreadCount: number;
        myPushSubscriptions: number;
        totalAdminPushSubscriptions: number;
        telegramConfigured: boolean;
      };
      const latest = al.alerts?.[0];
      if (
        triggerToastOnNew &&
        latest &&
        !latest.is_read &&
        lastAlertIdRef.current &&
        latest.id !== lastAlertIdRef.current
      ) {
        setLiveToast({
          title: latest.title,
          body: latest.body,
          actionUrl: latest.action_url,
        });
        if (soundEnabled) {
          playAdminAlertChime();
        }
      }
      if (latest?.id) {
        lastAlertIdRef.current = latest.id;
      }
      setAdminAlerts(al.alerts || []);
      setUnreadAlertsCount(al.unreadCount || 0);
      setMyAdminPushSubs(al.myPushSubscriptions || 0);
      setTotalAdminPushSubs(al.totalAdminPushSubscriptions || 0);
      setTelegramConfigured(Boolean(al.telegramConfigured));
    } catch {
      // Ignore transient poll errors
    }
  }, [soundEnabled]);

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
        const topupParam = sp?.get('topupId');
        if (orderParam) setInitialOrderId(orderParam);
        if (topupParam) setInitialTopupId(topupParam);

        if (tabParam === 'analytics' && authedActor.permissions.includes('overview')) {
          setActiveTab('analytics');
        } else if (tabParam === 'wallet_topups' && authedActor.permissions.includes('orders')) {
          setActiveTab('wallet_topups');
        } else if (
          tabParam &&
          tabParam !== 'analytics' &&
          tabParam !== 'wallet_topups' &&
          authedActor.permissions.includes(tabParam)
        ) {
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

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = window.localStorage.getItem('zp_admin_sound_enabled');
    if (saved === 'false') {
      queueMicrotask(() => setSoundEnabled(false));
    }
  }, []);

  useEffect(() => {
    if (!actor?.actorId) return;

    const timer = window.setInterval(() => {
      void refreshAlertsOnly(true);
    }, 20000);

    let bc: BroadcastChannel | null = null;
    const handlePushPayload = (notif?: { title?: string; body?: string; url?: string }) => {
      if (notif?.url?.startsWith('/admin') || !notif?.url) {
        if (notif?.title && notif?.body) {
          setLiveToast({
            title: notif.title,
            body: notif.body,
            actionUrl: notif.url || '/admin',
          });
          if (soundEnabled) {
            playAdminAlertChime();
          }
        }
        void refreshAlertsOnly(false);
        void loadPermittedAdminData(actor);
      }
    };

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('tl-notifications');
        bc.onmessage = (event) => {
          if (event.data?.type === 'TL_PUSH_RECEIVED') {
            handlePushPayload(event.data.notification);
          }
        };
      }
    } catch {
      // Ignore BroadcastChannel unavailability
    }

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'TL_PUSH_RECEIVED') {
        handlePushPayload(event.data.notification);
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    return () => {
      window.clearInterval(timer);
      if (bc) bc.close();
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [actor, soundEnabled, refreshAlertsOnly, loadPermittedAdminData]);

  useEffect(() => {
    if (!actor?.actorId || !actor.permissions.includes('overview')) return;
    if (activeTab !== 'analytics') return;
    const pollMs = 15_000;
    const id = window.setInterval(() => {
      void fetchAnalyticsData(analyticsRangeRef.current, false);
    }, pollMs);
    return () => window.clearInterval(id);
  }, [actor, activeTab, fetchAnalyticsData]);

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

  const handleToggleWalletSetting = async (
    field: 'wallet_topup_enabled' | 'wallet_buy_only',
    nextValue: boolean
  ) => {
    if (!actor || !actor.permissions.includes('rates')) return;
    setTogglingField(field);
    setToggleFeedback(null);
    try {
      const res = await fetch('/api/admin/wallet', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: nextValue }),
      });
      const data = (await res.json()) as { settings?: WalletControlSettings; error?: string };
      if (!res.ok || !data.settings) {
        setToggleFeedback({
          type: 'err',
          text: data.error || 'تعذر تحديث إعدادات المحفظة',
        });
        return;
      }
      setWalletSettings(data.settings);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              walletSettings: data.settings,
            }
          : prev
      );
      setToggleFeedback({
        type: 'ok',
        text:
          field === 'wallet_topup_enabled'
            ? nextValue
              ? 'تم تفعيل استقبال طلبات شحن المحافظ للعملاء.'
              : 'تم إيقاف استقبال طلبات شحن المحافظ مؤقتاً.'
            : nextValue
              ? 'تم تفعيل الشراء عبر رصيد المحفظة فقط بنجاح.'
              : 'تم السماح بالشراء المباشر بجانب رصيد المحفظة.',
      });
    } catch {
      setToggleFeedback({ type: 'err', text: 'تعذر الاتصال بالخادم لتحديث إعدادات المحفظة.' });
    } finally {
      setTogglingField(null);
    }
  };

  const handleToggleNetwork = async (
    patch: Partial<Pick<NetworkControlSettings, 'bep20_enabled' | 'trc20_enabled' | 'default_network'>>,
    field: 'bep20_enabled' | 'trc20_enabled' | 'default_network'
  ) => {
    if (!actor || (!actor.permissions.includes('rates') && !actor.permissions.includes('payments'))) {
      return;
    }
    setTogglingField(field);
    setToggleFeedback(null);
    try {
      const res = await fetch('/api/admin/networks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { settings?: NetworkControlSettings; error?: string };
      if (!res.ok || !data.settings) {
        setToggleFeedback({
          type: 'err',
          text: data.error || 'تعذر تحديث إعدادات شبكات التحويل',
        });
        return;
      }
      setNetworkSettings(data.settings);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              networkSettings: data.settings,
            }
          : prev
      );
      const feedbackText =
        field === 'bep20_enabled'
          ? data.settings.bep20_enabled
            ? 'تم تفعيل شبكة BNB Smart Chain (BEP20) بنجاح.'
            : 'تم إيقاف شبكة BNB Smart Chain (BEP20) مؤقتاً.'
          : field === 'trc20_enabled'
            ? data.settings.trc20_enabled
              ? 'تم تفعيل شبكة TRON (TRC20) بنجاح.'
              : 'تم إيقاف شبكة TRON (TRC20) مؤقتاً.'
            : `تم تعيين شبكة ${data.settings.default_network === 'BEP20' ? 'BNB Smart Chain (BEP20)' : 'TRON (TRC20)'} كشبكة افتراضية للعملاء.`;
      setToggleFeedback({ type: 'ok', text: feedbackText });
    } catch {
      setToggleFeedback({ type: 'err', text: 'تعذر الاتصال بالخادم لتحديث إعدادات الشبكات.' });
    } finally {
      setTogglingField(null);
    }
  };

  const handleToggleReferralEnabled = async (nextValue: boolean) => {
    if (!actor || !actor.permissions.includes('referrals')) return;
    setTogglingField('referral_enabled');
    setToggleFeedback(null);
    try {
      const res = await fetch('/api/admin/referrals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_settings', is_enabled: nextValue }),
      });
      const data = (await res.json()) as {
        settings?: AdminReferralsDataPayload['settings'];
        error?: string;
      };
      if (!res.ok || !data.settings) {
        setToggleFeedback({
          type: 'err',
          text: data.error || 'تعذر تحديث حالة برنامج الإحالات',
        });
        return;
      }
      setReferralsData((prev) => (prev ? { ...prev, settings: data.settings! } : prev));
      setOverview((prev) =>
        prev && prev.referralsSummary
          ? {
              ...prev,
              referralsSummary: {
                ...prev.referralsSummary,
                isEnabled: Boolean(data.settings!.is_enabled),
              },
            }
          : prev
      );
      setToggleFeedback({
        type: 'ok',
        text: nextValue
          ? 'تم تفعيل برنامج الإحالات والمكافآت بنجاح.'
          : 'تم إيقاف برنامج الإحالات والمكافآت مؤقتاً.',
      });
    } catch {
      setToggleFeedback({ type: 'err', text: 'تعذر الاتصال بالخادم لتحديث حالة الإحالات.' });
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

  const pendingTopupsBadge = walletTopups.length
    ? walletTopups.filter((t) => ['pending_review', 'under_review', 'needs_edit'].includes(t.status)).length
    : walletStats.pendingTopupsCount || overview?.kpis.pendingTopupsCount || 0;

  const openSupportBadge =
    supportThreads.length > 0
      ? supportThreads.filter((t) => t.status !== 'resolved' || t.unread_by_admin > 0).length
      : supportMessages.filter((m) => m.status !== 'resolved').length;

  const referralsBadge =
    (referralsData?.campaignStats.pendingRewardsCount || 0) +
    (referralsData?.campaignStats.suspiciousCount || 0);

  const allTabs: Array<{
    id: AdminTab;
    perm?: AdminPermission;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    liveCount?: number;
    superAdminOnly?: boolean;
  }> = [
    { id: 'overview', label: 'الرئيسية', icon: Home },
    {
      id: 'analytics',
      perm: 'overview',
      label: 'تحليلات الزوار وPWA',
      icon: Activity,
      liveCount: analyticsData?.kpis.liveNowCount,
    },
    { id: 'orders', label: 'الطلبات والمراجعة', icon: ClipboardList, badge: pendingOrdersBadge },
    {
      id: 'wallet_topups',
      perm: 'orders',
      label: 'طلبات شحن المحافظ',
      icon: Coins,
      badge: pendingTopupsBadge,
    },
    { id: 'referrals', label: 'برنامج الإحالات', icon: Gift, badge: referralsBadge },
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
    const requiredPerm = (tab.perm || tab.id) as AdminPermission;
    return actor.permissions.includes(requiredPerm);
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

  const toggleSoundEnabled = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('zp_admin_sound_enabled', String(next));
    }
    if (next) {
      playAdminAlertChime();
    }
  };

  const markAdminAlertsRead = async (notificationId?: string) => {
    await fetch('/api/admin/alerts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(notificationId ? { notificationId } : {}),
    });
    setAdminAlerts((prev) =>
      prev.map((a) => (!notificationId || a.id === notificationId ? { ...a, is_read: true } : a))
    );
    setUnreadAlertsCount((prev) =>
      notificationId ? Math.max(0, prev - 1) : 0
    );
  };

  const navigateFromAlert = async (actionUrl?: string | null, notificationId?: string) => {
    if (notificationId) {
      await markAdminAlertsRead(notificationId).catch(() => undefined);
    }
    setShowInboxPopover(false);
    setLiveToast(null);
    if (!actionUrl) return;
    try {
      const parsed = new URL(actionUrl, window.location.origin);
      const tab = parsed.searchParams.get('tab') as AdminTab | null;
      const orderId = parsed.searchParams.get('orderId');
      const topupId = parsed.searchParams.get('topupId');
      if (orderId) setInitialOrderId(orderId);
      if (topupId) setInitialTopupId(topupId);
      if (tab === 'analytics' && actor.permissions.includes('overview')) {
        setActiveTab('analytics');
      } else if (tab === 'wallet_topups' && actor.permissions.includes('orders')) {
        setActiveTab('wallet_topups');
      } else if (
        tab &&
        tab !== 'analytics' &&
        tab !== 'wallet_topups' &&
        actor.permissions.includes(tab)
      ) {
        setActiveTab(tab);
      }
      reloadCurrentActorData();
    } catch {
      // Ignore invalid url
    }
  };

  const handleSendTestExternalAlert = async () => {
    setTestingExternalPush(true);
    setTestPushResult('');
    try {
      const res = await fetch('/api/admin/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json()) as {
        pushSentCount?: number;
        pushFailedCount?: number;
        activeSubscriptions?: number;
        lastError?: string | null;
        telegramConfigured?: boolean;
        telegramSentCount?: number;
        telegramError?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setTestPushResult(data.error || 'تعذر إرسال التنبيه التجريبي.');
        return;
      }

      const parts: string[] = [];
      if ((data.activeSubscriptions || 0) === 0) {
        parts.push('Web Push: لا يوجد جهاز إداري مشترك حالياً لحسابك (اضغط تفعيل هذا الجهاز أولاً)');
      } else {
        parts.push(
          `Web Push: تم الإرسال إلى ${data.pushSentCount || 0} من أصل ${data.activeSubscriptions} جهاز${
            data.lastError ? ` (ملاحظة: ${data.lastError})` : ''
          }`
        );
      }

      if (data.telegramConfigured) {
        parts.push(
          data.telegramSentCount
            ? `Telegram: تم الإرسال بنجاح (${data.telegramSentCount})`
            : `Telegram: تعذر الإرسال (${data.telegramError || 'تحقق من معرف المحادثة'})`
        );
      }
      setTestPushResult(parts.join(' | '));
      void refreshAlertsOnly(false);
    } catch {
      setTestPushResult('تعذر الاتصال بالخادم لإرسال الاختبار.');
    } finally {
      setTestingExternalPush(false);
    }
  };

  const buyEnabled = rates?.buy_enabled ?? overview?.rates?.buy_enabled ?? true;
  const sellEnabled = rates?.sell_enabled ?? overview?.rates?.sell_enabled ?? true;
  const walletTopupEnabled =
    walletSettings?.wallet_topup_enabled ?? overview?.walletSettings?.wallet_topup_enabled ?? true;
  const walletBuyOnly =
    walletSettings?.wallet_buy_only ?? overview?.walletSettings?.wallet_buy_only ?? true;
  const effectiveNetworkSettings = overview?.networkSettings ?? networkSettings;
  const canManageNetworks =
    actor.permissions.includes('rates') || actor.permissions.includes('payments');
  const effectiveAdminDevicesCount = Math.max(totalAdminPushSubs, serverSubscribedCount, myAdminPushSubs);
  const bellBadgeCount = unreadAlertsCount > 0 ? unreadAlertsCount : pendingOrdersBadge + pendingTopupsBadge;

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
                    {typeof tab.liveCount === 'number' && tab.liveCount > 0 && (
                      <span
                        className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-extrabold tabular-nums inline-flex items-center gap-1 justify-center ${
                          active
                            ? 'bg-white text-[#0D47A1]'
                            : 'bg-emerald-500/20 border border-[#10F5A6]/40 text-[#10F5A6]'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-[#0D47A1]' : 'bg-[#10F5A6]'}`} />
                        {tab.liveCount}
                      </span>
                    )}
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
          <header className="relative rounded-2xl bg-gradient-to-l from-[#0B1C42]/95 via-[#08132B] to-[#081226] border border-sky-400/20 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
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
            <div className="flex flex-wrap items-center gap-2">
              {/* Admin Notifications Inbox Bell */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="صندوق تنبيهات الإدارة"
                  onClick={() => {
                    setShowInboxPopover((prev) => !prev);
                    setShowPushSettingsModal(false);
                  }}
                  className="relative w-10 h-10 rounded-xl bg-[#0C1833] border border-white/10 hover:border-sky-400/40 flex items-center justify-center text-slate-200 transition cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {bellBadgeCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold tabular-nums flex items-center justify-center shadow">
                      {bellBadgeCount}
                    </span>
                  )}
                </button>

                {showInboxPopover && (
                  <div className="absolute left-0 top-12 z-50 w-80 sm:w-96 rounded-2xl bg-[#071124] border border-sky-400/35 shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                      <div className="flex items-center gap-2">
                        <BellRing className="w-4 h-4 text-[#10F5A6]" />
                        <span className="text-xs font-extrabold text-white">
                          تنبيهات الإدارة ({unreadAlertsCount} غير مقروء)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {unreadAlertsCount > 0 && (
                          <button
                            type="button"
                            onClick={() => void markAdminAlertsRead()}
                            className="text-[11px] text-sky-300 hover:text-sky-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>قراءة الكل</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowInboxPopover(false)}
                          className="text-slate-400 hover:text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="max-h-80 overflow-y-auto space-y-2">
                      {adminAlerts.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-6">
                          لا توجد تنبيهات إدارية مسجلة حتى الآن.
                        </p>
                      ) : (
                        adminAlerts.slice(0, 20).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => void navigateFromAlert(item.action_url, item.id)}
                            className={`w-full text-right rounded-xl p-2.5 border transition cursor-pointer ${
                              item.is_read
                                ? 'bg-[#0B1730]/60 border-white/5 text-slate-300'
                                : 'bg-sky-500/10 border-sky-400/35 text-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-extrabold leading-snug">{item.title}</span>
                              {!item.is_read && (
                                <span className="w-2 h-2 rounded-full bg-[#10F5A6] shrink-0 mt-1" />
                              )}
                            </div>
                            <p className="text-[11px] text-slate-300 mt-1 line-clamp-2">{item.body}</p>
                            <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1.5">
                              <span>{formatTripoliDateTime(item.created_at)}</span>
                              <span className="text-sky-300 font-bold">{item.push_status === 'delivered' ? 'Push ✓' : ''}</span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Admin External Push Status + Controls */}
              {pushSupported && (
                isPushSubscribed ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowPushSettingsModal(true);
                      setShowInboxPopover(false);
                    }}
                    className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-[#10F5A6]/35 text-xs text-[#10F5A6] font-bold inline-flex items-center gap-2 hover:bg-emerald-500/20 transition cursor-pointer"
                  >
                    <span className="w-2 h-2 rounded-full bg-[#10F5A6] shadow-[0_0_8px_#10F5A6]" />
                    <span>تنبيهات الإدارة مفعّلة ({effectiveAdminDevicesCount})</span>
                    <SlidersHorizontal className="w-3.5 h-3.5 opacity-80" />
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={syncingPush}
                      onClick={async () => {
                        setAdminPushNote('');
                        const res = await subscribeToPush();
                        setAdminPushNote(
                          res.ok ? 'تم تفعيل تنبيهات الإدارة الخارجية لهذا الجهاز بنجاح' : res.error || 'تعذر التفعيل'
                        );
                        if (res.ok) void refreshAlertsOnly(false);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-sky-500/15 border border-sky-400/35 text-xs text-sky-200 font-bold inline-flex items-center gap-1.5 hover:bg-sky-500/25 transition cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      <span>{syncingPush ? 'جاري التفعيل...' : 'تفعيل تنبيهات الإدارة'}</span>
                    </button>
                    <button
                      type="button"
                      aria-label="إعدادات واختبار التنبيهات الخارجية"
                      onClick={() => {
                        setShowPushSettingsModal(true);
                        setShowInboxPopover(false);
                      }}
                      className="w-9 h-9 rounded-xl bg-[#0C1833] border border-white/10 hover:border-sky-400/40 flex items-center justify-center text-slate-300 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                )
              )}

              {!pushSupported && (
                <button
                  type="button"
                  onClick={() => setShowPushSettingsModal(true)}
                  className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-xs text-amber-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>إعدادات الإشعارات الخارجية</span>
                </button>
              )}

              {/* Sound Toggle */}
              <button
                type="button"
                aria-label={soundEnabled ? 'إيقاف الصوت' : 'تفعيل الصوت'}
                title={soundEnabled ? 'التنبيه الصوتي مفعل' : 'التنبيه الصوتي متوقف'}
                onClick={toggleSoundEnabled}
                className={`w-10 h-10 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                  soundEnabled
                    ? 'bg-[#0C1833] border-sky-400/30 text-sky-300'
                    : 'bg-[#0C1833] border-white/10 text-slate-500'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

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

          {/* Live Toast Banner for Real-time Incoming Admin Events */}
          {liveToast && (
            <div className="rounded-2xl bg-gradient-to-l from-sky-500/20 via-[#081734] to-[#071124] border border-[#10F5A6]/45 p-3.5 flex items-center justify-between gap-3 shadow-lg">
              <button
                type="button"
                onClick={() => void navigateFromAlert(liveToast.actionUrl)}
                className="flex items-start gap-3 text-right flex-1 min-w-0 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-xl bg-[#10F5A6]/15 border border-[#10F5A6]/40 flex items-center justify-center text-[#10F5A6] shrink-0">
                  <BellRing className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white truncate">{liveToast.title}</p>
                  <p className="text-[11px] text-slate-300 truncate mt-0.5">{liveToast.body}</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setLiveToast(null)}
                className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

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
                  {typeof tab.liveCount === 'number' && tab.liveCount > 0 && (
                    <span
                      className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-extrabold tabular-nums inline-flex items-center justify-center ${
                        active ? 'bg-white text-[#0D47A1]' : 'bg-emerald-500/20 text-[#10F5A6]'
                      }`}
                    >
                      {tab.liveCount}
                    </span>
                  )}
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
              walletTopupEnabled={walletTopupEnabled}
              walletBuyOnly={walletBuyOnly}
              networkSettings={effectiveNetworkSettings}
              canEditRates={actor.permissions.includes('rates')}
              canManageNetworks={canManageNetworks}
              canViewOrders={actor.permissions.includes('orders')}
              canManageReferrals={actor.permissions.includes('referrals')}
              togglingField={togglingField}
              toggleFeedback={toggleFeedback}
              onToggleTrade={handleToggleTrade}
              onToggleWalletSetting={handleToggleWalletSetting}
              onToggleNetwork={handleToggleNetwork}
              onToggleReferralEnabled={handleToggleReferralEnabled}
              onViewAllOrders={() => setActiveTab('orders')}
              onViewWalletTopups={() => setActiveTab('wallet_topups')}
              onViewReferrals={() => setActiveTab('referrals')}
              onInspectOrder={(orderId) => {
                setInitialOrderId(orderId);
                setActiveTab('orders');
              }}
            />
          )}

          {activeTab === 'analytics' && actor.permissions.includes('overview') && (
            <AdminAnalyticsTab
              analytics={analyticsData}
              range={analyticsRange}
              loading={loadingAnalytics}
              onChangeRange={(nextRange) => {
                setAnalyticsRange(nextRange);
                analyticsRangeRef.current = nextRange;
                void fetchAnalyticsData(nextRange, true);
              }}
              onRefresh={() => void fetchAnalyticsData(analyticsRangeRef.current, true)}
            />
          )}

          {activeTab === 'orders' && actor.permissions.includes('orders') && (
            <AdminOrdersTab
              orders={orders}
              initialOrderId={initialOrderId}
              onReload={reloadCurrentActorData}
            />
          )}

          {activeTab === 'wallet_topups' && actor.permissions.includes('orders') && (
            <AdminWalletTopupsTab
              topups={walletTopups}
              stats={walletStats}
              initialTopupId={initialTopupId}
              onReload={reloadCurrentActorData}
            />
          )}

          {activeTab === 'rates' && actor.permissions.includes('rates') && rates && (
            <AdminRatesTab
              rates={rates}
              walletSettings={walletSettings}
              onReload={reloadCurrentActorData}
            />
          )}

          {activeTab === 'payments' && actor.permissions.includes('payments') && (
            <AdminPaymentsWalletsTab
              accounts={accounts}
              wallets={wallets}
              platforms={platforms}
              networkSettings={effectiveNetworkSettings}
              canManageNetworks={canManageNetworks}
              onToggleNetwork={handleToggleNetwork}
              onReload={reloadCurrentActorData}
            />
          )}

          {activeTab === 'users' && actor.permissions.includes('users') && (
            <AdminUsersTab users={users} onReload={reloadCurrentActorData} />
          )}

          {activeTab === 'referrals' && actor.permissions.includes('referrals') && (
            <AdminReferralsTab data={referralsData} onReload={reloadCurrentActorData} />
          )}

          {activeTab === 'support' && actor.permissions.includes('support') && (
            <AdminSupportMessagesTab
              threads={supportThreads}
              onReload={reloadCurrentActorData}
              onRefreshThreads={refreshSupportThreadsOnly}
            />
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

      {/* External Admin Notifications Settings & Test Modal */}
      {showPushSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#071124] border border-sky-400/35 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <BellRing className="w-5 h-5 text-[#10F5A6]" />
                <h3 className="text-sm font-extrabold text-white">
                  إعدادات واختبار تنبيهات الإدارة الخارجية
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPushSettingsModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="rounded-xl bg-[#0B1730] border border-white/10 p-3 flex items-center justify-between gap-2">
                <span className="text-slate-300 font-bold">حالة هذا الجهاز (Web Push)</span>
                <span className={`font-extrabold ${isPushSubscribed ? 'text-[#10F5A6]' : 'text-amber-300'}`}>
                  {isPushSubscribed ? 'مفعّل ومسجّل في الخادم ✓' : 'غير مسجل كجهاز إداري'}
                </span>
              </div>

              <div className="rounded-xl bg-[#0B1730] border border-white/10 p-3 flex items-center justify-between gap-2">
                <span className="text-slate-300 font-bold">إجمالي أجهزة الإدارة المفعّلة</span>
                <span className="font-extrabold text-sky-300 tabular-nums">
                  {effectiveAdminDevicesCount} جهاز
                </span>
              </div>

              <div className="rounded-xl bg-[#0B1730] border border-white/10 p-3 flex items-center justify-between gap-2">
                <span className="text-slate-300 font-bold">تنبيهات تيليجرام الفورية (Telegram Bot)</span>
                <span className={`font-extrabold ${telegramConfigured ? 'text-[#10F5A6]' : 'text-slate-400'}`}>
                  {telegramConfigured ? 'مفعّل ومتصل ✓' : 'اختياري (عبر متغيرات الخادم)'}
                </span>
              </div>

              <div className="rounded-xl bg-[#0B1730] border border-white/10 p-3 flex items-center justify-between gap-2">
                <span className="text-slate-300 font-bold">التنبيه الصوتي عند فتح لوحة التحكم</span>
                <button
                  type="button"
                  onClick={toggleSoundEnabled}
                  className={`px-3 py-1 rounded-lg font-extrabold cursor-pointer ${
                    soundEnabled ? 'bg-emerald-500/20 text-[#10F5A6]' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {soundEnabled ? 'مفعّل' : 'متوقف'}
                </button>
              </div>
            </div>

            {isIOS && !isInstalled && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3 text-[11px] text-amber-200 flex items-start gap-2 leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  على أجهزة الآيفون (iOS)، لا تصل إشعارات الخلفية إلا بعد تثبيت التطبيق: اضغط زر المشاركة في Safari ثم <b>إضافة إلى الشاشة الرئيسية</b>، ثم افتح لوحة التحكم من الأيقونة واضغط تفعيل التنبيهات.
                </span>
              </div>
            )}

            {pushPermission === 'denied' && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-400/35 p-3 text-[11px] text-rose-200 flex items-start gap-2 leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>
                  صلاحية الإشعارات محظورة حالياً في إعدادات المتصفح. اضغط على أيقونة القفل بجانب رابط الموقع ثم فعّل خيار <b>الإشعارات (Allow)</b> وأعد المحاولة.
                </span>
              </div>
            )}

            <div className="rounded-xl bg-[#040B1A] border border-white/10 p-3 text-[11px] text-slate-300 leading-relaxed">
              الأحداث التي ترسل إشعاراً خارجياً فورياً للإدارة: تسجيل مستخدم جديد، إكمال بيانات عميل، وصول طلب شراء أو بيع (دفع)، تحديث طلب معاد للمراجعة، رفع مستندات توثيق، ورسائل الدعم الفني.
            </div>

            {testPushResult && (
              <div className="rounded-xl bg-sky-500/10 border border-sky-400/35 p-3 text-xs text-sky-200 font-bold leading-relaxed">
                {testPushResult}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={syncingPush || !pushSupported}
                onClick={async () => {
                  const res = await subscribeToPush();
                  await refreshPushStatus();
                  await refreshAlertsOnly(false);
                  setTestPushResult(
                    res.ok ? 'تم ربط هذا الجهاز باستقبال تنبيهات الإدارة بنجاح ✓' : res.error || 'تعذر الربط'
                  );
                }}
                className="px-4 py-2.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-xs font-extrabold text-sky-200 hover:bg-sky-500/30 disabled:opacity-50 cursor-pointer"
              >
                {syncingPush ? 'جاري المزامنة...' : isPushSubscribed ? 'إعادة مزامنة هذا الجهاز' : 'تفعيل هذا الجهاز الآن'}
              </button>

              <button
                type="button"
                disabled={testingExternalPush}
                onClick={() => void handleSendTestExternalAlert()}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#10F5A6] text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 hover:brightness-105 disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{testingExternalPush ? 'جاري الاختبار...' : 'إرسال تنبيه خارجي تجريبي'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
