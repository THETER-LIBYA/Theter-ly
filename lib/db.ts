import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import { getWritableDataDir } from './storage';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabase';
import {
  AdminAuditLog,
  AdminPermission,
  AdminRoleDefinition,
  AdminSession,
  AdminStaff,
  AppNotification,
  CryptoNetwork,
  ExchangeRates,
  KycStatus,
  LedgerEntry,
  NetworkControlSettings,
  NetworkStoreState,
  NotificationTemplate,
  Order,
  OrderStatus,
  OrderStatusHistory,
  OtpSession,
  PaymentAccount,
  PlatformWallet,
  PushSubscriptionRecord,
  SeoSetting,
  SiteContent,
  STAFF_ASSIGNABLE_PERMISSIONS,
  STAFF_ROLE_DEFAULT_PERMISSIONS,
  STAFF_ROLE_LABELS,
  StaffRole,
  SupportMessage,
  TrustedDevice,
  TrustedDeviceType,
  User,
  UserNotificationPreferences,
  UserPasskey,
  UserRole,
  UserSession,
  WebAuthnChallenge,
  type AdminAnalyticsResponse,
  type AdminSupportChatThread,
  type AnalyticsDeviceType,
  type AnalyticsOsType,
  type AnalyticsRange,
  type PublicSupportChatThread,
  type ReferralAttribution,
  type ReferralAttributionStatus,
  type ReferralAuditLog,
  type ReferralCode,
  type ReferralLedgerEntry,
  type ReferralReward,
  type ReferralRewardStatus,
  type ReferralSettings,
  type ReferralStore,
  type SiteAnalyticsStore,
  type SupportChatMeta,
  type SupportChatTurn,
  type TrafficSourceKey,
  type TradingPlatform,
  type TradingPlatformCategory,
  type TradingPlatformStoreState,
  type PlatformDeliveryMode,
  type WalletBalanceRecord,
  type WalletControlSettings,
  type WalletOrderMeta,
  type WalletStore,
  type WalletTopupRequest,
  type WalletTopupStatus,
  type WalletTransaction,
} from './types';
import {
  createInitialTradingPlatformStore,
  normalizeTradingPlatformStore,
  slugifyPlatformName,
} from './platforms';
import {
  buildWelcomeGreetingText,
  parseSupportChatMeta,
  safeOwnerMatch,
  serializeSupportChatMeta,
  toAdminSupportThread,
  toPublicSupportThread,
} from './support-chat';
import {
  ANALYTICS_DEVICE_LABELS,
  ANALYTICS_OS_LABELS,
  TRAFFIC_SOURCE_LABELS,
  createEmptyDayBucket,
  createInitialSiteAnalyticsStore,
  getAnalyticsPageLabel,
  toTripoliDayAndHour,
} from './analytics';
import {
  createEmptyBalanceRecord,
  createInitialWalletStore,
  normalizeWalletStore,
  roundLyd,
} from './wallet';

export const SUPER_ADMIN_ACTOR_ID = '00000000-0000-4000-8000-000000000001';

const ROLE_DESCRIPTIONS: Record<string, string> = {
  admin: 'إدارة تشغيلية كاملة لكافة أقسام المنصة باستثناء إدارة الأدوار العليا',
  finance: 'مراجعة الطلبات، اعتماد الإيصالات، إدارة الحسابات المصرفية والمحافظ، وضبط التسعير',
  support: 'متابعة تذاكر الدعم الفني ومراجعة توثيق هوية العملاء واستعراض الطلبات',
  moderator: 'متابعة الطلبات وتوثيق الحسابات والرقابة على السجل الأمني والدعم',
  editor: 'إدارة الهوية البصرية، الإشعارات، الصفحات العامة، وإعدادات محركات البحث SEO',
};

function defaultAdminRoles(): AdminRoleDefinition[] {
  const now = new Date().toISOString();
  const slugs = ['admin', 'finance', 'support', 'moderator', 'editor'];
  return slugs.map((slug) => ({
    id: crypto.randomUUID(),
    slug,
    name_ar: STAFF_ROLE_LABELS[slug] || slug,
    description_ar: ROLE_DESCRIPTIONS[slug] || '',
    permissions_json: [...(STAFF_ROLE_DEFAULT_PERMISSIONS[slug] || ['overview'])],
    is_system: true,
    created_at: now,
    updated_at: now,
  }));
}

type LinkedAdminPushEntry = {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: string;
};

type LinkedAdminPushMap = Record<string, LinkedAdminPushEntry[]>;

interface LocalStore {
  users: User[];
  otp_sessions: OtpSession[];
  user_sessions: UserSession[];
  admin_roles?: AdminRoleDefinition[];
  admin_staff?: AdminStaff[];
  admin_sessions?: AdminSession[];
  exchange_rates: ExchangeRates;
  payment_accounts: PaymentAccount[];
  platform_wallets: PlatformWallet[];
  orders: Order[];
  order_status_history: OrderStatusHistory[];
  financial_ledger: LedgerEntry[];
  notifications: AppNotification[];
  notification_templates: NotificationTemplate[];
  user_notification_preferences: UserNotificationPreferences[];
  push_subscriptions: PushSubscriptionRecord[];
  site_content: SiteContent;
  seo_settings: SeoSetting[];
  admin_audit_logs: AdminAuditLog[];
  support_messages?: SupportMessage[];
  trusted_devices?: TrustedDevice[];
  user_passkeys?: UserPasskey[];
  webauthn_challenges?: WebAuthnChallenge[];
  admin_credential_hash: string | null;
  vapid_keys: { publicKey: string; privateKey: string } | null;
  linked_admin_push?: LinkedAdminPushMap;
  site_analytics?: SiteAnalyticsStore;
  wallet_state?: WalletStore;
  network_state?: NetworkStoreState;
  trading_platforms_state?: TradingPlatformStoreState;
  referral_state?: ReferralStore;
}

const DATA_DIR = getWritableDataDir();
const DATA_FILE = path.join(DATA_DIR, 'zarnixpay-db.json');

function sanitizeBrandText(text: string): string {
  if (!text) return text;
  return text
    .replace(/تيتر\s+ليبيا\s*\(Tether\s+Libya\)/gi, 'ZarnixPay')
    .replace(/تيتر\s+ليبيا\s*\|\s*Tether\s+Libya/gi, 'ZarnixPay')
    .replace(/Tether\s*Libya/gi, 'ZarnixPay')
    .replace(/تيتر\s+ليبيا/g, 'ZarnixPay')
    .replace(/للتيتر/g, 'لـ USDT')
    .replace(/التيتر/g, 'USDT')
    .replace(/https?:\/\/(www\.)?(tetherlibya|tether-ly)\.ly/gi, 'https://zarnixpay.ly')
    .replace(/tetherlibya\.ly/gi, 'zarnixpay.ly')
    .replace(/tether-ly\.ly/gi, 'zarnixpay.ly')
    .replace(/tetherlibya/gi, 'zarnixpay');
}

function sanitizeBrandAssetUrl(url: string | null | undefined, fallback: string): string {
  const clean = (url || '').trim();
  if (!clean || /1795716601403-|tether/i.test(clean)) {
    return fallback;
  }
  return clean;
}

const DEFAULT_PUBLIC_PAGES = {
  about: {
    slug: 'about',
    title_ar: 'من نحن',
    subtitle_ar: 'ZarnixPay — بوابة شحن حسابات التداول في الأسواق العالمية من ليبيا',
    body_ar:
      'ZarnixPay منصة مالية ليبية متخصصة في شحن حسابات التداول في منصات العملات الرقمية (Binance وBybit وMEXC وGate.io) ومنصات الفوركس العالمية (XM وExness وIC Markets وFBS) عبر USDT بالدينار الليبي، بالإضافة إلى سحب الأرباح مباشرة إلى حسابك المصرفي الليبي عبر محفظة آمنة ومراجعة يدوية دقيقة.',
    is_visible: true,
  },
  'how-it-works': {
    slug: 'how-it-works',
    title_ar: 'آلية شحن حسابات التداول والسحب',
    subtitle_ar: '3 خطوات بسيطة لشحن حساب تداولك أو سحب أرباحك بأمان',
    body_ar:
      'لشحن حساب التداول: اشحن محفظة ZarnixPay بالدينار الليبي عبر LYPay أو OnePay مرة واحدة، ثم اختر منصة التداول (كريبتو أو فوركس)، حدد طريقة الاستلام المناسبة لك — معرّف الحساب (UID) أو عنوان المحفظة (BEP20 / TRC20) — وأدخل مبلغ USDT لتأكيد الشحن فوراً. لسحب الأرباح (بيع USDT): حوّل USDT من منصتك إلى محفظة المنصة وأدخل Hash المعاملة وبيانات مصرفك الليبي لاستلام القيمة بالدينار.',
    is_visible: true,
  },
  faq: {
    slug: 'faq',
    title_ar: 'الأسئلة الشائعة',
    subtitle_ar: 'إجابات وافية حول شحن منصات التداول والمحفظة وتوثيق الحساب',
    body_ar:
      'تتم عمليات شحن محفظة ZarnixPay بالدينار عبر LYPay أو OnePay لتتمكن من شحن أي منصة كريبتو أو فوركس خلال دقائق بدون إعادة رفع الإيصالات في كل مرة. يمكنك اختيار الشحن عبر عنوان المحفظة (المناسب لمنصات الفوركس والكريبتو) أو عبر معرّف الحساب UID.',
    is_visible: true,
  },
  contact: {
    slug: 'contact',
    title_ar: 'اتصل بنا والدعم',
    subtitle_ar: 'فريق الدعم الفني والمراجعة في خدمتك على مدار الساعة',
    body_ar:
      'يمكنك التواصل معنا لمتابعة طلبات شحن حسابات التداول أو سحب الأرباح وتوثيق الحساب عبر الدردشة المباشرة للمسجلين أو قنوات الدعم الرسمية.',
    is_visible: true,
  },
  terms: {
    slug: 'terms',
    title_ar: 'الشروط والأحكام',
    subtitle_ar: 'الضوابط القانونية والتشغيلية وسياسة مكافحة غسل الأموال',
    body_ar:
      'باستخدامك لمنصة ZarnixPay فإنك تقر بموافقتك الكاملة على ضوابط الامتثال ومكافحة غسل الأموال، وتتحمل المسؤولية القانونية الكاملة عن مصدر الأموال وصحة بيانات حساب التداول أو المحفظة المستلمة، مع إخلاء مسؤولية المنصة التام عن أي تصرف غير مشروع.',
    is_visible: true,
  },
  privacy: {
    slug: 'privacy',
    title_ar: 'سياسة الخصوصية',
    subtitle_ar: 'كيف نحمي بياناتك الشخصية ومستندات الهوية والإيصالات',
    body_ar:
      'نلتزم بحماية خصوصية مستخدمينا وتشفير الجلسات وحفظ وثائق التحقق والإيصالات المصرفية في مخازن معزولة لا يصل إليها إلا فريق المراجعة المختص. لا نبيع أو نشارك بياناتك مع أي أطراف تسويقية، وتُستخدم البيانات حصراً للتحقق من الهوية والامتثال وتنفيذ الطلبات.',
    is_visible: true,
  },
  'risk-disclosure': {
    slug: 'risk-disclosure',
    title_ar: 'الإفصاحات والمخاطر',
    subtitle_ar: 'إرشادات السلامة المالية والتحقق من معرّفات الحسابات والشبكات',
    body_ar:
      'شحن حسابات التداول والأصول الرقمية يتطلب الحذر التام عند نسخ معرّف الحساب (UID) أو عنوان المحفظة واختيار الشبكة الصحيحة (BNB Smart Chain BEP20 أو TRON TRC20). التحويلات على البلوكشين غير قابلة للاسترجاع، والمنصة تقدم خدمة تمويل وتنفيذ مباشر ولا تقدم استشارات استثمارية.',
    is_visible: true,
  },
  security: {
    slug: 'security',
    title_ar: 'الأمان والموثوقية',
    subtitle_ar: 'معايير الحماية والتدقيق الصارم في ZarnixPay',
    body_ar:
      'نطبق تحققاً مزدوجاً لرقم الهاتف عبر رمز التحقق الهاتفي، وتوثيق الهوية بالوثائق الرسمية، ومنع تكرار أرقام الحوالات ومعرّفات البلوكشين (TX Hash)، مع سجل تدقيق غير قابل للتعديل ومراجعة بشرية مزدوجة قبل اعتماد أي شحن صادر.',
    is_visible: true,
  },
  rewards: {
    slug: 'rewards',
    title_ar: 'المكافآت والعروض',
    subtitle_ar: 'مزايا الحسابات الموثقة وبرنامج الإحالات والولاء',
    body_ar:
      'يحصل العملاء ذوو الحسابات الموثقة والنشاط المنتظم على أولوية قصوى في سرعة الشحن وحدود تداول أعلى، بالإضافة إلى برنامج الإحالات الذي يمنحك مكافآت مستمرة بالدولار عن كل عملية شحن مؤهلة لأصدقائك.',
    is_visible: true,
  },
};

function buildDefaultSeo(): SeoSetting[] {
  const now = new Date().toISOString();
  const pages: Array<{
    slug: string;
    title: string;
    description: string;
    keywords: string;
    schema_type: string;
  }> = [
    {
      slug: 'home',
      title: 'ZarnixPay — شحن حسابات التداول في الأسواق العالمية',
      description:
        'منصة ZarnixPay لشحن حسابات التداول في منصات العملات الرقمية والفوركس العالمية (Binance, Bybit, XM, Exness) بأسعار محدثة من prices.ly وأمان وموثوقية عالية.',
      keywords: 'ZarnixPay, zarnixpay.ly, شحن حسابات التداول ليبيا, Binance, Bybit, XM, Exness, USDT ليبيا, LYPay, OnePay',
      schema_type: 'WebSite',
    },
    {
      slug: 'about',
      title: 'من نحن — ZarnixPay',
      description:
        'تعرف على منصة ZarnixPay وآلية شحن حسابات التداول العالمية وسحب الأرباح بالدينار الليبي بأمان وشفافية.',
      keywords: 'من نحن, ZarnixPay, شحن حسابات التداول ليبيا',
      schema_type: 'Organization',
    },
    {
      slug: 'how-it-works',
      title: 'آلية شحن حسابات التداول — ZarnixPay',
      description:
        'دليل عملي لخطوات شحن حسابك في Binance وBybit وXM وExness عبر المحفظة أو UID وسحب أرباحك بالدينار الليبي.',
      keywords: 'شحن حسابات التداول, Binance UID, Exness USDT, BEP20, TRC20',
      schema_type: 'WebPage',
    },
    {
      slug: 'faq',
      title: 'الأسئلة الشائعة — ZarnixPay',
      description:
        'أكثر الأسئلة شيوعاً حول شحن منصات التداول، أسعار الصرف، وسائل الدفع LYPay وOnePay، وتوثيق الحساب.',
      keywords: 'أسئلة شائعة ZarnixPay, دعم ZarnixPay',
      schema_type: 'FAQPage',
    },
    {
      slug: 'contact',
      title: 'اتصل بنا والدعم الفني — ZarnixPay',
      description: 'تواصل مع فريق الدعم الفني في ZarnixPay لمتابعة طلبات شحن حسابات التداول والسحب.',
      keywords: 'اتصل بنا ZarnixPay, الدعم الفني ZarnixPay',
      schema_type: 'WebPage',
    },
    {
      slug: 'terms',
      title: 'الشروط والأحكام — ZarnixPay',
      description: 'الشروط والأحكام المنظمة لاستخدام منصة ZarnixPay وسياسة مكافحة غسل الأموال.',
      keywords: 'الشروط والأحكام ZarnixPay',
      schema_type: 'WebPage',
    },
    {
      slug: 'privacy',
      title: 'سياسة الخصوصية — ZarnixPay',
      description: 'سياسة الخصوصية وحماية البيانات الشخصية والمصرفية ومستندات التوثيق في ZarnixPay.',
      keywords: 'سياسة الخصوصية ZarnixPay',
      schema_type: 'WebPage',
    },
    {
      slug: 'risk-disclosure',
      title: 'الإفصاحات والمخاطر — ZarnixPay',
      description: 'تنبيهات المخاطر المالية وإرشادات التحويل عبر شبكتي BEP20 وTRC20 في ZarnixPay.',
      keywords: 'الإفصاحات والمخاطر, أمان التحويل BEP20 TRC20',
      schema_type: 'WebPage',
    },
    {
      slug: 'security',
      title: 'الأمان والموثوقية — ZarnixPay',
      description: 'إجراءات الأمان والتحقق اليدوي وتوثيق الهوية وحماية المعاملات في منصة ZarnixPay.',
      keywords: 'أمان ZarnixPay, موثوقية تداول USDT',
      schema_type: 'WebPage',
    },
    {
      slug: 'rewards',
      title: 'المكافآت والعروض — ZarnixPay',
      description: 'تعرف على العروض والمزايا الحصرية لعملاء منصة ZarnixPay الموثقين.',
      keywords: 'عروض ZarnixPay, مكافآت USDT',
      schema_type: 'WebPage',
    },
  ];

  return pages.map((p) => ({
    id: crypto.randomUUID(),
    page_slug: p.slug,
    title: p.title,
    description: p.description,
    keywords: p.keywords,
    canonical_url: p.slug === 'home' ? '/' : `/${p.slug}`,
    og_title: p.title,
    og_description: p.description,
    og_image_url: '/og-image.png',
    noindex: false,
    schema_type: p.schema_type,
    schema_json: null,
    ga4_measurement_id: process.env.NEXT_PUBLIC_GA4_ID || '',
    gsc_verification_code: process.env.NEXT_PUBLIC_GSC_VERIFICATION || '',
    updated_at: now,
  }));
}

function buildDefaultTemplates(): NotificationTemplate[] {
  const now = new Date().toISOString();
  return [
    {
      id: crypto.randomUUID(),
      key: 'order_created',
      name_ar: 'إنشاء طلب جديد',
      title_template: 'تم استلام طلبك #{order_number}',
      body_template: 'تم تسجيل طلب {order_type} بقيمة {usdt_amount} USDT وهو الآن بانتظار المراجعة.',
      is_enabled: true,
      channel_push: true,
      channel_in_app: true,
      updated_at: now,
    },
    {
      id: crypto.randomUUID(),
      key: 'order_under_review',
      name_ar: 'بدء مراجعة الطلب',
      title_template: 'طلبك #{order_number} قيد المراجعة',
      body_template: 'بدأ المشرف المالي بمراجعة بيانات التحويل لطلبك #{order_number}.',
      is_enabled: true,
      channel_push: true,
      channel_in_app: true,
      updated_at: now,
    },
    {
      id: crypto.randomUUID(),
      key: 'order_needs_edit',
      name_ar: 'طلب تعديل بيانات',
      title_template: 'مطلوب تعديل بيانات الطلب #{order_number}',
      body_template: 'يرجى مراجعة ملاحظات المشرف وتحديث بيانات الطلب #{order_number}: {note}',
      is_enabled: true,
      channel_push: true,
      channel_in_app: true,
      updated_at: now,
    },
    {
      id: crypto.randomUUID(),
      key: 'order_approved',
      name_ar: 'اعتماد الطلب',
      title_template: 'تم اعتماد الطلب #{order_number}',
      body_template: 'تمت مطابقة التحويل بنجاح وجارٍ تنفيذ التحويل الصادر لطلبك #{order_number}.',
      is_enabled: true,
      channel_push: true,
      channel_in_app: true,
      updated_at: now,
    },
    {
      id: crypto.randomUUID(),
      key: 'order_completed',
      name_ar: 'اكتمال الطلب',
      title_template: 'اكتمل طلبك #{order_number} بنجاح',
      body_template: 'تم تنفيذ طلب {order_type} بمبلغ {usdt_amount} USDT بنجاح. يمكنك الاطلاع على الإثبات.',
      is_enabled: true,
      channel_push: true,
      channel_in_app: true,
      updated_at: now,
    },
    {
      id: crypto.randomUUID(),
      key: 'order_rejected',
      name_ar: 'رفض الطلب',
      title_template: 'تم رفض الطلب #{order_number}',
      body_template: 'تعذر اعتماد الطلب #{order_number}. السبب: {note}',
      is_enabled: true,
      channel_push: true,
      channel_in_app: true,
      updated_at: now,
    },
    {
      id: crypto.randomUUID(),
      key: 'rate_updated',
      name_ar: 'تنبيه تحديث الأسعار',
      title_template: 'تحديث أسعار USDT في ZarnixPay',
      body_template: 'سعر الشراء الحالي {buy_rate} د.ل وسعر البيع {sell_rate} د.ل.',
      is_enabled: true,
      channel_push: true,
      channel_in_app: true,
      updated_at: now,
    },
    {
      id: crypto.randomUUID(),
      key: 'admin_new_order',
      name_ar: 'تنبيه إداري لطلب جديد',
      title_template: 'طلب {order_type} جديد #{order_number}',
      body_template: 'وصل طلب جديد بقيمة {usdt_amount} USDT ({lyd_amount} د.ل) بانتظار المراجعة.',
      is_enabled: true,
      channel_push: true,
      channel_in_app: true,
      updated_at: now,
    },
  ];
}

function createInitialNetworkStore(): NetworkStoreState {
  const now = new Date().toISOString();
  return {
    version: 1,
    settings: {
      bep20_enabled: true,
      trc20_enabled: true,
      default_network: 'BEP20',
      updated_at: now,
    },
    bep20_wallets: [],
    updatedAt: now,
  };
}

function normalizeNetworkStore(raw?: Partial<NetworkStoreState> | null): NetworkStoreState {
  const base = createInitialNetworkStore();
  if (!raw || typeof raw !== 'object') return base;
  const rawSettings = (raw.settings || {}) as Partial<NetworkControlSettings>;
  const defaultNetwork: CryptoNetwork = rawSettings.default_network === 'TRC20' ? 'TRC20' : 'BEP20';
  const rawWallets = Array.isArray(raw.bep20_wallets) ? raw.bep20_wallets : [];
  const bep20Wallets: PlatformWallet[] = rawWallets
    .filter((w) => w && typeof w.id === 'string' && typeof w.address === 'string')
    .map((w) => ({
      id: w.id,
      label: w.label || 'محفظة BNB Smart Chain (BEP20)',
      network: 'BEP20',
      address: w.address,
      qr_code_url: w.qr_code_url || null,
      is_active: Boolean(w.is_active),
      created_at: w.created_at || base.updatedAt,
      updated_at: w.updated_at || base.updatedAt,
    }));

  return {
    version: 1,
    settings: {
      bep20_enabled: rawSettings.bep20_enabled !== undefined ? Boolean(rawSettings.bep20_enabled) : true,
      trc20_enabled: rawSettings.trc20_enabled !== undefined ? Boolean(rawSettings.trc20_enabled) : true,
      default_network: defaultNetwork,
      updated_at: rawSettings.updated_at || base.settings.updated_at,
    },
    bep20_wallets: bep20Wallets,
    updatedAt: raw.updatedAt || base.updatedAt,
  };
}

function createInitialReferralStore(): ReferralStore {
  const now = new Date().toISOString();
  return {
    version: 1,
    settings: {
      id: 'default',
      is_enabled: true,
      require_kyc_verified: true,
      auto_approve_rewards: false,
      reward_cents: 10,
      qualifying_usdt: 25,
      min_withdrawal_cents: 500,
      max_reward_per_user_cents: null,
      updated_by: null,
      updated_at: now,
    },
    codes: [],
    attributions: [],
    rewards: [],
    ledger: [],
    audit_logs: [],
    updatedAt: now,
  };
}

function normalizeReferralStore(raw?: Partial<ReferralStore> | null): ReferralStore {
  const base = createInitialReferralStore();
  if (!raw || typeof raw !== 'object') return base;
  const s = raw.settings;
  return {
    version: 1,
    settings: {
      id: 'default',
      is_enabled: s?.is_enabled !== undefined ? Boolean(s.is_enabled) : base.settings.is_enabled,
      require_kyc_verified:
        s?.require_kyc_verified !== undefined
          ? Boolean(s.require_kyc_verified)
          : base.settings.require_kyc_verified,
      auto_approve_rewards:
        s?.auto_approve_rewards !== undefined
          ? Boolean(s.auto_approve_rewards)
          : base.settings.auto_approve_rewards,
      reward_cents:
        Number.isFinite(Number(s?.reward_cents)) && Number(s?.reward_cents) >= 0
          ? Math.trunc(Number(s?.reward_cents))
          : base.settings.reward_cents,
      qualifying_usdt:
        Number.isFinite(Number(s?.qualifying_usdt)) && Number(s?.qualifying_usdt) > 0
          ? Number(s?.qualifying_usdt)
          : base.settings.qualifying_usdt,
      min_withdrawal_cents:
        Number.isFinite(Number(s?.min_withdrawal_cents)) && Number(s?.min_withdrawal_cents) >= 0
          ? Math.trunc(Number(s?.min_withdrawal_cents))
          : base.settings.min_withdrawal_cents,
      max_reward_per_user_cents:
        s?.max_reward_per_user_cents === null || s?.max_reward_per_user_cents === undefined
          ? null
          : Math.max(0, Math.trunc(Number(s.max_reward_per_user_cents))),
      updated_by: s?.updated_by || null,
      updated_at: s?.updated_at || base.settings.updated_at,
    },
    codes: Array.isArray(raw.codes) ? [...raw.codes] : [],
    attributions: Array.isArray(raw.attributions) ? [...raw.attributions] : [],
    rewards: Array.isArray(raw.rewards) ? [...raw.rewards] : [],
    ledger: Array.isArray(raw.ledger) ? [...raw.ledger] : [],
    audit_logs: Array.isArray(raw.audit_logs) ? [...raw.audit_logs] : [],
    updatedAt: raw.updatedAt || base.updatedAt,
  };
}

function createInitialStore(): LocalStore {
  const now = new Date().toISOString();
  return {
    users: [],
    otp_sessions: [],
    user_sessions: [],
    admin_roles: defaultAdminRoles(),
    admin_staff: [],
    admin_sessions: [],
    exchange_rates: {
      id: 'default',
      source: 'prices_ly',
      base_usd_lyd: 11.4,
      buy_margin: 0.25,
      sell_margin: -0.25,
      buy_rate: 11.65,
      sell_rate: 11.15,
      auto_update_enabled: true,
      buy_enabled: true,
      sell_enabled: true,
      min_order_usdt: 10,
      max_order_usdt: 25000,
      unverified_daily_limit_usdt: 100,
      verified_daily_limit_usdt: 1000,
      last_fetched_at: '1970-01-01T00:00:00.000Z',
      updated_by: null,
      updated_at: now,
    },
    payment_accounts: [
      {
        id: crypto.randomUUID(),
        method: 'lypay',
        bank_name: 'خدمة LYPay - مصرف الجمهورية / التجاري',
        account_holder: 'شركة ZarnixPay للخدمات المالية',
        account_number: '001102003004005',
        iban: 'LY89002001102003004005001',
        phone_or_id: '218910000100',
        instructions: 'يرجى كتابة رقم الطلب في خانة الملاحظات وعدم إرسال مبالغ من حسابات غير مطابقة لاسم المحوّل.',
        is_active: true,
        display_order: 1,
        created_at: now,
        updated_at: now,
      },
      {
        id: crypto.randomUUID(),
        method: 'onepay',
        bank_name: 'خدمة OnePay - مصرف التجارة والتنمية / الأمان',
        account_holder: 'شركة ZarnixPay للخدمات المالية',
        account_number: '22004400660088',
        iban: 'LY44010022004400660088002',
        phone_or_id: '218920000200',
        instructions: 'أرفق لقطة شاشة واضحة لإيصال OnePay تحتوي على الرقم المرجعي وتاريخ العملية.',
        is_active: true,
        display_order: 2,
        created_at: now,
        updated_at: now,
      },
    ],
    platform_wallets: [
      {
        id: crypto.randomUUID(),
        label: 'محفظة الاستقبال الرئيسية (TRON TRC20)',
        network: 'TRC20',
        address: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
        qr_code_url: null,
        is_active: true,
        created_at: now,
        updated_at: now,
      },
    ],
    orders: [],
    order_status_history: [],
    financial_ledger: [],
    notifications: [],
    notification_templates: buildDefaultTemplates(),
    user_notification_preferences: [],
    push_subscriptions: [],
    site_content: {
      id: 'default',
      logo_url: '/images/brand-icon.png',
      app_name_ar: 'ZarnixPay',
      app_name_en: 'ZarnixPay',
      tagline_ar: 'شحن حسابات التداول في الأسواق العالمية',
      icon_192_url: '/pwa-192x192.png',
      icon_512_url: '/pwa-512x512.png',
      icon_maskable_url: '/pwa-maskable-512x512.png',
      apple_touch_icon_url: '/apple-touch-icon.png',
      promo_banner_title: 'اشحن حساب تداولك',
      promo_banner_subtitle: 'وابدأ فرصتك في الأسواق العالمية',
      promo_banner_image_url: '/images/promo-banner.jpg',
      primary_color: '#F5B731',
      accent_color: '#10F5A6',
      support_phone: '+218 91 000 0000',
      support_whatsapp: 'https://wa.me/218910000000',
      support_email: 'support@zarnixpay.ly',
      telegram_url: 'https://t.me/zarnixpay',
      facebook_url: 'https://facebook.com/zarnixpay',
      maintenance_mode: false,
      maintenance_message: 'المنصة تحت الصيانة المجدولة حالياً، سنعود قريباً.',
      public_pages_json: DEFAULT_PUBLIC_PAGES,
      updated_at: now,
    },
    seo_settings: buildDefaultSeo(),
    admin_audit_logs: [],
    support_messages: [],
    trusted_devices: [],
    user_passkeys: [],
    webauthn_challenges: [],
    admin_credential_hash: null,
    vapid_keys: null,
    linked_admin_push: {},
    site_analytics: createInitialSiteAnalyticsStore(),
    wallet_state: createInitialWalletStore(),
    network_state: createInitialNetworkStore(),
    trading_platforms_state: createInitialTradingPlatformStore(),
    referral_state: createInitialReferralStore(),
  };
}

const globalForStore = globalThis as unknown as { __tlLocalStore?: LocalStore };

function readLocalStore(): LocalStore {
  if (globalForStore.__tlLocalStore) {
    return globalForStore.__tlLocalStore;
  }
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as LocalStore;
      globalForStore.__tlLocalStore = parsed;
      return parsed;
    }
  } catch {
    // Recreate clean store if corrupted
  }
  const initial = createInitialStore();
  writeLocalStore(initial);
  return initial;
}

function writeLocalStore(store: LocalStore): void {
  globalForStore.__tlLocalStore = store;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Fallback to in-memory only if filesystem is read-only
  }
}

export async function ensureWalletQr(wallet: PlatformWallet): Promise<PlatformWallet> {
  if (wallet.qr_code_url) return wallet;
  try {
    const dataUrl = await QRCode.toDataURL(wallet.address, {
      width: 320,
      margin: 2,
      color: { dark: '#050B18', light: '#FFFFFF' },
    });
    return { ...wallet, qr_code_url: dataUrl };
  } catch {
    return wallet;
  }
}

// ============================================================================
// Unified Database Operations (Supabase PostgreSQL Primary + Local Store Fallback)
// ============================================================================

export const db = {
  // --- System / Admin Bootstrap ---
  async getAdminCredentialHash(): Promise<string | null> {
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const pages = (data?.public_pages_json || {}) as Record<string, unknown>;
      return (pages.__admin_credential_hash as string) || null;
    }
    return readLocalStore().admin_credential_hash;
  },

  async setAdminCredentialHash(hash: string): Promise<void> {
    if (isSupabaseConfigured()) {
      await this.getSiteContent();
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const pages = {
        ...DEFAULT_PUBLIC_PAGES,
        ...((data?.public_pages_json || {}) as Record<string, unknown>),
        __admin_credential_hash: hash,
      };
      await sb
        .from('site_content')
        .update({ public_pages_json: pages, updated_at: new Date().toISOString() })
        .eq('id', 'default');
      return;
    }
    const store = readLocalStore();
    store.admin_credential_hash = hash;
    writeLocalStore(store);
  },

  async getVapidKeysFromStore(): Promise<{ publicKey: string; privateKey: string } | null> {
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const pages = (data?.public_pages_json || {}) as Record<string, unknown>;
      return (pages.__vapid_keys as { publicKey: string; privateKey: string }) || null;
    }
    return readLocalStore().vapid_keys;
  },

  async saveVapidKeysToStore(keys: { publicKey: string; privateKey: string }): Promise<void> {
    if (isSupabaseConfigured()) {
      await this.getSiteContent();
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const pages = {
        ...DEFAULT_PUBLIC_PAGES,
        ...((data?.public_pages_json || {}) as Record<string, unknown>),
        __vapid_keys: keys,
      };
      await sb
        .from('site_content')
        .update({ public_pages_json: pages, updated_at: new Date().toISOString() })
        .eq('id', 'default');
      return;
    }
    const store = readLocalStore();
    store.vapid_keys = keys;
    writeLocalStore(store);
  },

  async getLinkedAdminPushMap(): Promise<LinkedAdminPushMap> {
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const pages = (data?.public_pages_json || {}) as Record<string, unknown>;
      const raw = pages.__linked_admin_push;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        return raw as LinkedAdminPushMap;
      }
      return {};
    }
    return readLocalStore().linked_admin_push || {};
  },

  async saveLinkedAdminPushMap(map: LinkedAdminPushMap): Promise<void> {
    if (isSupabaseConfigured()) {
      await this.getSiteContent();
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const pages = {
        ...DEFAULT_PUBLIC_PAGES,
        ...((data?.public_pages_json || {}) as Record<string, unknown>),
        __linked_admin_push: map,
      };
      await sb
        .from('site_content')
        .update({ public_pages_json: pages, updated_at: new Date().toISOString() })
        .eq('id', 'default');
      return;
    }
    const store = readLocalStore();
    store.linked_admin_push = map;
    writeLocalStore(store);
  },

  // --- Users & Auth ---
  async getUserById(id: string): Promise<User | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!.from('users').select('*').eq('id', id).maybeSingle();
      return data as User | null;
    }
    return readLocalStore().users.find((u) => u.id === id) || null;
  },

  async getUserByPhone(phone: string): Promise<User | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!.from('users').select('*').eq('phone', phone).maybeSingle();
      return data as User | null;
    }
    return readLocalStore().users.find((u) => u.phone === phone) || null;
  },

  async listUsers(searchPhone?: string): Promise<User[]> {
    if (isSupabaseConfigured()) {
      let query = getSupabaseAdmin()!.from('users').select('*').order('created_at', { ascending: false });
      if (searchPhone) {
        query = query.ilike('phone', `%${searchPhone}%`);
      }
      const { data } = await query;
      return (data || []) as User[];
    }
    const users = [...readLocalStore().users].sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (searchPhone) {
      return users.filter((u) => u.phone.includes(searchPhone) || u.full_name.includes(searchPhone));
    }
    return users;
  },

  async listNotifiableAdminIds(): Promise<string[]> {
    const ids = new Set<string>([SUPER_ADMIN_ACTOR_ID]);
    const staffList = await this.listAdminStaff();
    for (const s of staffList) {
      if (
        s.is_active &&
        (s.permissions_json.includes('orders') ||
          s.permissions_json.includes('support') ||
          s.permissions_json.includes('users'))
      ) {
        ids.add(s.id);
      }
    }
    return Array.from(ids);
  },

  async upsertUserByPhone(phone: string, defaults?: Partial<User>): Promise<User> {
    const existing = await this.getUserByPhone(phone);
    const now = new Date().toISOString();
    if (existing) return existing;
    const newUser: User = {
      id: crypto.randomUUID(),
      phone,
      full_name: defaults?.full_name || 'عميل ZarnixPay',
      first_name: defaults?.first_name || null,
      last_name: defaults?.last_name || null,
      city_area: defaults?.city_area || null,
      passport_image_url: defaults?.passport_image_url || null,
      birth_cert_image_url: defaults?.birth_cert_image_url || null,
      kyc_note: defaults?.kyc_note || null,
      terms_accepted_at: defaults?.terms_accepted_at || null,
      onboarding_completed: defaults?.onboarding_completed ?? false,
      last_active_at: now,
      email: defaults?.email || null,
      avatar_url: defaults?.avatar_url || null,
      kyc_status: defaults?.kyc_status || 'unverified',
      role: 'user',
      is_banned: false,
      ban_reason: null,
      total_volume_usdt: 0,
      created_at: now,
      updated_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!.from('users').insert(newUser).select().single();
      if (error) throw new Error(error.message);
      await getSupabaseAdmin()!
        .from('user_notification_preferences')
        .upsert({
          user_id: newUser.id,
          order_updates: true,
          rate_alerts: true,
          promotions: true,
          admin_alerts: true,
          web_push_enabled: false,
          updated_at: now,
        });
      return data as User;
    }
    const store = readLocalStore();
    store.users.push(newUser);
    store.user_notification_preferences.push({
      user_id: newUser.id,
      order_updates: true,
      rate_alerts: true,
      promotions: true,
      admin_alerts: true,
      web_push_enabled: false,
      updated_at: now,
    });
    writeLocalStore(store);
    return newUser;
  },

  async updateUser(
    id: string,
    patch: Partial<
      Pick<
        User,
        | 'full_name'
        | 'first_name'
        | 'last_name'
        | 'city_area'
        | 'passport_image_url'
        | 'birth_cert_image_url'
        | 'kyc_note'
        | 'terms_accepted_at'
        | 'onboarding_completed'
        | 'last_active_at'
        | 'email'
        | 'avatar_url'
        | 'kyc_status'
        | 'role'
        | 'is_banned'
        | 'ban_reason'
        | 'total_volume_usdt'
      >
    >
  ): Promise<User | null> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('users')
        .update({ ...patch, updated_at: now })
        .eq('id', id)
        .select()
        .maybeSingle();
      return data as User | null;
    }
    const store = readLocalStore();
    const idx = store.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    store.users[idx] = { ...store.users[idx], ...patch, updated_at: now };
    writeLocalStore(store);
    return store.users[idx];
  },

  // --- OTP Sessions ---
  async createOtpSession(session: Omit<OtpSession, 'id' | 'created_at' | 'attempts' | 'verified_at'>): Promise<OtpSession> {
    const record: OtpSession = {
      id: crypto.randomUUID(),
      ...session,
      attempts: 0,
      verified_at: null,
      created_at: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!.from('otp_sessions').insert(record).select().single();
      if (error) throw new Error(error.message);
      return data as OtpSession;
    }
    const store = readLocalStore();
    store.otp_sessions.push(record);
    // Prune older OTP sessions
    if (store.otp_sessions.length > 500) {
      store.otp_sessions = store.otp_sessions.slice(-200);
    }
    writeLocalStore(store);
    return record;
  },

  async getLatestOtpSession(phone: string): Promise<OtpSession | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('otp_sessions')
        .select('*')
        .eq('phone', phone)
        .is('verified_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      return data as OtpSession | null;
    }
    const matches = readLocalStore()
      .otp_sessions.filter((s) => s.phone === phone && !s.verified_at)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return matches[0] || null;
  },

  async updateOtpSession(id: string, patch: Partial<Pick<OtpSession, 'attempts' | 'verified_at'>>): Promise<void> {
    if (isSupabaseConfigured()) {
      await getSupabaseAdmin()!.from('otp_sessions').update(patch).eq('id', id);
      return;
    }
    const store = readLocalStore();
    const idx = store.otp_sessions.findIndex((s) => s.id === id);
    if (idx !== -1) {
      store.otp_sessions[idx] = { ...store.otp_sessions[idx], ...patch };
      writeLocalStore(store);
    }
  },

  // --- User Sessions & Device Binding ---
  async createUserSession(
    session: Omit<UserSession, 'id' | 'created_at' | 'revoked_at' | 'last_active_at'>
  ): Promise<UserSession> {
    const now = new Date().toISOString();
    const record: UserSession = {
      id: crypto.randomUUID(),
      user_id: session.user_id,
      device_id: session.device_id || null,
      token_hash: session.token_hash,
      user_agent: session.user_agent,
      ip_address: session.ip_address,
      expires_at: session.expires_at,
      last_active_at: now,
      revoked_at: null,
      created_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!.from('user_sessions').insert(record).select().single();
      if (error) throw new Error(error.message);
      return data as UserSession;
    }
    const store = readLocalStore();
    store.user_sessions.push(record);
    writeLocalStore(store);
    return record;
  },

  async getUserSessionByTokenHash(tokenHash: string): Promise<UserSession | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('user_sessions')
        .select('*')
        .eq('token_hash', tokenHash)
        .is('revoked_at', null)
        .maybeSingle();
      return data as UserSession | null;
    }
    return (
      readLocalStore().user_sessions.find((s) => s.token_hash === tokenHash && !s.revoked_at) || null
    );
  },

  async attachDeviceToSession(sessionId: string, deviceId: string): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      await getSupabaseAdmin()!
        .from('user_sessions')
        .update({ device_id: deviceId, last_active_at: now })
        .eq('id', sessionId);
      return;
    }
    const store = readLocalStore();
    const idx = store.user_sessions.findIndex((s) => s.id === sessionId);
    if (idx !== -1) {
      store.user_sessions[idx].device_id = deviceId;
      store.user_sessions[idx].last_active_at = now;
      writeLocalStore(store);
    }
  },

  async listActiveUserSessions(userId: string): Promise<UserSession[]> {
    const nowIso = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('user_sessions')
        .select('*')
        .eq('user_id', userId)
        .is('revoked_at', null)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false });
      return (data || []) as UserSession[];
    }
    const nowMs = Date.now();
    return readLocalStore().user_sessions.filter(
      (s) =>
        s.user_id === userId &&
        !s.revoked_at &&
        new Date(s.expires_at).getTime() > nowMs
    );
  },

  async extendUserSession(
    sessionId: string,
    userId: string,
    newExpiresAt: string,
    deviceId?: string | null
  ): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      await getSupabaseAdmin()!
        .from('user_sessions')
        .update({ expires_at: newExpiresAt, last_active_at: now })
        .eq('id', sessionId);
      await getSupabaseAdmin()!.from('users').update({ last_active_at: now }).eq('id', userId);
      if (deviceId) {
        await getSupabaseAdmin()!
          .from('trusted_devices')
          .update({ last_active_at: now })
          .eq('id', deviceId)
          .is('revoked_at', null);
      }
      return;
    }
    const store = readLocalStore();
    const sIdx = store.user_sessions.findIndex((s) => s.id === sessionId);
    if (sIdx !== -1) {
      store.user_sessions[sIdx].expires_at = newExpiresAt;
      store.user_sessions[sIdx].last_active_at = now;
    }
    const uIdx = store.users.findIndex((u) => u.id === userId);
    if (uIdx !== -1) store.users[uIdx].last_active_at = now;
    if (deviceId && store.trusted_devices) {
      const dIdx = store.trusted_devices.findIndex((d) => d.id === deviceId && !d.revoked_at);
      if (dIdx !== -1) store.trusted_devices[dIdx].last_active_at = now;
    }
    writeLocalStore(store);
  },

  async revokeUserSession(tokenHash: string): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      await getSupabaseAdmin()!.from('user_sessions').update({ revoked_at: now }).eq('token_hash', tokenHash);
      return;
    }
    const store = readLocalStore();
    const idx = store.user_sessions.findIndex((s) => s.token_hash === tokenHash);
    if (idx !== -1) {
      store.user_sessions[idx].revoked_at = now;
      writeLocalStore(store);
    }
  },

  async revokeAllUserSessions(userId: string): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      await getSupabaseAdmin()!
        .from('user_sessions')
        .update({ revoked_at: now })
        .eq('user_id', userId)
        .is('revoked_at', null);
      return;
    }
    const store = readLocalStore();
    store.user_sessions = store.user_sessions.map((s) =>
      s.user_id === userId && !s.revoked_at ? { ...s, revoked_at: now } : s
    );
    writeLocalStore(store);
  },

  // --- Trusted Devices ---
  async countActiveTrustedDevices(userId: string): Promise<number> {
    if (isSupabaseConfigured()) {
      const { count } = await getSupabaseAdmin()!
        .from('trusted_devices')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('revoked_at', null);
      return count || 0;
    }
    return (readLocalStore().trusted_devices || []).filter(
      (d) => d.user_id === userId && !d.revoked_at
    ).length;
  },

  async getTrustedDeviceById(deviceId: string): Promise<TrustedDevice | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('trusted_devices')
        .select('*')
        .eq('id', deviceId)
        .maybeSingle();
      return data as TrustedDevice | null;
    }
    return (readLocalStore().trusted_devices || []).find((d) => d.id === deviceId) || null;
  },

  async findTrustedDeviceByTokenHash(
    userId: string,
    deviceTokenHash: string
  ): Promise<TrustedDevice | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('trusted_devices')
        .select('*')
        .eq('user_id', userId)
        .eq('device_token_hash', deviceTokenHash)
        .is('revoked_at', null)
        .maybeSingle();
      return data as TrustedDevice | null;
    }
    return (
      (readLocalStore().trusted_devices || []).find(
        (d) =>
          d.user_id === userId &&
          d.device_token_hash === deviceTokenHash &&
          !d.revoked_at
      ) || null
    );
  },

  async listUserTrustedDevices(userId: string): Promise<TrustedDevice[]> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('trusted_devices')
        .select('*')
        .eq('user_id', userId)
        .is('revoked_at', null)
        .order('last_active_at', { ascending: false });
      return (data || []) as TrustedDevice[];
    }
    return [...(readLocalStore().trusted_devices || [])]
      .filter((d) => d.user_id === userId && !d.revoked_at)
      .sort((a, b) => b.last_active_at.localeCompare(a.last_active_at));
  },

  async createTrustedDevice(input: {
    user_id: string;
    device_token_hash: string;
    device_name: string;
    device_type: TrustedDeviceType;
    browser: string;
    os: string;
    user_agent: string | null;
    ip_address: string | null;
  }): Promise<TrustedDevice> {
    const now = new Date().toISOString();
    const record: TrustedDevice = {
      id: crypto.randomUUID(),
      user_id: input.user_id,
      device_token_hash: input.device_token_hash,
      device_name: input.device_name,
      device_type: input.device_type,
      browser: input.browser,
      os: input.os,
      user_agent: input.user_agent,
      ip_address: input.ip_address,
      is_trusted: true,
      last_active_at: now,
      revoked_at: null,
      created_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('trusted_devices')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as TrustedDevice;
    }
    const store = readLocalStore();
    if (!store.trusted_devices) store.trusted_devices = [];
    store.trusted_devices.push(record);
    writeLocalStore(store);
    return record;
  },

  async touchTrustedDevice(
    deviceId: string,
    patch: Partial<
      Pick<TrustedDevice, 'device_name' | 'device_type' | 'browser' | 'os' | 'user_agent' | 'ip_address' | 'is_trusted'>
    >
  ): Promise<TrustedDevice | null> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('trusted_devices')
        .update({ ...patch, last_active_at: now })
        .eq('id', deviceId)
        .is('revoked_at', null)
        .select()
        .maybeSingle();
      return data as TrustedDevice | null;
    }
    const store = readLocalStore();
    if (!store.trusted_devices) return null;
    const idx = store.trusted_devices.findIndex((d) => d.id === deviceId && !d.revoked_at);
    if (idx === -1) return null;
    store.trusted_devices[idx] = {
      ...store.trusted_devices[idx],
      ...patch,
      last_active_at: now,
    };
    writeLocalStore(store);
    return store.trusted_devices[idx];
  },

  async revokeDeviceSessionsOnly(userId: string, deviceId: string): Promise<number> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('user_sessions')
        .update({ revoked_at: now })
        .eq('user_id', userId)
        .eq('device_id', deviceId)
        .is('revoked_at', null)
        .select('id');
      return (data || []).length;
    }
    const store = readLocalStore();
    let count = 0;
    store.user_sessions = store.user_sessions.map((s) => {
      if (s.user_id === userId && s.device_id === deviceId && !s.revoked_at) {
        count += 1;
        return { ...s, revoked_at: now };
      }
      return s;
    });
    writeLocalStore(store);
    return count;
  },

  async revokeAndRemoveTrustedDevice(userId: string, deviceId: string): Promise<{
    deviceFound: boolean;
    revokedSessionsCount: number;
  }> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data: revokedSessions } = await sb
        .from('user_sessions')
        .update({ revoked_at: now })
        .eq('user_id', userId)
        .eq('device_id', deviceId)
        .is('revoked_at', null)
        .select('id');

      const { data: revokedDevices } = await sb
        .from('trusted_devices')
        .update({ revoked_at: now, is_trusted: false })
        .eq('id', deviceId)
        .eq('user_id', userId)
        .is('revoked_at', null)
        .select('id');

      return {
        deviceFound: Boolean(revokedDevices && revokedDevices.length > 0),
        revokedSessionsCount: (revokedSessions || []).length,
      };
    }

    const store = readLocalStore();
    let revokedSessionsCount = 0;
    store.user_sessions = store.user_sessions.map((s) => {
      if (s.user_id === userId && s.device_id === deviceId && !s.revoked_at) {
        revokedSessionsCount += 1;
        return { ...s, revoked_at: now };
      }
      return s;
    });

    let deviceFound = false;
    store.trusted_devices = (store.trusted_devices || []).map((d) => {
      if (d.id === deviceId && d.user_id === userId && !d.revoked_at) {
        deviceFound = true;
        return { ...d, revoked_at: now, is_trusted: false };
      }
      return d;
    });
    writeLocalStore(store);
    return { deviceFound, revokedSessionsCount };
  },

  // --- WebAuthn Passkeys & Challenges ---
  async createWebAuthnChallenge(input: {
    challenge: string;
    user_id: string | null;
    purpose: 'register' | 'authenticate';
    rp_id: string;
    expires_at: string;
  }): Promise<WebAuthnChallenge> {
    const record: WebAuthnChallenge = {
      id: crypto.randomUUID(),
      challenge: input.challenge,
      user_id: input.user_id,
      purpose: input.purpose,
      rp_id: input.rp_id,
      expires_at: input.expires_at,
      used_at: null,
      created_at: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('webauthn_challenges')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as WebAuthnChallenge;
    }
    const store = readLocalStore();
    if (!store.webauthn_challenges) store.webauthn_challenges = [];
    store.webauthn_challenges.push(record);
    if (store.webauthn_challenges.length > 500) {
      store.webauthn_challenges = store.webauthn_challenges.slice(-200);
    }
    writeLocalStore(store);
    return record;
  },

  async consumeWebAuthnChallenge(
    challenge: string,
    purpose: 'register' | 'authenticate',
    expectedUserId?: string | null
  ): Promise<WebAuthnChallenge | null> {
    const now = new Date();
    const nowIso = now.toISOString();
    if (isSupabaseConfigured()) {
      let query = getSupabaseAdmin()!
        .from('webauthn_challenges')
        .update({ used_at: nowIso })
        .eq('challenge', challenge)
        .eq('purpose', purpose)
        .is('used_at', null)
        .gt('expires_at', nowIso);

      if (expectedUserId) {
        query = query.eq('user_id', expectedUserId);
      }

      const { data } = await query.select().maybeSingle();
      return data as WebAuthnChallenge | null;
    }
    const store = readLocalStore();
    if (!store.webauthn_challenges) return null;
    const idx = store.webauthn_challenges.findIndex(
      (c) =>
        c.challenge === challenge &&
        c.purpose === purpose &&
        !c.used_at &&
        new Date(c.expires_at).getTime() > now.getTime() &&
        (!expectedUserId || c.user_id === expectedUserId)
    );
    if (idx === -1) return null;
    store.webauthn_challenges[idx] = {
      ...store.webauthn_challenges[idx],
      used_at: nowIso,
    };
    const consumed = store.webauthn_challenges[idx];
    writeLocalStore(store);
    return consumed;
  },

  async listUserPasskeys(userId: string): Promise<UserPasskey[]> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('user_passkeys')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      return (data || []) as UserPasskey[];
    }
    return [...(readLocalStore().user_passkeys || [])]
      .filter((p) => p.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async getUserPasskeyByCredentialId(credentialId: string): Promise<UserPasskey | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('user_passkeys')
        .select('*')
        .eq('credential_id', credentialId)
        .maybeSingle();
      return data as UserPasskey | null;
    }
    return (
      (readLocalStore().user_passkeys || []).find((p) => p.credential_id === credentialId) || null
    );
  },

  async createUserPasskey(input: {
    user_id: string;
    credential_id: string;
    public_key: string;
    counter: number;
    device_type: 'singleDevice' | 'multiDevice';
    backed_up: boolean;
    transports: string[];
    aaguid: string | null;
    friendly_name: string;
    rp_id: string;
  }): Promise<UserPasskey> {
    const now = new Date().toISOString();
    const record: UserPasskey = {
      id: crypto.randomUUID(),
      user_id: input.user_id,
      credential_id: input.credential_id,
      public_key: input.public_key,
      counter: input.counter,
      device_type: input.device_type,
      backed_up: input.backed_up,
      transports: input.transports,
      aaguid: input.aaguid,
      friendly_name: input.friendly_name,
      rp_id: input.rp_id,
      last_used_at: null,
      created_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('user_passkeys')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as UserPasskey;
    }
    const store = readLocalStore();
    if (!store.user_passkeys) store.user_passkeys = [];
    store.user_passkeys.push(record);
    writeLocalStore(store);
    return record;
  },

  async updateUserPasskeyUsage(passkeyId: string, counter: number): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      await getSupabaseAdmin()!
        .from('user_passkeys')
        .update({ counter, last_used_at: now })
        .eq('id', passkeyId);
      return;
    }
    const store = readLocalStore();
    if (!store.user_passkeys) return;
    const idx = store.user_passkeys.findIndex((p) => p.id === passkeyId);
    if (idx !== -1) {
      store.user_passkeys[idx].counter = counter;
      store.user_passkeys[idx].last_used_at = now;
      writeLocalStore(store);
    }
  },

  async deleteUserPasskey(userId: string, passkeyId: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('user_passkeys')
        .delete()
        .eq('id', passkeyId)
        .eq('user_id', userId)
        .select('id');
      return Boolean(data && data.length > 0);
    }
    const store = readLocalStore();
    const before = (store.user_passkeys || []).length;
    store.user_passkeys = (store.user_passkeys || []).filter(
      (p) => !(p.id === passkeyId && p.user_id === userId)
    );
    const deleted = store.user_passkeys.length < before;
    if (deleted) writeLocalStore(store);
    return deleted;
  },

  async hasOrderMatchingFile(userId: string, fileUrl: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('orders')
        .select('id')
        .eq('user_id', userId)
        .or(`receipt_url.eq.${fileUrl},outbound_proof_url.eq.${fileUrl}`)
        .limit(1);
      if (data && data.length > 0) return true;
      const walletStore = await this.getWalletStore();
      return walletStore.topups.some(
        (t) => t.user_id === userId && t.receipt_url === fileUrl
      );
    }
    const local = readLocalStore();
    if (
      local.orders.some(
        (o) => o.user_id === userId && (o.receipt_url === fileUrl || o.outbound_proof_url === fileUrl)
      )
    ) {
      return true;
    }
    return Boolean(
      local.wallet_state?.topups?.some((t) => t.user_id === userId && t.receipt_url === fileUrl)
    );
  },

  // --- Exchange Rates ---
  async getExchangeRates(): Promise<ExchangeRates> {
    const normalizeRates = (raw: ExchangeRates): ExchangeRates => ({
      ...raw,
      unverified_daily_limit_usdt: Number(raw.unverified_daily_limit_usdt ?? 100) || 100,
      verified_daily_limit_usdt: Number(raw.verified_daily_limit_usdt ?? 1000) || 1000,
    });
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data } = await sb.from('exchange_rates').select('*').eq('id', 'default').maybeSingle();
      if (data) return normalizeRates(data as ExchangeRates);
      const defaults = createInitialStore().exchange_rates;
      const { error } = await sb.from('exchange_rates').upsert(defaults);
      if (error && /unverified_daily_limit_usdt|verified_daily_limit_usdt|column/i.test(error.message)) {
        const legacyDefaults = { ...defaults } as Record<string, unknown>;
        delete legacyDefaults.unverified_daily_limit_usdt;
        delete legacyDefaults.verified_daily_limit_usdt;
        await sb.from('exchange_rates').upsert(legacyDefaults);
      }
      return defaults;
    }
    return normalizeRates(readLocalStore().exchange_rates);
  },

  async updateExchangeRates(patch: Partial<ExchangeRates>): Promise<ExchangeRates> {
    const current = await this.getExchangeRates();
    const updated: ExchangeRates = {
      ...current,
      ...patch,
      unverified_daily_limit_usdt: Number(
        patch.unverified_daily_limit_usdt ?? current.unverified_daily_limit_usdt ?? 100
      ),
      verified_daily_limit_usdt: Number(
        patch.verified_daily_limit_usdt ?? current.verified_daily_limit_usdt ?? 1000
      ),
      updated_at: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb
        .from('exchange_rates')
        .upsert(updated)
        .select()
        .single();
      if (error) {
        if (/unverified_daily_limit_usdt|verified_daily_limit_usdt|column/i.test(error.message)) {
          if (
            patch.unverified_daily_limit_usdt !== undefined ||
            patch.verified_daily_limit_usdt !== undefined
          ) {
            throw new Error(
              'يرجى تنفيذ ملف الترحيل Migration 005 في Supabase لإضافة حقول الحدود اليومية'
            );
          }
          const legacyPayload = { ...updated } as Record<string, unknown>;
          delete legacyPayload.unverified_daily_limit_usdt;
          delete legacyPayload.verified_daily_limit_usdt;
          const retry = await sb
            .from('exchange_rates')
            .upsert(legacyPayload)
            .select()
            .single();
          if (retry.error) throw new Error(retry.error.message);
          return {
            ...(retry.data as ExchangeRates),
            unverified_daily_limit_usdt: updated.unverified_daily_limit_usdt,
            verified_daily_limit_usdt: updated.verified_daily_limit_usdt,
          };
        }
        throw new Error(error.message);
      }
      return {
        ...(data as ExchangeRates),
        unverified_daily_limit_usdt: Number(
          (data as ExchangeRates).unverified_daily_limit_usdt ?? 100
        ),
        verified_daily_limit_usdt: Number(
          (data as ExchangeRates).verified_daily_limit_usdt ?? 1000
        ),
      };
    }
    const store = readLocalStore();
    store.exchange_rates = updated;
    writeLocalStore(store);
    return updated;
  },

  // --- Payment Accounts ---
  async listPaymentAccounts(activeOnly = false): Promise<PaymentAccount[]> {
    const sanitizeAccount = (acc: PaymentAccount): PaymentAccount => ({
      ...acc,
      account_holder: sanitizeBrandText(acc.account_holder),
      instructions: acc.instructions ? sanitizeBrandText(acc.instructions) : acc.instructions,
    });
    if (isSupabaseConfigured()) {
      let query = getSupabaseAdmin()!.from('payment_accounts').select('*').order('display_order', { ascending: true });
      if (activeOnly) query = query.eq('is_active', true);
      const { data } = await query;
      if (data && data.length > 0) return (data as PaymentAccount[]).map(sanitizeAccount);
      if (!activeOnly) return [];
      const defaults = createInitialStore().payment_accounts;
      await getSupabaseAdmin()!.from('payment_accounts').upsert(defaults);
      return defaults.map(sanitizeAccount);
    }
    const all = [...readLocalStore().payment_accounts].sort((a, b) => a.display_order - b.display_order);
    return (activeOnly ? all.filter((a) => a.is_active) : all).map(sanitizeAccount);
  },

  async savePaymentAccount(account: Partial<PaymentAccount> & { method: PaymentAccount['method']; bank_name: string; account_holder: string; account_number: string }): Promise<PaymentAccount> {
    const now = new Date().toISOString();
    if (account.id) {
      if (isSupabaseConfigured()) {
        const { data, error } = await getSupabaseAdmin()!
          .from('payment_accounts')
          .update({ ...account, updated_at: now })
          .eq('id', account.id)
          .select()
          .single();
        if (error) throw new Error(error.message);
        return data as PaymentAccount;
      }
      const store = readLocalStore();
      const idx = store.payment_accounts.findIndex((a) => a.id === account.id);
      if (idx === -1) throw new Error('Payment account not found');
      store.payment_accounts[idx] = { ...store.payment_accounts[idx], ...account, updated_at: now };
      writeLocalStore(store);
      return store.payment_accounts[idx];
    }
    const created: PaymentAccount = {
      id: crypto.randomUUID(),
      method: account.method,
      bank_name: account.bank_name,
      account_holder: account.account_holder,
      account_number: account.account_number,
      iban: account.iban || null,
      phone_or_id: account.phone_or_id || null,
      instructions: account.instructions || null,
      is_active: account.is_active ?? true,
      display_order: account.display_order ?? 10,
      created_at: now,
      updated_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!.from('payment_accounts').insert(created).select().single();
      if (error) throw new Error(error.message);
      return data as PaymentAccount;
    }
    const store = readLocalStore();
    store.payment_accounts.push(created);
    writeLocalStore(store);
    return created;
  },

  async deletePaymentAccount(id: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { error: unlinkErr } = await sb
        .from('orders')
        .update({ bank_account_id: null })
        .eq('bank_account_id', id);
      if (unlinkErr) throw new Error(unlinkErr.message);

      const { error } = await sb.from('payment_accounts').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return;
    }
    const store = readLocalStore();
    store.orders = store.orders.map((o) =>
      o.bank_account_id === id ? { ...o, bank_account_id: null } : o
    );
    store.payment_accounts = store.payment_accounts.filter((a) => a.id !== id);
    writeLocalStore(store);
  },

  // --- Platform Wallets (Dual-Network: TRC20 in platform_wallets + BEP20 in zero-migration __network_state) ---
  async listPlatformWallets(activeOnly = false): Promise<PlatformWallet[]> {
    let trcList: PlatformWallet[] = [];
    if (isSupabaseConfigured()) {
      let query = getSupabaseAdmin()!.from('platform_wallets').select('*').order('created_at', { ascending: false });
      if (activeOnly) query = query.eq('is_active', true);
      const { data } = await query;
      if (data && data.length > 0) {
        trcList = (data as PlatformWallet[]).map((w) => ({
          ...w,
          network: w.network === 'BEP20' ? 'BEP20' : 'TRC20',
        }));
      } else if (activeOnly) {
        const defaults = createInitialStore().platform_wallets;
        await getSupabaseAdmin()!.from('platform_wallets').upsert(defaults);
        trcList = defaults;
      }
    } else {
      const all = [...readLocalStore().platform_wallets].map((w) => ({
        ...w,
        network: (w.network === 'BEP20' ? 'BEP20' : 'TRC20') as CryptoNetwork,
      }));
      trcList = activeOnly ? all.filter((w) => w.is_active) : all;
    }

    const netStore = await this.getNetworkStore();
    const bepList = activeOnly
      ? netStore.bep20_wallets.filter((w) => w.is_active)
      : [...netStore.bep20_wallets];

    const combined = [...bepList, ...trcList].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
    return Promise.all(combined.map(ensureWalletQr));
  },

  async savePlatformWallet(
    wallet: Partial<PlatformWallet> & { label: string; address: string; network?: CryptoNetwork }
  ): Promise<PlatformWallet> {
    const now = new Date().toISOString();
    const targetNetwork: CryptoNetwork = wallet.network === 'BEP20' ? 'BEP20' : 'TRC20';
    let qrCodeUrl = wallet.qr_code_url || null;
    if (!qrCodeUrl) {
      qrCodeUrl = await QRCode.toDataURL(wallet.address, {
        width: 320,
        margin: 2,
        color: { dark: '#050B18', light: '#FFFFFF' },
      });
    }

    if (targetNetwork === 'BEP20') {
      // Ensure wallet isn't duplicated inside platform_wallets table if converted from TRC20
      if (wallet.id) {
        if (isSupabaseConfigured()) {
          await getSupabaseAdmin()!.from('orders').update({ platform_wallet_id: null }).eq('platform_wallet_id', wallet.id);
          await getSupabaseAdmin()!.from('platform_wallets').delete().eq('id', wallet.id);
        } else {
          const local = readLocalStore();
          if (local.platform_wallets.some((w) => w.id === wallet.id)) {
            local.platform_wallets = local.platform_wallets.filter((w) => w.id !== wallet.id);
            writeLocalStore(local);
          }
        }
      }

      return this.mutateNetworkStore((netStore) => {
        const idx = wallet.id ? netStore.bep20_wallets.findIndex((w) => w.id === wallet.id) : -1;
        const makeActive = Boolean(wallet.is_active);
        if (makeActive) {
          netStore.bep20_wallets = netStore.bep20_wallets.map((w) =>
            wallet.id && w.id === wallet.id ? w : { ...w, is_active: false }
          );
        }

        if (idx !== -1) {
          const updated: PlatformWallet = {
            ...netStore.bep20_wallets[idx],
            label: wallet.label,
            network: 'BEP20',
            address: wallet.address,
            qr_code_url: qrCodeUrl,
            is_active: makeActive,
            updated_at: now,
          };
          netStore.bep20_wallets[idx] = updated;
          return updated;
        }

        const created: PlatformWallet = {
          id: wallet.id || crypto.randomUUID(),
          label: wallet.label,
          network: 'BEP20',
          address: wallet.address,
          qr_code_url: qrCodeUrl,
          is_active: makeActive,
          created_at: now,
          updated_at: now,
        };
        netStore.bep20_wallets.unshift(created);
        return created;
      });
    }

    // Target network is TRC20
    if (wallet.id) {
      await this.mutateNetworkStore((netStore) => {
        netStore.bep20_wallets = netStore.bep20_wallets.filter((w) => w.id !== wallet.id);
      });

      if (isSupabaseConfigured()) {
        if (wallet.is_active) {
          await getSupabaseAdmin()!
            .from('platform_wallets')
            .update({ is_active: false })
            .eq('network', 'TRC20')
            .neq('id', wallet.id);
        }
        const { data: existingRow } = await getSupabaseAdmin()!
          .from('platform_wallets')
          .select('id')
          .eq('id', wallet.id)
          .maybeSingle();

        if (existingRow) {
          const { data, error } = await getSupabaseAdmin()!
            .from('platform_wallets')
            .update({
              label: wallet.label,
              address: wallet.address,
              qr_code_url: qrCodeUrl,
              network: 'TRC20',
              is_active: wallet.is_active ?? false,
              updated_at: now,
            })
            .eq('id', wallet.id)
            .select()
            .single();
          if (error) throw new Error(error.message);
          return data as PlatformWallet;
        }
      } else {
        const store = readLocalStore();
        if (wallet.is_active) {
          store.platform_wallets = store.platform_wallets.map((w) =>
            w.network === 'TRC20' ? { ...w, is_active: false } : w
          );
        }
        const idx = store.platform_wallets.findIndex((w) => w.id === wallet.id);
        if (idx !== -1) {
          store.platform_wallets[idx] = {
            ...store.platform_wallets[idx],
            label: wallet.label,
            address: wallet.address,
            qr_code_url: qrCodeUrl,
            network: 'TRC20',
            is_active: wallet.is_active ?? false,
            updated_at: now,
          };
          writeLocalStore(store);
          return store.platform_wallets[idx];
        }
      }
    }

    const created: PlatformWallet = {
      id: wallet.id || crypto.randomUUID(),
      label: wallet.label,
      network: 'TRC20',
      address: wallet.address,
      qr_code_url: qrCodeUrl,
      is_active: wallet.is_active ?? false,
      created_at: now,
      updated_at: now,
    };
    if (isSupabaseConfigured()) {
      if (created.is_active) {
        await getSupabaseAdmin()!
          .from('platform_wallets')
          .update({ is_active: false })
          .eq('network', 'TRC20')
          .neq('id', created.id);
      }
      const { data, error } = await getSupabaseAdmin()!.from('platform_wallets').insert(created).select().single();
      if (error) throw new Error(error.message);
      return data as PlatformWallet;
    }
    const store = readLocalStore();
    if (created.is_active) {
      store.platform_wallets = store.platform_wallets.map((w) =>
        w.network === 'TRC20' ? { ...w, is_active: false } : w
      );
    }
    store.platform_wallets.push(created);
    writeLocalStore(store);
    return created;
  },

  async deletePlatformWallet(id: string): Promise<void> {
    const removedFromBep20 = await this.mutateNetworkStore((netStore) => {
      const before = netStore.bep20_wallets.length;
      netStore.bep20_wallets = netStore.bep20_wallets.filter((w) => w.id !== id);
      return netStore.bep20_wallets.length !== before;
    });
    if (removedFromBep20) {
      return;
    }

    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { error: unlinkErr } = await sb
        .from('orders')
        .update({ platform_wallet_id: null })
        .eq('platform_wallet_id', id);
      if (unlinkErr) throw new Error(unlinkErr.message);

      const { error } = await sb.from('platform_wallets').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return;
    }
    const store = readLocalStore();
    store.orders = store.orders.map((o) =>
      o.platform_wallet_id === id ? { ...o, platform_wallet_id: null } : o
    );
    store.platform_wallets = store.platform_wallets.filter((w) => w.id !== id);
    writeLocalStore(store);
  },

  // --- Orders & History ---
  async getOrderById(id: string): Promise<Order | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!.from('orders').select('*').eq('id', id).maybeSingle();
      return data as Order | null;
    }
    return readLocalStore().orders.find((o) => o.id === id) || null;
  },

  async getOrderByIdempotencyKey(key: string): Promise<Order | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!.from('orders').select('*').eq('idempotency_key', key).maybeSingle();
      return data as Order | null;
    }
    return readLocalStore().orders.find((o) => o.idempotency_key === key) || null;
  },

  async getOrderByTxHash(txHash: string): Promise<Order | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!.from('orders').select('*').eq('tx_hash', txHash).maybeSingle();
      return data as Order | null;
    }
    return readLocalStore().orders.find((o) => o.tx_hash === txHash) || null;
  },

  async listOrders(filter?: { userId?: string; status?: OrderStatus; type?: 'buy' | 'sell'; limit?: number }): Promise<Order[]> {
    if (isSupabaseConfigured()) {
      let query = getSupabaseAdmin()!.from('orders').select('*').order('created_at', { ascending: false });
      if (filter?.userId) query = query.eq('user_id', filter.userId);
      if (filter?.status) query = query.eq('status', filter.status);
      if (filter?.type) query = query.eq('type', filter.type);
      if (filter?.limit) query = query.limit(filter.limit);
      const { data } = await query;
      return (data || []) as Order[];
    }
    let list = [...readLocalStore().orders].sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (filter?.userId) list = list.filter((o) => o.user_id === filter.userId);
    if (filter?.status) list = list.filter((o) => o.status === filter.status);
    if (filter?.type) list = list.filter((o) => o.type === filter.type);
    if (filter?.limit) list = list.slice(0, filter.limit);
    return list;
  },

  async createOrder(
    orderInput: Omit<Order, 'id' | 'order_number' | 'created_at' | 'updated_at'>
  ): Promise<Order> {
    const now = new Date().toISOString();
    const orderNumber = `TL-${Date.now().toString().slice(-6)}-${crypto.randomInt(100, 999)}`;
    const record: Order = {
      ...orderInput,
      id: crypto.randomUUID(),
      order_number: orderNumber,
      created_at: now,
      updated_at: now,
    };
    const historyEntry: OrderStatusHistory = {
      id: crypto.randomUUID(),
      order_id: record.id,
      from_status: null,
      to_status: record.status,
      changed_by: record.user_id,
      note: 'تم إنشاء الطلب وإرساله للمراجعة الإدارية',
      created_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!.from('orders').insert(record).select().single();
      if (error) throw new Error(error.message);
      await getSupabaseAdmin()!.from('order_status_history').insert(historyEntry);
      return data as Order;
    }
    const store = readLocalStore();
    store.orders.push(record);
    store.order_status_history.push(historyEntry);
    writeLocalStore(store);
    return record;
  },

  async updateOrder(
    id: string,
    patch: Partial<Order>,
    historyNote?: { fromStatus: OrderStatus | null; toStatus: OrderStatus; changedBy: string | null; note: string }
  ): Promise<Order | null> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('orders')
        .update({ ...patch, updated_at: now })
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (data && historyNote) {
        await getSupabaseAdmin()!.from('order_status_history').insert({
          id: crypto.randomUUID(),
          order_id: id,
          from_status: historyNote.fromStatus,
          to_status: historyNote.toStatus,
          changed_by: historyNote.changedBy,
          note: historyNote.note,
          created_at: now,
        });
      }
      return data as Order | null;
    }
    const store = readLocalStore();
    const idx = store.orders.findIndex((o) => o.id === id);
    if (idx === -1) return null;
    store.orders[idx] = { ...store.orders[idx], ...patch, updated_at: now };
    if (historyNote) {
      store.order_status_history.push({
        id: crypto.randomUUID(),
        order_id: id,
        from_status: historyNote.fromStatus,
        to_status: historyNote.toStatus,
        changed_by: historyNote.changedBy,
        note: historyNote.note,
        created_at: now,
      });
    }
    writeLocalStore(store);
    return store.orders[idx];
  },

  async getOrderHistory(orderId: string): Promise<OrderStatusHistory[]> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('order_status_history')
        .select('*')
        .eq('order_id', orderId)
        .order('created_at', { ascending: true });
      return (data || []) as OrderStatusHistory[];
    }
    return readLocalStore()
      .order_status_history.filter((h) => h.order_id === orderId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  },

  // --- Immutable Financial Ledger ---
  async appendLedgerEntries(entries: Array<Omit<LedgerEntry, 'id' | 'created_at'>>): Promise<LedgerEntry[]> {
    const now = new Date().toISOString();
    const rows: LedgerEntry[] = entries.map((e) => ({
      ...e,
      id: crypto.randomUUID(),
      created_at: now,
    }));
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!.from('financial_ledger').insert(rows).select();
      if (error) throw new Error(error.message);
      return (data || []) as LedgerEntry[];
    }
    const store = readLocalStore();
    store.financial_ledger.push(...rows);
    writeLocalStore(store);
    return rows;
  },

  async listLedgerEntries(limit = 100): Promise<LedgerEntry[]> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('financial_ledger')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      return (data || []) as LedgerEntry[];
    }
    return [...readLocalStore().financial_ledger]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  },

  // --- Notifications, Templates, Preferences & Push ---
  async createNotification(n: Omit<AppNotification, 'id' | 'created_at' | 'is_read' | 'read_at'>): Promise<AppNotification> {
    const record: AppNotification = {
      ...n,
      id: crypto.randomUUID(),
      is_read: false,
      read_at: null,
      created_at: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!.from('notifications').insert(record).select().single();
      if (error) throw new Error(error.message);
      return data as AppNotification;
    }
    const store = readLocalStore();
    store.notifications.push(record);
    writeLocalStore(store);
    return record;
  },

  async listUserNotifications(userId: string, limit = 50): Promise<AppNotification[]> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);
      return (data || []) as AppNotification[];
    }
    return readLocalStore()
      .notifications.filter((n) => n.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  },

  async listAllNotifications(limit = 100): Promise<AppNotification[]> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      return (data || []) as AppNotification[];
    }
    return [...readLocalStore().notifications]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  },

  async markNotificationsRead(userId: string, notificationId?: string): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      let query = getSupabaseAdmin()!.from('notifications').update({ is_read: true, read_at: now }).eq('user_id', userId);
      if (notificationId) query = query.eq('id', notificationId);
      await query;
      return;
    }
    const store = readLocalStore();
    store.notifications = store.notifications.map((n) => {
      if (n.user_id === userId && (!notificationId || n.id === notificationId)) {
        return { ...n, is_read: true, read_at: now };
      }
      return n;
    });
    writeLocalStore(store);
  },

  async listNotificationTemplates(): Promise<NotificationTemplate[]> {
    const sanitizeTpl = (t: NotificationTemplate): NotificationTemplate => ({
      ...t,
      title_template: sanitizeBrandText(t.title_template),
      body_template: sanitizeBrandText(t.body_template),
    });
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!.from('notification_templates').select('*').order('key', { ascending: true });
      if (data && data.length > 0) return (data as NotificationTemplate[]).map(sanitizeTpl);
      const defaults = buildDefaultTemplates();
      await getSupabaseAdmin()!.from('notification_templates').upsert(defaults);
      return defaults;
    }
    return readLocalStore().notification_templates.map(sanitizeTpl);
  },

  async updateNotificationTemplate(
    key: string,
    patch: Partial<Pick<NotificationTemplate, 'title_template' | 'body_template' | 'is_enabled' | 'channel_push' | 'channel_in_app'>>
  ): Promise<NotificationTemplate | null> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('notification_templates')
        .update({ ...patch, updated_at: now })
        .eq('key', key)
        .select()
        .maybeSingle();
      return data as NotificationTemplate | null;
    }
    const store = readLocalStore();
    const idx = store.notification_templates.findIndex((t) => t.key === key);
    if (idx === -1) return null;
    store.notification_templates[idx] = { ...store.notification_templates[idx], ...patch, updated_at: now };
    writeLocalStore(store);
    return store.notification_templates[idx];
  },

  async getUserNotificationPreferences(userId: string): Promise<UserNotificationPreferences> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('user_notification_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (data) return data as UserNotificationPreferences;
    } else {
      const found = readLocalStore().user_notification_preferences.find((p) => p.user_id === userId);
      if (found) return found;
    }
    return {
      user_id: userId,
      order_updates: true,
      rate_alerts: true,
      promotions: true,
      admin_alerts: true,
      web_push_enabled: false,
      updated_at: new Date().toISOString(),
    };
  },

  async upsertUserNotificationPreferences(
    userId: string,
    patch: Partial<Omit<UserNotificationPreferences, 'user_id' | 'updated_at'>>
  ): Promise<UserNotificationPreferences> {
    const current = await this.getUserNotificationPreferences(userId);
    const updated: UserNotificationPreferences = {
      ...current,
      ...patch,
      user_id: userId,
      updated_at: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('user_notification_preferences')
        .upsert(updated, { onConflict: 'user_id' })
        .select()
        .single();
      return (data || updated) as UserNotificationPreferences;
    }
    const store = readLocalStore();
    const idx = store.user_notification_preferences.findIndex((p) => p.user_id === userId);
    if (idx === -1) store.user_notification_preferences.push(updated);
    else store.user_notification_preferences[idx] = updated;
    writeLocalStore(store);
    return updated;
  },

  async savePushSubscription(sub: Omit<PushSubscriptionRecord, 'id' | 'created_at' | 'is_active'>): Promise<PushSubscriptionRecord> {
    const now = new Date().toISOString();
    const adminIds = await this.listNotifiableAdminIds();
    const adminSet = new Set(adminIds);
    const isIncomingAdmin = adminSet.has(sub.user_id);
    const existing = await this.getPushSubscriptionByEndpoint(sub.endpoint);
    const linkedMap = await this.getLinkedAdminPushMap();
    let linkedChanged = false;

    const upsertRow = async (
      rowInput: Omit<PushSubscriptionRecord, 'id' | 'created_at' | 'is_active'>
    ): Promise<PushSubscriptionRecord> => {
      const record: PushSubscriptionRecord = {
        ...rowInput,
        id: crypto.randomUUID(),
        is_active: true,
        created_at: now,
      };
      if (isSupabaseConfigured()) {
        const { data, error } = await getSupabaseAdmin()!
          .from('push_subscriptions')
          .upsert(record, { onConflict: 'endpoint' })
          .select()
          .single();
        if (error) throw new Error(error.message);
        return data as PushSubscriptionRecord;
      }
      const store = readLocalStore();
      const idx = store.push_subscriptions.findIndex((p) => p.endpoint === rowInput.endpoint);
      if (idx === -1) store.push_subscriptions.push(record);
      else store.push_subscriptions[idx] = { ...store.push_subscriptions[idx], ...record, is_active: true };
      writeLocalStore(store);
      return record;
    };

    for (const [adminId, entries] of Object.entries(linkedMap)) {
      if (!Array.isArray(entries)) continue;
      let modified = false;
      const updatedEntries = entries.map((e) => {
        if (e.endpoint === sub.endpoint && (e.p256dh !== sub.p256dh || e.auth !== sub.auth)) {
          modified = true;
          return {
            ...e,
            p256dh: sub.p256dh,
            auth: sub.auth,
            user_agent: sub.user_agent ?? e.user_agent,
          };
        }
        return e;
      });
      if (modified) {
        linkedMap[adminId] = updatedEntries;
        linkedChanged = true;
      }
    }

    if (isIncomingAdmin) {
      if (existing && existing.is_active && !adminSet.has(existing.user_id)) {
        if (existing.p256dh !== sub.p256dh || existing.auth !== sub.auth) {
          await upsertRow({
            user_id: existing.user_id,
            endpoint: sub.endpoint,
            p256dh: sub.p256dh,
            auth: sub.auth,
            user_agent: sub.user_agent ?? existing.user_agent,
          });
        }
        const currentAdminList = Array.isArray(linkedMap[sub.user_id]) ? linkedMap[sub.user_id] : [];
        linkedMap[sub.user_id] = [
          ...currentAdminList.filter((e) => e.endpoint !== sub.endpoint),
          {
            endpoint: sub.endpoint,
            p256dh: sub.p256dh,
            auth: sub.auth,
            user_agent: sub.user_agent ?? null,
            created_at: now,
          },
        ];
        await this.saveLinkedAdminPushMap(linkedMap);
        return {
          id: existing.id,
          user_id: sub.user_id,
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
          user_agent: sub.user_agent ?? null,
          is_active: true,
          created_at: now,
        };
      }

      if (existing && existing.is_active && adminSet.has(existing.user_id) && existing.user_id !== sub.user_id) {
        const otherList = Array.isArray(linkedMap[existing.user_id]) ? linkedMap[existing.user_id] : [];
        linkedMap[existing.user_id] = [
          ...otherList.filter((e) => e.endpoint !== sub.endpoint),
          {
            endpoint: sub.endpoint,
            p256dh: sub.p256dh,
            auth: sub.auth,
            user_agent: sub.user_agent ?? existing.user_agent,
            created_at: existing.created_at || now,
          },
        ];
        linkedChanged = true;
      }

      if (Array.isArray(linkedMap[sub.user_id]) && linkedMap[sub.user_id].some((e) => e.endpoint === sub.endpoint)) {
        const filtered = linkedMap[sub.user_id].filter((e) => e.endpoint !== sub.endpoint);
        if (filtered.length > 0) linkedMap[sub.user_id] = filtered;
        else delete linkedMap[sub.user_id];
        linkedChanged = true;
      }

      if (linkedChanged) {
        await this.saveLinkedAdminPushMap(linkedMap);
      }
      return upsertRow(sub);
    }

    if (existing && existing.is_active && adminSet.has(existing.user_id)) {
      const existingAdminList = Array.isArray(linkedMap[existing.user_id]) ? linkedMap[existing.user_id] : [];
      linkedMap[existing.user_id] = [
        ...existingAdminList.filter((e) => e.endpoint !== sub.endpoint),
        {
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
          user_agent: sub.user_agent ?? existing.user_agent,
          created_at: existing.created_at || now,
        },
      ];
      linkedChanged = true;
    }

    if (linkedChanged) {
      await this.saveLinkedAdminPushMap(linkedMap);
    }
    return upsertRow(sub);
  },

  async migratePushSubscriptionEndpoint(
    previousEndpoint: string,
    nextSub: { endpoint: string; p256dh: string; auth: string; user_agent?: string | null }
  ): Promise<void> {
    if (!previousEndpoint || previousEndpoint === nextSub.endpoint) return;
    const now = new Date().toISOString();
    const existingPrev = await this.getPushSubscriptionByEndpoint(previousEndpoint);
    const linkedMap = await this.getLinkedAdminPushMap();
    let linkedChanged = false;

    for (const [adminId, entries] of Object.entries(linkedMap)) {
      if (!Array.isArray(entries)) continue;
      if (entries.some((e) => e.endpoint === previousEndpoint)) {
        linkedMap[adminId] = [
          ...entries.filter((e) => e.endpoint !== previousEndpoint && e.endpoint !== nextSub.endpoint),
          {
            endpoint: nextSub.endpoint,
            p256dh: nextSub.p256dh,
            auth: nextSub.auth,
            user_agent: nextSub.user_agent ?? null,
            created_at: now,
          },
        ];
        linkedChanged = true;
      }
    }

    if (linkedChanged) {
      await this.saveLinkedAdminPushMap(linkedMap);
    }

    if (existingPrev && existingPrev.is_active) {
      await this.savePushSubscription({
        user_id: existingPrev.user_id,
        endpoint: nextSub.endpoint,
        p256dh: nextSub.p256dh,
        auth: nextSub.auth,
        user_agent: nextSub.user_agent ?? existingPrev.user_agent,
      });

      if (isSupabaseConfigured()) {
        await getSupabaseAdmin()!
          .from('push_subscriptions')
          .update({ is_active: false })
          .eq('endpoint', previousEndpoint);
      } else {
        const store = readLocalStore();
        store.push_subscriptions = store.push_subscriptions.map((p) =>
          p.endpoint === previousEndpoint ? { ...p, is_active: false } : p
        );
        writeLocalStore(store);
      }
    }
  },

  async deactivatePushSubscription(endpoint: string, actorId?: string): Promise<{ hasOtherBindings: boolean }> {
    const linkedMap = await this.getLinkedAdminPushMap();
    let linkedChanged = false;

    if (!actorId) {
      for (const [adminId, entries] of Object.entries(linkedMap)) {
        if (!Array.isArray(entries)) continue;
        const nextEntries = entries.filter((e) => e.endpoint !== endpoint);
        if (nextEntries.length !== entries.length) {
          if (nextEntries.length > 0) linkedMap[adminId] = nextEntries;
          else delete linkedMap[adminId];
          linkedChanged = true;
        }
      }
      if (linkedChanged) {
        await this.saveLinkedAdminPushMap(linkedMap);
      }
      if (isSupabaseConfigured()) {
        await getSupabaseAdmin()!.from('push_subscriptions').update({ is_active: false }).eq('endpoint', endpoint);
        return { hasOtherBindings: false };
      }
      const store = readLocalStore();
      store.push_subscriptions = store.push_subscriptions.map((p) =>
        p.endpoint === endpoint ? { ...p, is_active: false } : p
      );
      writeLocalStore(store);
      return { hasOtherBindings: false };
    }

    if (Array.isArray(linkedMap[actorId])) {
      const nextEntries = linkedMap[actorId].filter((e) => e.endpoint !== endpoint);
      if (nextEntries.length !== linkedMap[actorId].length) {
        if (nextEntries.length > 0) linkedMap[actorId] = nextEntries;
        else delete linkedMap[actorId];
        linkedChanged = true;
      }
    }

    const existing = await this.getPushSubscriptionByEndpoint(endpoint);
    const remainingLinkedAdmins = Object.entries(linkedMap).filter(
      ([adminId, entries]) => adminId !== actorId && Array.isArray(entries) && entries.some((e) => e.endpoint === endpoint)
    );

    let hasOtherBindings = remainingLinkedAdmins.length > 0;

    if (existing && existing.is_active) {
      if (existing.user_id === actorId) {
        if (remainingLinkedAdmins.length > 0) {
          const [promotedAdminId, promotedEntries] = remainingLinkedAdmins[0];
          const promotedEntry = promotedEntries.find((e) => e.endpoint === endpoint);
          const nextPromotedList = promotedEntries.filter((e) => e.endpoint !== endpoint);
          if (nextPromotedList.length > 0) linkedMap[promotedAdminId] = nextPromotedList;
          else delete linkedMap[promotedAdminId];
          linkedChanged = true;

          if (promotedEntry) {
            if (isSupabaseConfigured()) {
              await getSupabaseAdmin()!
                .from('push_subscriptions')
                .update({
                  user_id: promotedAdminId,
                  p256dh: promotedEntry.p256dh,
                  auth: promotedEntry.auth,
                  user_agent: promotedEntry.user_agent,
                  is_active: true,
                })
                .eq('endpoint', endpoint);
            } else {
              const store = readLocalStore();
              store.push_subscriptions = store.push_subscriptions.map((p) =>
                p.endpoint === endpoint
                  ? {
                      ...p,
                      user_id: promotedAdminId,
                      p256dh: promotedEntry.p256dh,
                      auth: promotedEntry.auth,
                      user_agent: promotedEntry.user_agent,
                      is_active: true,
                    }
                  : p
              );
              writeLocalStore(store);
            }
          }
          hasOtherBindings = true;
        } else {
          if (isSupabaseConfigured()) {
            await getSupabaseAdmin()!.from('push_subscriptions').update({ is_active: false }).eq('endpoint', endpoint);
          } else {
            const store = readLocalStore();
            store.push_subscriptions = store.push_subscriptions.map((p) =>
              p.endpoint === endpoint ? { ...p, is_active: false } : p
            );
            writeLocalStore(store);
          }
          hasOtherBindings = false;
        }
      } else {
        hasOtherBindings = true;
      }
    }

    if (linkedChanged) {
      await this.saveLinkedAdminPushMap(linkedMap);
    }
    return { hasOtherBindings };
  },

  async listUserPushSubscriptions(userId: string): Promise<PushSubscriptionRecord[]> {
    let direct: PushSubscriptionRecord[] = [];
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('push_subscriptions')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true);
      direct = (data || []) as PushSubscriptionRecord[];
    } else {
      direct = readLocalStore().push_subscriptions.filter((p) => p.user_id === userId && p.is_active);
    }

    const linkedMap = await this.getLinkedAdminPushMap();
    const linked = Array.isArray(linkedMap[userId]) ? linkedMap[userId] : [];
    if (linked.length === 0) return direct;

    const seenEndpoints = new Set(direct.map((s) => s.endpoint));
    const merged = [...direct];
    for (const entry of linked) {
      if (!entry.endpoint || seenEndpoints.has(entry.endpoint)) continue;
      seenEndpoints.add(entry.endpoint);
      merged.push({
        id: `linked:${userId}:${entry.endpoint.slice(-16)}`,
        user_id: userId,
        endpoint: entry.endpoint,
        p256dh: entry.p256dh,
        auth: entry.auth,
        user_agent: entry.user_agent ?? null,
        is_active: true,
        created_at: entry.created_at,
      });
    }
    return merged;
  },

  async getPushSubscriptionByEndpoint(endpoint: string): Promise<PushSubscriptionRecord | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('push_subscriptions')
        .select('*')
        .eq('endpoint', endpoint)
        .maybeSingle();
      return (data as PushSubscriptionRecord) || null;
    }
    return readLocalStore().push_subscriptions.find((p) => p.endpoint === endpoint) || null;
  },

  async listAdminPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
    const adminIds = await this.listNotifiableAdminIds();
    if (adminIds.length === 0) return [];
    const idSet = new Set(adminIds);

    let direct: PushSubscriptionRecord[] = [];
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('push_subscriptions')
        .select('*')
        .in('user_id', adminIds)
        .eq('is_active', true);
      direct = (data || []) as PushSubscriptionRecord[];
    } else {
      direct = readLocalStore().push_subscriptions.filter((p) => idSet.has(p.user_id) && p.is_active);
    }

    const linkedMap = await this.getLinkedAdminPushMap();
    const seen = new Set(direct.map((s) => `${s.user_id}:${s.endpoint}`));
    const merged = [...direct];

    for (const adminId of adminIds) {
      const entries = Array.isArray(linkedMap[adminId]) ? linkedMap[adminId] : [];
      for (const entry of entries) {
        const dedupKey = `${adminId}:${entry.endpoint}`;
        if (!entry.endpoint || seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        merged.push({
          id: `linked:${adminId}:${entry.endpoint.slice(-16)}`,
          user_id: adminId,
          endpoint: entry.endpoint,
          p256dh: entry.p256dh,
          auth: entry.auth,
          user_agent: entry.user_agent ?? null,
          is_active: true,
          created_at: entry.created_at,
        });
      }
    }
    return merged;
  },

  // --- Site Content & Branding ---
  async getSiteContent(): Promise<SiteContent> {
    const sanitizeContent = (sc: SiteContent): SiteContent => {
      const cleanPages = Object.fromEntries(
        Object.entries(sc.public_pages_json || {})
          .filter(([k]) => !k.startsWith('__'))
          .map(([k, page]) => [
            k,
            {
              ...page,
              title_ar: sanitizeBrandText(page.title_ar),
              subtitle_ar: sanitizeBrandText(page.subtitle_ar),
              body_ar: sanitizeBrandText(page.body_ar),
            },
          ])
      );
      return {
        ...sc,
        logo_url: sanitizeBrandAssetUrl(sc.logo_url, '/images/brand-icon.png'),
        app_name_ar: sanitizeBrandText(sc.app_name_ar) || 'ZarnixPay',
        app_name_en: sanitizeBrandText(sc.app_name_en) || 'ZarnixPay',
        icon_192_url: sanitizeBrandAssetUrl(sc.icon_192_url, '/pwa-192x192.png'),
        icon_512_url: sanitizeBrandAssetUrl(sc.icon_512_url, '/pwa-512x512.png'),
        icon_maskable_url: sanitizeBrandAssetUrl(sc.icon_maskable_url, '/pwa-maskable-512x512.png'),
        apple_touch_icon_url: sanitizeBrandAssetUrl(sc.apple_touch_icon_url, '/apple-touch-icon.png'),
        promo_banner_title: sanitizeBrandText(sc.promo_banner_title),
        promo_banner_image_url: sanitizeBrandAssetUrl(sc.promo_banner_image_url, '/images/promo-banner.jpg'),
        support_email: sanitizeBrandText(sc.support_email),
        telegram_url: sanitizeBrandText(sc.telegram_url),
        facebook_url: sanitizeBrandText(sc.facebook_url),
        public_pages_json: {
          ...DEFAULT_PUBLIC_PAGES,
          ...cleanPages,
        },
      };
    };
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data } = await sb.from('site_content').select('*').eq('id', 'default').maybeSingle();
      if (data) return sanitizeContent(data as SiteContent);
      const defaults = createInitialStore().site_content;
      await sb.from('site_content').upsert(defaults);
      return sanitizeContent(defaults);
    }
    return sanitizeContent(readLocalStore().site_content);
  },

  async updateSiteContent(patch: Partial<SiteContent>): Promise<SiteContent> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data: rawExisting } = await sb.from('site_content').select('*').eq('id', 'default').maybeSingle();
      const base = (rawExisting as SiteContent | null) || createInitialStore().site_content;
      const existingInternal = Object.fromEntries(
        Object.entries(base.public_pages_json || {}).filter(([k]) => k.startsWith('__'))
      );
      const cleanIncomingPages = patch.public_pages_json
        ? Object.fromEntries(
            Object.entries(patch.public_pages_json).filter(([k]) => !k.startsWith('__'))
          )
        : Object.fromEntries(
            Object.entries(base.public_pages_json || {}).filter(([k]) => !k.startsWith('__'))
          );
      const mergedPages = {
        ...DEFAULT_PUBLIC_PAGES,
        ...cleanIncomingPages,
      };
      const merged = {
        ...base,
        ...patch,
        public_pages_json: {
          ...mergedPages,
          ...existingInternal,
        },
        updated_at: now,
      };
      const { data, error } = await sb.from('site_content').upsert(merged).select().single();
      if (error) throw new Error(error.message);
      return {
        ...(data as SiteContent),
        public_pages_json: mergedPages,
      };
    }
    const store = readLocalStore();
    const cleanIncomingPages = patch.public_pages_json
      ? Object.fromEntries(
          Object.entries(patch.public_pages_json).filter(([k]) => !k.startsWith('__'))
        )
      : store.site_content.public_pages_json;
    const updated: SiteContent = {
      ...store.site_content,
      ...patch,
      public_pages_json: {
        ...DEFAULT_PUBLIC_PAGES,
        ...cleanIncomingPages,
      },
      updated_at: now,
    };
    store.site_content = updated;
    writeLocalStore(store);
    return updated;
  },

  // --- SEO Settings ---
  async listSeoSettings(): Promise<SeoSetting[]> {
    const sanitizeSeo = (s: SeoSetting): SeoSetting => ({
      ...s,
      title: sanitizeBrandText(s.title),
      description: sanitizeBrandText(s.description),
      keywords: sanitizeBrandText(s.keywords),
      canonical_url: sanitizeBrandText(s.canonical_url),
      og_title: sanitizeBrandText(s.og_title),
      og_description: sanitizeBrandText(s.og_description),
      og_image_url: sanitizeBrandAssetUrl(s.og_image_url, '/og-image.png'),
    });
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!.from('seo_settings').select('*').order('page_slug', { ascending: true });
      if (data && data.length > 0) return (data as SeoSetting[]).map(sanitizeSeo);
      const defaults = buildDefaultSeo();
      await getSupabaseAdmin()!.from('seo_settings').upsert(defaults);
      return defaults.map(sanitizeSeo);
    }
    return readLocalStore().seo_settings.map(sanitizeSeo);
  },

  async getSeoSetting(slug: string): Promise<SeoSetting | null> {
    const list = await this.listSeoSettings();
    return list.find((s) => s.page_slug === slug) || null;
  },

  async upsertSeoSetting(setting: Partial<SeoSetting> & { page_slug: string }): Promise<SeoSetting> {
    const now = new Date().toISOString();
    const existing = await this.getSeoSetting(setting.page_slug);
    const merged: SeoSetting = {
      id: existing?.id || crypto.randomUUID(),
      page_slug: setting.page_slug,
      title: setting.title ?? existing?.title ?? setting.page_slug,
      description: setting.description ?? existing?.description ?? '',
      keywords: setting.keywords ?? existing?.keywords ?? '',
      canonical_url: setting.canonical_url ?? existing?.canonical_url ?? `/${setting.page_slug}`,
      og_title: setting.og_title ?? existing?.og_title ?? setting.title ?? '',
      og_description: setting.og_description ?? existing?.og_description ?? setting.description ?? '',
      og_image_url: setting.og_image_url ?? existing?.og_image_url ?? '/og-image.png',
      noindex: setting.noindex ?? existing?.noindex ?? false,
      schema_type: setting.schema_type ?? existing?.schema_type ?? 'WebPage',
      schema_json: setting.schema_json ?? existing?.schema_json ?? null,
      ga4_measurement_id: setting.ga4_measurement_id ?? existing?.ga4_measurement_id ?? '',
      gsc_verification_code: setting.gsc_verification_code ?? existing?.gsc_verification_code ?? '',
      updated_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('seo_settings')
        .upsert(merged, { onConflict: 'page_slug' })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as SeoSetting;
    }
    const store = readLocalStore();
    const idx = store.seo_settings.findIndex((s) => s.page_slug === setting.page_slug);
    if (idx === -1) store.seo_settings.push(merged);
    else store.seo_settings[idx] = merged;
    writeLocalStore(store);
    return merged;
  },

  // --- Audit Logs ---
  async appendAuditLog(log: Omit<AdminAuditLog, 'id' | 'created_at'>): Promise<void> {
    const record: AdminAuditLog = {
      ...log,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      await getSupabaseAdmin()!.from('admin_audit_logs').insert(record);
      return;
    }
    const store = readLocalStore();
    store.admin_audit_logs.push(record);
    writeLocalStore(store);
  },

  async listAuditLogs(limit = 100): Promise<AdminAuditLog[]> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('admin_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      return (data || []) as AdminAuditLog[];
    }
    return [...readLocalStore().admin_audit_logs]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  },

  // --- Helpers for KPIs (Strictly separated: Customer Personal vs Admin Platform) ---
  async getUserStats(userId: string) {
    const [orders, rates] = await Promise.all([
      this.listOrders({ userId, limit: 500 }),
      this.getExchangeRates(),
    ]);
    const completed = orders.filter((o) => o.status === 'completed');
    const pending = orders.filter((o) =>
      ['pending_review', 'under_review', 'needs_edit', 'approved'].includes(o.status)
    );
    const completedBuys = completed.filter((o) => o.type === 'buy');
    const completedSells = completed.filter((o) => o.type === 'sell');

    return {
      totalOrders: orders.length,
      buyOrders: orders.filter((o) => o.type === 'buy').length,
      sellOrders: orders.filter((o) => o.type === 'sell').length,
      completedOrders: completed.length,
      pendingOrders: pending.length,
      rejectedOrders: orders.filter((o) => o.status === 'rejected').length,
      totalBoughtUsdt: completedBuys.reduce((acc, o) => acc + Number(o.usdt_amount || 0), 0),
      totalSoldUsdt: completedSells.reduce((acc, o) => acc + Number(o.usdt_amount || 0), 0),
      totalLydVolume: completed.reduce((acc, o) => acc + Number(o.lyd_amount || 0), 0),
      buyRate: rates.buy_rate,
      sellRate: rates.sell_rate,
      lastRateUpdate: rates.last_fetched_at,
    };
  },

  async getPlatformStats() {
    const [orders, users, rates] = await Promise.all([
      this.listOrders(),
      this.listUsers(),
      this.getExchangeRates(),
    ]);
    const completed = orders.filter((o) => o.status === 'completed');
    const totalUsdt = completed.reduce((acc, o) => acc + Number(o.usdt_amount || 0), 0);
    const totalLyd = completed.reduce((acc, o) => acc + Number(o.lyd_amount || 0), 0);
    return {
      totalUsers: users.length,
      totalOrders: orders.length,
      completedOrders: completed.length,
      pendingOrders: orders.filter((o) => o.status === 'pending_review' || o.status === 'under_review').length,
      totalUsdtVolume: totalUsdt,
      totalLydVolume: totalLyd,
      buyRate: rates.buy_rate,
      sellRate: rates.sell_rate,
      lastRateUpdate: rates.last_fetched_at,
    };
  },

  // --- Support Messages ---
  async createSupportMessage(input: {
    name: string;
    phone: string;
    subject: string;
    message: string;
  }): Promise<SupportMessage> {
    const now = new Date().toISOString();
    const record: SupportMessage = {
      id: crypto.randomUUID(),
      name: input.name,
      phone: input.phone,
      subject: input.subject,
      message: input.message,
      status: 'open',
      admin_reply_note: null,
      created_at: now,
      updated_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('support_messages')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as SupportMessage;
    }
    const store = readLocalStore();
    if (!store.support_messages) store.support_messages = [];
    store.support_messages.push(record);
    writeLocalStore(store);
    return record;
  },

  async listSupportMessages(limit = 100): Promise<SupportMessage[]> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('support_messages')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      return (data || []) as SupportMessage[];
    }
    const store = readLocalStore();
    return [...(store.support_messages || [])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  },

  async updateSupportMessage(
    id: string,
    patch: { status?: SupportMessage['status']; admin_reply_note?: string | null }
  ): Promise<SupportMessage | null> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('support_messages')
        .update({ ...patch, updated_at: now })
        .eq('id', id)
        .select()
        .single();
      return (data as SupportMessage) || null;
    }
    const store = readLocalStore();
    if (!store.support_messages) store.support_messages = [];
    const idx = store.support_messages.findIndex((m) => m.id === id);
    if (idx === -1) return null;
    store.support_messages[idx] = {
      ...store.support_messages[idx],
      ...patch,
      updated_at: now,
    };
    writeLocalStore(store);
    return store.support_messages[idx];
  },

  async getSupportMessageById(id: string): Promise<SupportMessage | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('support_messages')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      return (data as SupportMessage) || null;
    }
    const store = readLocalStore();
    return (store.support_messages || []).find((m) => m.id === id) || null;
  },

  async mutateSupportChat<T>(fn: () => Promise<T> | T): Promise<T> {
    const g = globalThis as unknown as { __zarnixSupportMutex?: Promise<unknown> };
    const prev = g.__zarnixSupportMutex || Promise.resolve();
    let result!: T;
    const run = prev
      .catch(() => undefined)
      .then(async () => {
        result = await fn();
      });
    g.__zarnixSupportMutex = run;
    await run;
    return result;
  },

  async getPrivateSupportThreadByOwner(
    ownerKey: string,
    markRead = false
  ): Promise<PublicSupportChatThread | null> {
    const rows = await this.listSupportMessages(500);
    for (const row of rows) {
      const meta = parseSupportChatMeta(row.admin_reply_note);
      if (meta && safeOwnerMatch(meta.owner_key, ownerKey)) {
        if (markRead && meta.unread_by_user > 0) {
          return this.mutateSupportChat(async () => {
            const freshRow = (await this.getSupportMessageById(row.id)) || row;
            const freshMeta = parseSupportChatMeta(freshRow.admin_reply_note);
            if (!freshMeta || !safeOwnerMatch(freshMeta.owner_key, ownerKey)) {
              return toPublicSupportThread(row, meta);
            }
            if (freshMeta.unread_by_user === 0) {
              return toPublicSupportThread(freshRow, freshMeta);
            }
            const nextMeta: SupportChatMeta = {
              ...freshMeta,
              unread_by_user: 0,
            };
            const updated = await this.updateSupportMessage(freshRow.id, {
              admin_reply_note: serializeSupportChatMeta(nextMeta),
            });
            return toPublicSupportThread(updated || freshRow, nextMeta);
          });
        }
        return toPublicSupportThread(row, meta);
      }
    }
    return null;
  },

  async appendCustomerSupportChatMessage(input: {
    ownerKey: string;
    userId: string | null;
    isRegistered: boolean;
    name: string;
    phone: string;
    text: string;
    appName?: string;
  }): Promise<{ thread: PublicSupportChatThread; isFirstMessage: boolean }> {
    return this.mutateSupportChat(async () => {
      const now = new Date().toISOString();
      const rows = await this.listSupportMessages(500);
      let existingRow: SupportMessage | null = null;
      let existingMeta: SupportChatMeta | null = null;
      for (const row of rows) {
        const meta = parseSupportChatMeta(row.admin_reply_note);
        if (meta && safeOwnerMatch(meta.owner_key, input.ownerKey)) {
          existingRow = row;
          existingMeta = meta;
          break;
        }
      }

      const clippedText = input.text.trim().slice(0, 1500);
      const userTurn: SupportChatTurn = {
        id: crypto.randomUUID(),
        sender: 'user',
        sender_name: input.name,
        text: clippedText,
        created_at: now,
      };

      if (!existingRow || !existingMeta) {
        const welcomeTime = new Date(Date.now() + 1).toISOString();
        const welcomeTurn: SupportChatTurn = {
          id: crypto.randomUUID(),
          sender: 'welcome',
          sender_name: `فريق دعم ${input.appName || 'ZarnixPay'}`,
          text: buildWelcomeGreetingText(input.name, false, input.appName || 'ZarnixPay'),
          created_at: welcomeTime,
        };
        const meta: SupportChatMeta = {
          __chat_v1: true,
          owner_key: input.ownerKey,
          user_id: input.userId,
          is_registered: input.isRegistered,
          unread_by_admin: 1,
          unread_by_user: 0,
          turns: [userTurn, welcomeTurn],
        };
        const rowId = crypto.randomUUID();
        const record: SupportMessage = {
          id: rowId,
          name: input.name,
          phone: input.phone,
          subject: 'محادثة دعم مباشر',
          message: clippedText.slice(0, 500),
          status: 'open',
          admin_reply_note: serializeSupportChatMeta(meta),
          created_at: now,
          updated_at: now,
        };
        if (isSupabaseConfigured()) {
          const { data, error } = await getSupabaseAdmin()!
            .from('support_messages')
            .insert(record)
            .select()
            .single();
          if (error) throw new Error(error.message);
          return {
            thread: toPublicSupportThread(data as SupportMessage, meta),
            isFirstMessage: true,
          };
        }
        const store = readLocalStore();
        if (!store.support_messages) store.support_messages = [];
        store.support_messages.push(record);
        writeLocalStore(store);
        return {
          thread: toPublicSupportThread(record, meta),
          isFirstMessage: true,
        };
      }

      const wasResolved = existingRow.status === 'resolved';
      const nextTurns: SupportChatTurn[] = [...existingMeta.turns, userTurn];
      if (wasResolved) {
        nextTurns.push({
          id: crypto.randomUUID(),
          sender: 'welcome',
          sender_name: `فريق دعم ${input.appName || 'ZarnixPay'}`,
          text: buildWelcomeGreetingText(
            existingRow.name || input.name,
            true,
            input.appName || 'ZarnixPay'
          ),
          created_at: new Date(Date.now() + 1).toISOString(),
        });
      }

      const nextMeta: SupportChatMeta = {
        ...existingMeta,
        user_id: existingMeta.user_id || input.userId,
        is_registered: existingMeta.is_registered || input.isRegistered,
        unread_by_admin: existingMeta.unread_by_admin + 1,
        unread_by_user: 0,
        turns: nextTurns.slice(-150),
      };

      const nextStatus: SupportMessage['status'] = wasResolved ? 'open' : existingRow.status;
      if (isSupabaseConfigured()) {
        const { data, error } = await getSupabaseAdmin()!
          .from('support_messages')
          .update({
            message: clippedText.slice(0, 500),
            status: nextStatus,
            admin_reply_note: serializeSupportChatMeta(nextMeta),
            updated_at: now,
          })
          .eq('id', existingRow.id)
          .select()
          .single();
        if (error) throw new Error(error.message);
        return {
          thread: toPublicSupportThread(data as SupportMessage, nextMeta),
          isFirstMessage: false,
        };
      }
      const store = readLocalStore();
      if (!store.support_messages) store.support_messages = [];
      const idx = store.support_messages.findIndex((m) => m.id === existingRow.id);
      if (idx >= 0) {
        store.support_messages[idx] = {
          ...store.support_messages[idx],
          message: clippedText.slice(0, 500),
          status: nextStatus,
          admin_reply_note: serializeSupportChatMeta(nextMeta),
          updated_at: now,
        };
        writeLocalStore(store);
        return {
          thread: toPublicSupportThread(store.support_messages[idx], nextMeta),
          isFirstMessage: false,
        };
      }
      return {
        thread: toPublicSupportThread(existingRow, nextMeta),
        isFirstMessage: false,
      };
    });
  },

  async appendAdminSupportChatReply(input: {
    id: string;
    adminName: string;
    reply: string;
    status?: SupportMessage['status'];
  }): Promise<{
    row: SupportMessage;
    thread: AdminSupportChatThread;
    userId: string | null;
  } | null> {
    return this.mutateSupportChat(async () => {
      const existing = await this.getSupportMessageById(input.id);
      if (!existing) return null;

      const now = new Date().toISOString();
      const existingMeta = parseSupportChatMeta(existing.admin_reply_note);
      const replyTurn: SupportChatTurn = {
        id: crypto.randomUUID(),
        sender: 'admin',
        sender_name: input.adminName.trim() || 'الدعم الفني',
        text: input.reply.trim().slice(0, 2000),
        created_at: now,
      };

      let nextMeta: SupportChatMeta;
      if (existingMeta) {
        nextMeta = {
          ...existingMeta,
          unread_by_admin: 0,
          unread_by_user: existingMeta.unread_by_user + 1,
          turns: [...existingMeta.turns, replyTurn].slice(-150),
        };
      } else {
        const legacyTurns: SupportChatTurn[] = [
          {
            id: `${existing.id}:init`,
            sender: 'user',
            sender_name: existing.name,
            text: existing.message,
            created_at: existing.created_at,
          },
        ];
        if (existing.admin_reply_note && existing.admin_reply_note.trim()) {
          legacyTurns.push({
            id: `${existing.id}:legacy-note`,
            sender: 'admin',
            sender_name: 'الدعم الفني',
            text: existing.admin_reply_note.trim(),
            created_at: existing.updated_at,
          });
        }
        legacyTurns.push(replyTurn);
        nextMeta = {
          __chat_v1: true,
          owner_key: `legacy:${existing.id}`,
          user_id: null,
          is_registered: false,
          unread_by_admin: 0,
          unread_by_user: 1,
          turns: legacyTurns,
        };
      }

      const nextStatus: SupportMessage['status'] =
        input.status || (existing.status === 'resolved' ? 'resolved' : 'in_progress');
      const updated = await this.updateSupportMessage(existing.id, {
        status: nextStatus,
        admin_reply_note: serializeSupportChatMeta(nextMeta),
      });
      const finalRow = updated || {
        ...existing,
        status: nextStatus,
        admin_reply_note: serializeSupportChatMeta(nextMeta),
        updated_at: now,
      };
      return {
        row: finalRow,
        thread: toAdminSupportThread(finalRow),
        userId: nextMeta.user_id,
      };
    });
  },

  async updateAdminSupportThreadState(input: {
    id: string;
    status?: SupportMessage['status'];
    markRead?: boolean;
    plainNote?: string;
  }): Promise<{ row: SupportMessage; thread: AdminSupportChatThread } | null> {
    return this.mutateSupportChat(async () => {
      const existing = await this.getSupportMessageById(input.id);
      if (!existing) return null;

      const meta = parseSupportChatMeta(existing.admin_reply_note);
      const patch: { status?: SupportMessage['status']; admin_reply_note?: string | null } = {};
      if (input.status) {
        patch.status = input.status;
      }
      if (meta) {
        if (input.markRead && meta.unread_by_admin > 0) {
          patch.admin_reply_note = serializeSupportChatMeta({
            ...meta,
            unread_by_admin: 0,
          });
        }
      } else if (typeof input.plainNote === 'string') {
        patch.admin_reply_note = input.plainNote.trim() || null;
      }

      if (Object.keys(patch).length === 0) {
        return { row: existing, thread: toAdminSupportThread(existing) };
      }

      const updated = await this.updateSupportMessage(existing.id, patch);
      const finalRow = updated || existing;
      return { row: finalRow, thread: toAdminSupportThread(finalRow) };
    });
  },

  // --- Custom & Built-in Admin Roles (RBAC) ---
  async listAdminRoles(): Promise<AdminRoleDefinition[]> {
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('admin_roles')
        .select('*')
        .order('is_system', { ascending: false })
        .order('created_at', { ascending: true });
      const rows = (data || []) as AdminRoleDefinition[];
      if (rows.length > 0) return rows;

      const defaults = defaultAdminRoles();
      const { data: seeded } = await sb
        .from('admin_roles')
        .upsert(defaults, { onConflict: 'slug', ignoreDuplicates: true })
        .select('*');
      return ((seeded && seeded.length > 0 ? seeded : defaults) as AdminRoleDefinition[]);
    }
    const store = readLocalStore();
    if (!store.admin_roles || store.admin_roles.length === 0) {
      store.admin_roles = defaultAdminRoles();
      writeLocalStore(store);
    } else {
      let dirty = false;
      store.admin_roles = store.admin_roles.map((role) => {
        if (
          role.slug === 'admin' &&
          role.is_system &&
          Array.isArray(role.permissions_json) &&
          !role.permissions_json.includes('referrals') &&
          role.permissions_json.includes('audit')
        ) {
          dirty = true;
          return {
            ...role,
            permissions_json: [...role.permissions_json, 'referrals'],
            updated_at: new Date().toISOString(),
          };
        }
        return role;
      });
      if (dirty) writeLocalStore(store);
    }
    return [...store.admin_roles];
  },

  async getAdminRoleById(id: string): Promise<AdminRoleDefinition | null> {
    const roles = await this.listAdminRoles();
    return roles.find((r) => r.id === id) || null;
  },

  async getAdminRoleBySlug(slug: string): Promise<AdminRoleDefinition | null> {
    const clean = slug.trim().toLowerCase();
    const roles = await this.listAdminRoles();
    return roles.find((r) => r.slug.toLowerCase() === clean) || null;
  },

  async createAdminRole(input: {
    slug: string;
    name_ar: string;
    description_ar?: string;
    permissions_json: AdminPermission[];
  }): Promise<AdminRoleDefinition> {
    const now = new Date().toISOString();
    const safePerms = Array.from(
      new Set(
        input.permissions_json.filter((p): p is AdminPermission =>
          STAFF_ASSIGNABLE_PERMISSIONS.includes(p)
        )
      )
    );
    const record: AdminRoleDefinition = {
      id: crypto.randomUUID(),
      slug: input.slug.trim().toLowerCase(),
      name_ar: input.name_ar.trim(),
      description_ar: (input.description_ar || '').trim(),
      permissions_json: safePerms,
      is_system: false,
      created_at: now,
      updated_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('admin_roles')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as AdminRoleDefinition;
    }
    const store = readLocalStore();
    if (!store.admin_roles || store.admin_roles.length === 0) {
      store.admin_roles = defaultAdminRoles();
    }
    store.admin_roles.push(record);
    writeLocalStore(store);
    return record;
  },

  async updateAdminRole(
    id: string,
    patch: Partial<Pick<AdminRoleDefinition, 'name_ar' | 'description_ar' | 'permissions_json'>>
  ): Promise<AdminRoleDefinition | null> {
    const now = new Date().toISOString();
    const safePerms = patch.permissions_json
      ? Array.from(
          new Set(
            patch.permissions_json.filter((p): p is AdminPermission =>
              STAFF_ASSIGNABLE_PERMISSIONS.includes(p)
            )
          )
        )
      : undefined;

    if (isSupabaseConfigured()) {
      const updatePayload: Record<string, unknown> = { updated_at: now };
      if (patch.name_ar !== undefined) updatePayload.name_ar = patch.name_ar.trim();
      if (patch.description_ar !== undefined) updatePayload.description_ar = patch.description_ar.trim();
      if (safePerms !== undefined) updatePayload.permissions_json = safePerms;

      const { data } = await getSupabaseAdmin()!
        .from('admin_roles')
        .update(updatePayload)
        .eq('id', id)
        .select()
        .maybeSingle();
      const updated = data as AdminRoleDefinition | null;
      if (updated && safePerms !== undefined) {
        await getSupabaseAdmin()!
          .from('admin_staff')
          .update({ permissions_json: safePerms, updated_at: now })
          .eq('role', updated.slug);
      }
      return updated;
    }

    const store = readLocalStore();
    if (!store.admin_roles || store.admin_roles.length === 0) {
      store.admin_roles = defaultAdminRoles();
    }
    const idx = store.admin_roles.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    const current = store.admin_roles[idx];
    const updated: AdminRoleDefinition = {
      ...current,
      ...(patch.name_ar !== undefined ? { name_ar: patch.name_ar.trim() } : {}),
      ...(patch.description_ar !== undefined ? { description_ar: patch.description_ar.trim() } : {}),
      ...(safePerms !== undefined ? { permissions_json: safePerms } : {}),
      updated_at: now,
    };
    store.admin_roles[idx] = updated;
    if (safePerms !== undefined && store.admin_staff) {
      store.admin_staff = store.admin_staff.map((s) =>
        s.role === updated.slug ? { ...s, permissions_json: safePerms, updated_at: now } : s
      );
    }
    writeLocalStore(store);
    return updated;
  },

  async deleteAdminRole(id: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const { error } = await getSupabaseAdmin()!
        .from('admin_roles')
        .delete()
        .eq('id', id)
        .eq('is_system', false);
      if (error) throw new Error(error.message);
      return;
    }
    const store = readLocalStore();
    store.admin_roles = (store.admin_roles || []).filter((r) => r.id !== id || r.is_system);
    writeLocalStore(store);
  },

  // --- Isolated Staff Accounts & Admin Sessions ---
  async listAdminStaff(): Promise<AdminStaff[]> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('admin_staff')
        .select('*')
        .order('created_at', { ascending: false });
      return (data || []) as AdminStaff[];
    }
    return [...(readLocalStore().admin_staff || [])].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
  },

  async getAdminStaffById(id: string): Promise<AdminStaff | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('admin_staff')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      return data as AdminStaff | null;
    }
    return (readLocalStore().admin_staff || []).find((s) => s.id === id) || null;
  },

  async getAdminStaffByUsername(username: string): Promise<AdminStaff | null> {
    const clean = username.trim().toLowerCase();
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('admin_staff')
        .select('*')
        .eq('username', clean)
        .maybeSingle();
      return data as AdminStaff | null;
    }
    return (readLocalStore().admin_staff || []).find((s) => s.username.toLowerCase() === clean) || null;
  },

  async createAdminStaff(input: {
    full_name: string;
    username: string;
    password_hash: string;
    role: StaffRole;
    permissions_json: AdminPermission[];
  }): Promise<AdminStaff> {
    const now = new Date().toISOString();
    const record: AdminStaff = {
      id: crypto.randomUUID(),
      full_name: input.full_name.trim(),
      username: input.username.trim().toLowerCase(),
      password_hash: input.password_hash,
      role: input.role,
      permissions_json: input.permissions_json.filter((p) => p !== 'staff'),
      is_active: true,
      last_login_at: null,
      created_at: now,
      updated_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('admin_staff')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as AdminStaff;
    }
    const store = readLocalStore();
    if (!store.admin_staff) store.admin_staff = [];
    store.admin_staff.push(record);
    writeLocalStore(store);
    return record;
  },

  async updateAdminStaff(
    id: string,
    patch: Partial<Pick<AdminStaff, 'full_name' | 'password_hash' | 'role' | 'permissions_json' | 'is_active' | 'last_login_at'>>
  ): Promise<AdminStaff | null> {
    const now = new Date().toISOString();
    const safePatch = {
      ...patch,
      ...(patch.permissions_json
        ? { permissions_json: patch.permissions_json.filter((p) => p !== 'staff') }
        : {}),
      updated_at: now,
    };
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('admin_staff')
        .update(safePatch)
        .eq('id', id)
        .select()
        .maybeSingle();
      return data as AdminStaff | null;
    }
    const store = readLocalStore();
    if (!store.admin_staff) store.admin_staff = [];
    const idx = store.admin_staff.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    store.admin_staff[idx] = { ...store.admin_staff[idx], ...safePatch };
    writeLocalStore(store);
    return store.admin_staff[idx];
  },

  async deleteAdminStaff(id: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { error: sessErr } = await sb.from('admin_sessions').delete().eq('staff_id', id);
      if (sessErr) throw new Error(sessErr.message);

      const { error } = await sb.from('admin_staff').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return;
    }
    const store = readLocalStore();
    store.admin_staff = (store.admin_staff || []).filter((s) => s.id !== id);
    store.admin_sessions = (store.admin_sessions || []).filter((sess) => sess.staff_id !== id);
    writeLocalStore(store);
  },

  async createAdminSession(
    session: Omit<AdminSession, 'id' | 'created_at' | 'revoked_at'>
  ): Promise<AdminSession> {
    const record: AdminSession = {
      id: crypto.randomUUID(),
      ...session,
      revoked_at: null,
      created_at: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('admin_sessions')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as AdminSession;
    }
    const store = readLocalStore();
    if (!store.admin_sessions) store.admin_sessions = [];
    store.admin_sessions.push(record);
    writeLocalStore(store);
    return record;
  },

  async getAdminSessionByTokenHash(tokenHash: string): Promise<AdminSession | null> {
    if (isSupabaseConfigured()) {
      const { data } = await getSupabaseAdmin()!
        .from('admin_sessions')
        .select('*')
        .eq('token_hash', tokenHash)
        .is('revoked_at', null)
        .maybeSingle();
      return data as AdminSession | null;
    }
    return (
      (readLocalStore().admin_sessions || []).find(
        (s) => s.token_hash === tokenHash && !s.revoked_at
      ) || null
    );
  },

  async revokeAdminSession(tokenHash: string): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      await getSupabaseAdmin()!
        .from('admin_sessions')
        .update({ revoked_at: now })
        .eq('token_hash', tokenHash);
      return;
    }
    const store = readLocalStore();
    if (!store.admin_sessions) return;
    store.admin_sessions = store.admin_sessions.map((s) =>
      s.token_hash === tokenHash ? { ...s, revoked_at: now } : s
    );
    writeLocalStore(store);
  },

  async revokeStaffSessions(staffId: string): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      await getSupabaseAdmin()!
        .from('admin_sessions')
        .update({ revoked_at: now })
        .eq('staff_id', staffId)
        .is('revoked_at', null);
      return;
    }
    const store = readLocalStore();
    if (!store.admin_sessions) return;
    store.admin_sessions = store.admin_sessions.map((s) =>
      s.staff_id === staffId && !s.revoked_at ? { ...s, revoked_at: now } : s
    );
    writeLocalStore(store);
  },

  // --- Site Traffic & PWA Analytics (Zero-Migration Storage inside site_content / LocalStore) ---
  async getSiteAnalyticsStore(): Promise<SiteAnalyticsStore> {
    const g = globalThis as unknown as {
      __zarnixAnalyticsCache?: {
        store: SiteAnalyticsStore;
        loaded: boolean;
        lastPersistedAt: number;
        persistQueue?: Promise<void>;
      };
    };

    if (g.__zarnixAnalyticsCache?.loaded) {
      return g.__zarnixAnalyticsCache.store;
    }

    let loadedStore: SiteAnalyticsStore | null = null;
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const pages = (data?.public_pages_json || {}) as Record<string, unknown>;
      const raw = pages.__site_analytics as Partial<SiteAnalyticsStore> | undefined;
      if (raw && typeof raw === 'object') {
        loadedStore = {
          ...createInitialSiteAnalyticsStore(),
          ...raw,
          pwaInstallsByOs: {
            android: raw.pwaInstallsByOs?.android || 0,
            ios: raw.pwaInstallsByOs?.ios || 0,
            desktop: raw.pwaInstallsByOs?.desktop || 0,
            other: raw.pwaInstallsByOs?.other || 0,
          },
          daily: raw.daily && typeof raw.daily === 'object' ? raw.daily : {},
          activeSessions:
            raw.activeSessions && typeof raw.activeSessions === 'object' ? raw.activeSessions : {},
          referrerDomains:
            raw.referrerDomains && typeof raw.referrerDomains === 'object' ? raw.referrerDomains : {},
          knownVisitorIds: Array.isArray(raw.knownVisitorIds) ? raw.knownVisitorIds : [],
          pwaInstalledVisitorIds: Array.isArray(raw.pwaInstalledVisitorIds)
            ? raw.pwaInstalledVisitorIds
            : [],
          recentEvents: Array.isArray(raw.recentEvents) ? raw.recentEvents : [],
        };
      }
    } else {
      const local = readLocalStore();
      if (local.site_analytics && typeof local.site_analytics === 'object') {
        loadedStore = {
          ...createInitialSiteAnalyticsStore(),
          ...local.site_analytics,
          pwaInstallsByOs: {
            android: local.site_analytics.pwaInstallsByOs?.android || 0,
            ios: local.site_analytics.pwaInstallsByOs?.ios || 0,
            desktop: local.site_analytics.pwaInstallsByOs?.desktop || 0,
            other: local.site_analytics.pwaInstallsByOs?.other || 0,
          },
          daily: local.site_analytics.daily || {},
          activeSessions: local.site_analytics.activeSessions || {},
          referrerDomains: local.site_analytics.referrerDomains || {},
          knownVisitorIds: local.site_analytics.knownVisitorIds || [],
          pwaInstalledVisitorIds: local.site_analytics.pwaInstalledVisitorIds || [],
          recentEvents: local.site_analytics.recentEvents || [],
        };
      }
    }

    const finalStore = loadedStore || createInitialSiteAnalyticsStore();
    g.__zarnixAnalyticsCache = {
      store: finalStore,
      loaded: true,
      lastPersistedAt: Date.now(),
    };
    return finalStore;
  },

  async saveSiteAnalyticsStore(store: SiteAnalyticsStore): Promise<void> {
    const g = globalThis as unknown as {
      __zarnixAnalyticsCache?: {
        store: SiteAnalyticsStore;
        loaded: boolean;
        lastPersistedAt: number;
        persistQueue?: Promise<void>;
      };
    };

    const runPersist = async () => {
      const snapshot: SiteAnalyticsStore = {
        ...store,
        updatedAt: new Date().toISOString(),
      };
      if (isSupabaseConfigured()) {
        await this.getSiteContent();
        const sb = getSupabaseAdmin()!;
        const { data } = await sb
          .from('site_content')
          .select('public_pages_json')
          .eq('id', 'default')
          .maybeSingle();
        const existingPages = ((data?.public_pages_json || {}) as Record<string, unknown>);
        const mergedPages = {
          ...DEFAULT_PUBLIC_PAGES,
          ...existingPages,
          __site_analytics: snapshot,
        };
        await sb
          .from('site_content')
          .update({ public_pages_json: mergedPages, updated_at: new Date().toISOString() })
          .eq('id', 'default');
      } else {
        const local = readLocalStore();
        local.site_analytics = snapshot;
        writeLocalStore(local);
      }
      if (g.__zarnixAnalyticsCache) {
        g.__zarnixAnalyticsCache.lastPersistedAt = Date.now();
      }
    };

    if (!g.__zarnixAnalyticsCache) {
      g.__zarnixAnalyticsCache = {
        store,
        loaded: true,
        lastPersistedAt: 0,
      };
    }

    const prev = g.__zarnixAnalyticsCache.persistQueue || Promise.resolve();
    const next = prev.catch(() => undefined).then(runPersist);
    g.__zarnixAnalyticsCache.persistQueue = next;
    await next;
  },

  async recordAnalyticsEvent(input: {
    visitorId: string;
    sessionId: string;
    eventType: 'pageview' | 'heartbeat' | 'pwa_install';
    isNewSession?: boolean;
    path: string;
    source: TrafficSourceKey;
    deviceType: AnalyticsDeviceType;
    os: AnalyticsOsType;
    isStandalone: boolean;
    referrerDomain: string | null;
  }): Promise<void> {
    const analytics = await this.getSiteAnalyticsStore();
    const g = globalThis as unknown as {
      __zarnixAnalyticsCache?: {
        store: SiteAnalyticsStore;
        loaded: boolean;
        lastPersistedAt: number;
      };
    };

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const nowMs = nowDate.getTime();
    const { dayKey, hour } = toTripoliDayAndHour(nowDate);

    // Prune active sessions older than 10 minutes
    const SESSION_STALE_MS = 10 * 60 * 1000;
    for (const [sid, sess] of Object.entries(analytics.activeSessions)) {
      const seenMs = new Date(sess.lastSeenAt).getTime();
      if (!Number.isFinite(seenMs) || nowMs - seenMs > SESSION_STALE_MS) {
        delete analytics.activeSessions[sid];
      }
    }

    // Prune daily buckets older than 92 days
    const dayKeys = Object.keys(analytics.daily).sort();
    if (dayKeys.length > 92) {
      for (const oldKey of dayKeys.slice(0, dayKeys.length - 92)) {
        delete analytics.daily[oldKey];
      }
    }

    if (!analytics.daily[dayKey]) {
      analytics.daily[dayKey] = createEmptyDayBucket(dayKey);
    }
    const dayBucket = analytics.daily[dayKey];
    if (!Array.isArray(dayBucket.hourlyVisits) || dayBucket.hourlyVisits.length !== 24) {
      dayBucket.hourlyVisits = Array.from({ length: 24 }, (_, idx) =>
        Array.isArray(dayBucket.hourlyVisits) ? Number(dayBucket.hourlyVisits[idx] || 0) : 0
      );
    }

    const pushKnownVisitor = (vid: string) => {
      if (!analytics.knownVisitorIds.includes(vid)) {
        analytics.knownVisitorIds.push(vid);
        if (analytics.knownVisitorIds.length > 15000) {
          const overflow = analytics.knownVisitorIds.length - 15000;
          analytics.knownVisitorIds = analytics.knownVisitorIds.slice(overflow);
          analytics.extraArchivedUniqueVisitors += overflow;
        }
      }
      if (!dayBucket.uniqueVisitorIds.includes(vid) && dayBucket.uniqueVisitorIds.length < 8000) {
        dayBucket.uniqueVisitorIds.push(vid);
      }
    };

    const existingSession = analytics.activeSessions[input.sessionId];
    let forcePersist = false;

    if (input.eventType === 'pwa_install') {
      pushKnownVisitor(input.visitorId);
      if (!analytics.pwaInstalledVisitorIds.includes(input.visitorId)) {
        analytics.pwaInstalledVisitorIds.push(input.visitorId);
        if (analytics.pwaInstalledVisitorIds.length > 15000) {
          const overflow = analytics.pwaInstalledVisitorIds.length - 15000;
          analytics.pwaInstalledVisitorIds = analytics.pwaInstalledVisitorIds.slice(overflow);
          analytics.extraArchivedPwaInstalls += overflow;
        }
        const osBucket: 'android' | 'ios' | 'desktop' | 'other' =
          input.os === 'android'
            ? 'android'
            : input.os === 'ios'
              ? 'ios'
              : input.os === 'windows' || input.os === 'macos' || input.os === 'linux'
                ? 'desktop'
                : 'other';
        analytics.pwaInstallsByOs[osBucket] = (analytics.pwaInstallsByOs[osBucket] || 0) + 1;
        dayBucket.pwaInstalls = (dayBucket.pwaInstalls || 0) + 1;

        analytics.recentEvents.unshift({
          id: crypto.randomUUID(),
          type: 'pwa_install',
          path: input.path,
          source: input.isStandalone ? 'pwa' : input.source,
          deviceType: input.deviceType,
          os: input.os,
          isPwa: true,
          referrerDomain: input.referrerDomain,
          createdAt: nowIso,
        });
        analytics.recentEvents = analytics.recentEvents.slice(0, 35);
        forcePersist = true;
      }
      if (existingSession) {
        existingSession.isPwa = true;
        existingSession.lastSeenAt = nowIso;
      }
    } else if (input.eventType === 'pageview') {
      pushKnownVisitor(input.visitorId);

      const isFirstHitOfSession = Boolean(input.isNewSession) || !existingSession;
      analytics.totalPageViewsAllTime += 1;
      dayBucket.pageViews += 1;
      dayBucket.pages[input.path] = (dayBucket.pages[input.path] || 0) + 1;

      if (isFirstHitOfSession) {
        analytics.totalVisitsAllTime += 1;
        dayBucket.visits += 1;
        dayBucket.hourlyVisits[hour] = (dayBucket.hourlyVisits[hour] || 0) + 1;
        dayBucket.sources[input.source] = (dayBucket.sources[input.source] || 0) + 1;
        dayBucket.devices[input.deviceType] = (dayBucket.devices[input.deviceType] || 0) + 1;
        dayBucket.osCounts[input.os] = (dayBucket.osCounts[input.os] || 0) + 1;
        if (input.isStandalone || input.source === 'pwa') {
          dayBucket.pwaVisits = (dayBucket.pwaVisits || 0) + 1;
        }
        if (input.referrerDomain) {
          analytics.referrerDomains[input.referrerDomain] =
            (analytics.referrerDomains[input.referrerDomain] || 0) + 1;
          const entries = Object.entries(analytics.referrerDomains);
          if (entries.length > 50) {
            analytics.referrerDomains = Object.fromEntries(
              entries.sort((a, b) => b[1] - a[1]).slice(0, 40)
            );
          }
        }

        analytics.recentEvents.unshift({
          id: crypto.randomUUID(),
          type: 'visit',
          path: input.path,
          source: input.source,
          deviceType: input.deviceType,
          os: input.os,
          isPwa: input.isStandalone || input.source === 'pwa',
          referrerDomain: input.referrerDomain,
          createdAt: nowIso,
        });
        analytics.recentEvents = analytics.recentEvents.slice(0, 35);
      }

      analytics.activeSessions[input.sessionId] = {
        sessionId: input.sessionId,
        visitorId: input.visitorId,
        currentPath: input.path,
        source: existingSession ? existingSession.source : input.source,
        deviceType: input.deviceType,
        os: input.os,
        isPwa: input.isStandalone || existingSession?.isPwa || false,
        lastSeenAt: nowIso,
        startedAt: existingSession?.startedAt || nowIso,
      };
      forcePersist = true;
    } else {
      // heartbeat
      if (existingSession) {
        existingSession.lastSeenAt = nowIso;
        if (input.path) existingSession.currentPath = input.path;
        if (input.isStandalone) existingSession.isPwa = true;
      } else {
        pushKnownVisitor(input.visitorId);
        analytics.activeSessions[input.sessionId] = {
          sessionId: input.sessionId,
          visitorId: input.visitorId,
          currentPath: input.path,
          source: input.source,
          deviceType: input.deviceType,
          os: input.os,
          isPwa: input.isStandalone,
          lastSeenAt: nowIso,
          startedAt: nowIso,
        };
      }
      const lastPersistedAt = g.__zarnixAnalyticsCache?.lastPersistedAt || 0;
      if (nowMs - lastPersistedAt >= 25_000) {
        forcePersist = true;
      }
    }

    analytics.updatedAt = nowIso;
    if (forcePersist) {
      await this.saveSiteAnalyticsStore(analytics);
    }
  },

  async getAdminAnalyticsSummary(range: AnalyticsRange = '7d'): Promise<AdminAnalyticsResponse> {
    const analytics = await this.getSiteAnalyticsStore();
    const now = new Date();
    const nowMs = now.getTime();
    const { dayKey: todayKey } = toTripoliDayAndHour(now);

    const LIVE_WINDOW_MS = 3 * 60 * 1000;
    const liveSessionsList = Object.values(analytics.activeSessions)
      .filter((sess) => {
        const ts = new Date(sess.lastSeenAt).getTime();
        return Number.isFinite(ts) && nowMs - ts <= LIVE_WINDOW_MS;
      })
      .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));

    const livePwaCount = liveSessionsList.filter((s) => s.isPwa).length;
    const liveBrowserCount = Math.max(0, liveSessionsList.length - livePwaCount);

    const daysCount = range === 'today' ? 1 : range === '7d' ? 7 : range === '30d' ? 30 : 90;
    const rangeKeys: string[] = [];
    for (let offset = daysCount - 1; offset >= 0; offset -= 1) {
      const d = new Date(nowMs - offset * 24 * 60 * 60 * 1000);
      const { dayKey } = toTripoliDayAndHour(d);
      if (!rangeKeys.includes(dayKey)) rangeKeys.push(dayKey);
    }

    const uniqueVisitorsSet = new Set<string>();
    const hourlyTotals = Array.from({ length: 24 }, () => 0);
    const sourceTotals: Record<string, number> = {};
    const deviceTotals: Record<string, number> = {};
    const osTotals: Record<string, number> = {};
    const pageTotals: Record<string, number> = {};

    let visitsInRange = 0;
    let pageViewsInRange = 0;
    let pwaVisitsInRange = 0;
    let pwaInstallsInRange = 0;

    const dailySeries = rangeKeys.map((key) => {
      const bucket = analytics.daily[key];
      const [, mm, dd] = key.split('-');
      const label = dd && mm ? `${dd}/${mm}` : key;
      if (!bucket) {
        return {
          date: key,
          label,
          visits: 0,
          uniqueVisitors: 0,
          pageViews: 0,
          pwaVisits: 0,
          pwaInstalls: 0,
        };
      }

      visitsInRange += Number(bucket.visits || 0);
      pageViewsInRange += Number(bucket.pageViews || 0);
      pwaVisitsInRange += Number(bucket.pwaVisits || 0);
      pwaInstallsInRange += Number(bucket.pwaInstalls || 0);

      for (const vid of bucket.uniqueVisitorIds || []) {
        uniqueVisitorsSet.add(vid);
      }
      for (let h = 0; h < 24; h += 1) {
        hourlyTotals[h] += Number(bucket.hourlyVisits?.[h] || 0);
      }
      for (const [k, v] of Object.entries(bucket.sources || {})) {
        sourceTotals[k] = (sourceTotals[k] || 0) + Number(v || 0);
      }
      for (const [k, v] of Object.entries(bucket.devices || {})) {
        deviceTotals[k] = (deviceTotals[k] || 0) + Number(v || 0);
      }
      for (const [k, v] of Object.entries(bucket.osCounts || {})) {
        osTotals[k] = (osTotals[k] || 0) + Number(v || 0);
      }
      for (const [k, v] of Object.entries(bucket.pages || {})) {
        pageTotals[k] = (pageTotals[k] || 0) + Number(v || 0);
      }

      return {
        date: key,
        label,
        visits: Number(bucket.visits || 0),
        uniqueVisitors: Array.isArray(bucket.uniqueVisitorIds) ? bucket.uniqueVisitorIds.length : 0,
        pageViews: Number(bucket.pageViews || 0),
        pwaVisits: Number(bucket.pwaVisits || 0),
        pwaInstalls: Number(bucket.pwaInstalls || 0),
      };
    });

    const totalHourlyVisits = hourlyTotals.reduce((a, b) => a + b, 0);
    let peakHour = 12;
    let peakHourVisits = 0;
    for (let h = 0; h < 24; h += 1) {
      if (hourlyTotals[h] > peakHourVisits) {
        peakHourVisits = hourlyTotals[h];
        peakHour = h;
      }
    }

    const hourlyDistribution = hourlyTotals.map((count, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      visits: count,
      sharePercent: totalHourlyVisits > 0 ? Math.round((count / totalHourlyVisits) * 100) : 0,
    }));

    const sumHours = (start: number, endExclusive: number) => {
      let acc = 0;
      for (let h = start; h < endExclusive; h += 1) acc += hourlyTotals[h] || 0;
      return acc;
    };
    const morningVisits = sumHours(6, 12);
    const afternoonVisits = sumHours(12, 18);
    const eveningVisits = sumHours(18, 24);
    const nightVisits = sumHours(0, 6);

    const periodBreakdown: AdminAnalyticsResponse['periodBreakdown'] = [
      {
        key: 'morning',
        label: 'الفترة الصباحية',
        rangeLabel: '06:00 - 12:00',
        visits: morningVisits,
        sharePercent: totalHourlyVisits > 0 ? Math.round((morningVisits / totalHourlyVisits) * 100) : 0,
      },
      {
        key: 'afternoon',
        label: 'فترة الظهيرة والعصر',
        rangeLabel: '12:00 - 18:00',
        visits: afternoonVisits,
        sharePercent: totalHourlyVisits > 0 ? Math.round((afternoonVisits / totalHourlyVisits) * 100) : 0,
      },
      {
        key: 'evening',
        label: 'الفترة المسائية',
        rangeLabel: '18:00 - 00:00',
        visits: eveningVisits,
        sharePercent: totalHourlyVisits > 0 ? Math.round((eveningVisits / totalHourlyVisits) * 100) : 0,
      },
      {
        key: 'night',
        label: 'منتصف الليل والفجر',
        rangeLabel: '00:00 - 06:00',
        visits: nightVisits,
        sharePercent: totalHourlyVisits > 0 ? Math.round((nightVisits / totalHourlyVisits) * 100) : 0,
      },
    ];

    const totalSourceVisits = Object.values(sourceTotals).reduce((a, b) => a + b, 0);
    const sources: AdminAnalyticsResponse['sources'] = Object.entries(sourceTotals)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => {
        const key = (k in TRAFFIC_SOURCE_LABELS ? k : 'other') as TrafficSourceKey;
        return {
          key,
          label: TRAFFIC_SOURCE_LABELS[key],
          visits: v,
          sharePercent: totalSourceVisits > 0 ? Math.round((v / totalSourceVisits) * 100) : 0,
        };
      });

    const totalDeviceVisits = Object.values(deviceTotals).reduce((a, b) => a + b, 0);
    const devices: AdminAnalyticsResponse['devices'] = (['mobile', 'desktop', 'tablet'] as AnalyticsDeviceType[])
      .map((key) => {
        const visits = deviceTotals[key] || 0;
        return {
          key,
          label: ANALYTICS_DEVICE_LABELS[key],
          visits,
          sharePercent: totalDeviceVisits > 0 ? Math.round((visits / totalDeviceVisits) * 100) : 0,
        };
      })
      .filter((d) => d.visits > 0 || totalDeviceVisits === 0);

    const totalOsVisits = Object.values(osTotals).reduce((a, b) => a + b, 0);
    const osBreakdown: AdminAnalyticsResponse['osBreakdown'] = Object.entries(osTotals)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => {
        const key = (k in ANALYTICS_OS_LABELS ? k : 'other') as AnalyticsOsType;
        return {
          key,
          label: ANALYTICS_OS_LABELS[key],
          visits: v,
          sharePercent: totalOsVisits > 0 ? Math.round((v / totalOsVisits) * 100) : 0,
        };
      });

    const totalTopPages = Object.values(pageTotals).reduce((a, b) => a + b, 0);
    const topPages: AdminAnalyticsResponse['topPages'] = Object.entries(pageTotals)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([pathKey, views]) => ({
        path: pathKey,
        label: getAnalyticsPageLabel(pathKey),
        views,
        sharePercent: totalTopPages > 0 ? Math.round((views / totalTopPages) * 100) : 0,
      }));

    const topReferrerDomains = Object.entries(analytics.referrerDomains || {})
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([domain, visits]) => ({ domain, visits }));

    const todayBucket = analytics.daily[todayKey];
    const pwaInstallsTotal =
      analytics.pwaInstalledVisitorIds.length + (analytics.extraArchivedPwaInstalls || 0);
    const totalUniqueVisitorsAllTime =
      analytics.knownVisitorIds.length + (analytics.extraArchivedUniqueVisitors || 0);

    return {
      range,
      generatedAt: now.toISOString(),
      kpis: {
        liveNowCount: liveSessionsList.length,
        livePwaCount,
        liveBrowserCount,
        uniqueVisitorsInRange: uniqueVisitorsSet.size,
        visitsInRange,
        pageViewsInRange,
        totalUniqueVisitorsAllTime,
        totalVisitsAllTime: analytics.totalVisitsAllTime,
        pwaInstallsTotal,
        pwaInstallsInRange,
        pwaSharePercent: visitsInRange > 0 ? Math.round((pwaVisitsInRange / visitsInRange) * 100) : 0,
        todayVisits: todayBucket?.visits || 0,
        todayUniqueVisitors: todayBucket?.uniqueVisitorIds?.length || 0,
        peakHour,
        peakHourVisits,
      },
      dailySeries,
      hourlyDistribution,
      periodBreakdown,
      sources,
      topReferrerDomains,
      devices,
      osBreakdown,
      pwaByPlatform: {
        android: analytics.pwaInstallsByOs.android || 0,
        ios: analytics.pwaInstallsByOs.ios || 0,
        desktop: analytics.pwaInstallsByOs.desktop || 0,
        other: analytics.pwaInstallsByOs.other || 0,
      },
      topPages,
      liveSessions: liveSessionsList.slice(0, 25).map((s) => ({
        sessionId: s.sessionId,
        currentPath: s.currentPath,
        pathLabel: getAnalyticsPageLabel(s.currentPath),
        source: s.source,
        sourceLabel: TRAFFIC_SOURCE_LABELS[s.source] || TRAFFIC_SOURCE_LABELS.other,
        deviceType: s.deviceType,
        os: s.os,
        isPwa: s.isPwa,
        lastSeenAt: s.lastSeenAt,
      })),
      recentEvents: (analytics.recentEvents || []).slice(0, 20).map((ev) => ({
        id: ev.id,
        type: ev.type,
        path: ev.path,
        pathLabel: getAnalyticsPageLabel(ev.path),
        source: ev.source,
        sourceLabel: TRAFFIC_SOURCE_LABELS[ev.source] || TRAFFIC_SOURCE_LABELS.other,
        deviceType: ev.deviceType,
        os: ev.os,
        isPwa: ev.isPwa,
        referrerDomain: ev.referrerDomain,
        createdAt: ev.createdAt,
      })),
    };
  },

  // --- Internal LYD Wallet Store (Zero-Migration Storage inside site_content / LocalStore) ---
  async getWalletStore(): Promise<WalletStore> {
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const pages = (data?.public_pages_json || {}) as Record<string, unknown>;
      return normalizeWalletStore(pages.__wallet_state as Partial<WalletStore> | undefined);
    }
    return normalizeWalletStore(readLocalStore().wallet_state);
  },

  async saveWalletStore(store: WalletStore): Promise<void> {
    const snapshot: WalletStore = {
      ...store,
      updatedAt: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      await this.getSiteContent();
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const existingPages = ((data?.public_pages_json || {}) as Record<string, unknown>);
      const mergedPages = {
        ...DEFAULT_PUBLIC_PAGES,
        ...existingPages,
        __wallet_state: snapshot,
      };
      const { error } = await sb
        .from('site_content')
        .update({ public_pages_json: mergedPages, updated_at: snapshot.updatedAt })
        .eq('id', 'default');
      if (error) throw new Error(error.message);
      return;
    }
    const local = readLocalStore();
    local.wallet_state = snapshot;
    writeLocalStore(local);
  },

  async mutateWalletStore<T>(fn: (store: WalletStore) => Promise<T> | T): Promise<T> {
    const g = globalThis as unknown as { __zarnixWalletMutex?: Promise<unknown> };
    const prev = g.__zarnixWalletMutex || Promise.resolve();
    let result!: T;
    const run = prev
      .catch(() => undefined)
      .then(async () => {
        const store = await this.getWalletStore();
        result = await fn(store);
        await this.saveWalletStore(store);
      });
    g.__zarnixWalletMutex = run;
    await run;
    return result;
  },

  async getUserWalletBalance(userId: string): Promise<WalletBalanceRecord> {
    const store = await this.getWalletStore();
    return store.balances[userId] || createEmptyBalanceRecord();
  },

  async getAllWalletBalancesMap(): Promise<Record<string, WalletBalanceRecord>> {
    const store = await this.getWalletStore();
    return store.balances;
  },

  async getWalletControlSettings(): Promise<WalletControlSettings> {
    const store = await this.getWalletStore();
    return store.settings;
  },

  async updateWalletControlSettings(
    patch: Partial<WalletControlSettings>
  ): Promise<WalletControlSettings> {
    return this.mutateWalletStore((store) => {
      const now = new Date().toISOString();
      const minTopup =
        patch.min_topup_lyd !== undefined
          ? Math.max(1, roundLyd(Number(patch.min_topup_lyd) || 50))
          : store.settings.min_topup_lyd;
      const maxTopup =
        patch.max_topup_lyd !== undefined
          ? Math.max(minTopup, roundLyd(Number(patch.max_topup_lyd) || 50000))
          : Math.max(minTopup, store.settings.max_topup_lyd);
      store.settings = {
        wallet_topup_enabled:
          typeof patch.wallet_topup_enabled === 'boolean'
            ? patch.wallet_topup_enabled
            : store.settings.wallet_topup_enabled,
        wallet_buy_only:
          typeof patch.wallet_buy_only === 'boolean'
            ? patch.wallet_buy_only
            : store.settings.wallet_buy_only,
        min_topup_lyd: minTopup,
        max_topup_lyd: maxTopup,
        updated_at: now,
      };
      return store.settings;
    });
  },

  async listWalletTopups(filter?: {
    userId?: string;
    status?: WalletTopupStatus;
    limit?: number;
  }): Promise<WalletTopupRequest[]> {
    const store = await this.getWalletStore();
    let list = [...store.topups].sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (filter?.userId) list = list.filter((t) => t.user_id === filter.userId);
    if (filter?.status) list = list.filter((t) => t.status === filter.status);
    if (filter?.limit) list = list.slice(0, filter.limit);
    return list;
  },

  async getWalletTopupById(id: string): Promise<WalletTopupRequest | null> {
    const store = await this.getWalletStore();
    return store.topups.find((t) => t.id === id) || null;
  },

  async listUserWalletTransactions(userId: string, limit = 100): Promise<WalletTransaction[]> {
    const store = await this.getWalletStore();
    return [...store.transactions]
      .filter((tx) => tx.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  },

  async getWalletOrderMeta(orderId: string): Promise<WalletOrderMeta | null> {
    const store = await this.getWalletStore();
    return store.walletOrderMeta[orderId] || null;
  },

  async createWalletTopupRequest(input: {
    idempotencyKey: string;
    userId: string;
    amountLyd: number;
    paymentMethod: 'lypay' | 'onepay' | 'bank_transfer';
    bankAccountId: string | null;
    senderName: string;
    senderBank: string;
    transferReference: string;
    receiptUrl: string;
  }): Promise<{ topup: WalletTopupRequest; deduplicated: boolean }> {
    return this.mutateWalletStore((store) => {
      const existingByKey = store.topups.find(
        (t) => t.idempotency_key === input.idempotencyKey && t.user_id === input.userId
      );
      if (existingByKey) {
        return { topup: existingByKey, deduplicated: true };
      }

      const normalizedRef = input.transferReference.trim().toLowerCase();
      const dupRef = store.topups.find(
        (t) =>
          t.transfer_reference.trim().toLowerCase() === normalizedRef &&
          t.status !== 'rejected'
      );
      if (dupRef) {
        throw new Error('رقم مرجع التحويل مستخدم بالفعل في طلب شحن آخر');
      }

      const now = new Date().toISOString();
      const requestNumber = `WT-${Date.now().toString().slice(-6)}-${crypto.randomInt(100, 999)}`;
      const record: WalletTopupRequest = {
        id: crypto.randomUUID(),
        request_number: requestNumber,
        idempotency_key: input.idempotencyKey,
        user_id: input.userId,
        amount_lyd: roundLyd(input.amountLyd),
        payment_method: input.paymentMethod,
        bank_account_id: input.bankAccountId,
        sender_name: input.senderName.trim(),
        sender_bank: input.senderBank.trim(),
        transfer_reference: input.transferReference.trim(),
        receipt_url: input.receiptUrl,
        status: 'pending_review',
        admin_notes: null,
        reviewed_by: null,
        credited_at: null,
        created_at: now,
        updated_at: now,
      };
      store.topups.unshift(record);
      return { topup: record, deduplicated: false };
    });
  },

  async resubmitWalletTopupRequest(
    id: string,
    userId: string,
    patch: {
      senderName?: string;
      senderBank?: string;
      transferReference?: string;
      receiptUrl?: string;
    }
  ): Promise<WalletTopupRequest> {
    return this.mutateWalletStore((store) => {
      const idx = store.topups.findIndex((t) => t.id === id);
      if (idx === -1) throw new Error('طلب الشحن غير موجود');
      const current = store.topups[idx];
      if (current.user_id !== userId) throw new Error('غير مصرح بتعديل هذا الطلب');
      if (current.status !== 'needs_edit') {
        throw new Error('يمكن تعديل بيانات الشحن فقط عندما تكون الحالة "يتطلب تعديل"');
      }

      if (patch.transferReference) {
        const nextRef = patch.transferReference.trim().toLowerCase();
        const dupRef = store.topups.find(
          (t) =>
            t.id !== id &&
            t.transfer_reference.trim().toLowerCase() === nextRef &&
            t.status !== 'rejected'
        );
        if (dupRef) {
          throw new Error('رقم مرجع التحويل مستخدم بالفعل في طلب شحن آخر');
        }
      }

      const updated: WalletTopupRequest = {
        ...current,
        sender_name: patch.senderName?.trim() || current.sender_name,
        sender_bank: patch.senderBank?.trim() || current.sender_bank,
        transfer_reference: patch.transferReference?.trim() || current.transfer_reference,
        receipt_url: patch.receiptUrl || current.receipt_url,
        status: 'pending_review',
        updated_at: new Date().toISOString(),
      };
      store.topups[idx] = updated;
      return updated;
    });
  },

  async reviewWalletTopupRequest(
    id: string,
    input: {
      status: WalletTopupStatus;
      adminNotes?: string | null;
      reviewedBy: string;
    }
  ): Promise<{ topup: WalletTopupRequest; newlyCredited: boolean; balanceAfterLyd: number }> {
    return this.mutateWalletStore((store) => {
      const idx = store.topups.findIndex((t) => t.id === id);
      if (idx === -1) throw new Error('طلب الشحن غير موجود');
      const current = store.topups[idx];

      if (current.status === 'completed' && input.status !== 'completed') {
        throw new Error('لا يمكن تغيير حالة طلب شحن مكتمل بعد إضافة رصيده لمحفظة العميل');
      }
      if (current.status === 'rejected' && input.status === 'completed') {
        throw new Error('لا يمكن اعتماد طلب شحن مرفوض مسبقاً؛ يجب على العميل تقديم طلب شحن جديد');
      }

      const now = new Date().toISOString();
      const noteValue =
        input.adminNotes !== undefined ? (input.adminNotes?.trim() || null) : current.admin_notes;

      let newlyCredited = false;
      let creditedAt = current.credited_at;
      const existingBalance = store.balances[current.user_id] || createEmptyBalanceRecord(now);
      let balanceAfter = roundLyd(existingBalance.balance_lyd);

      if (input.status === 'completed' && !current.credited_at) {
        const creditAmt = roundLyd(current.amount_lyd);
        balanceAfter = roundLyd(existingBalance.balance_lyd + creditAmt);
        store.balances[current.user_id] = {
          balance_lyd: balanceAfter,
          total_deposited_lyd: roundLyd(existingBalance.total_deposited_lyd + creditAmt),
          total_spent_lyd: existingBalance.total_spent_lyd,
          updated_at: now,
        };
        store.transactions.unshift({
          id: crypto.randomUUID(),
          user_id: current.user_id,
          type: 'topup_credit',
          amount_lyd: creditAmt,
          balance_after_lyd: balanceAfter,
          reference_id: current.id,
          description: `شحن رصيد المحفظة عبر ${current.payment_method.toUpperCase()} (#${current.request_number})`,
          created_by: input.reviewedBy,
          created_at: now,
        });
        if (store.transactions.length > 2500) {
          store.transactions = store.transactions.slice(0, 2500);
        }
        creditedAt = now;
        newlyCredited = true;
      }

      const updated: WalletTopupRequest = {
        ...current,
        status: input.status,
        admin_notes: noteValue,
        reviewed_by: input.reviewedBy,
        credited_at: creditedAt,
        updated_at: now,
      };
      store.topups[idx] = updated;
      return { topup: updated, newlyCredited, balanceAfterLyd: balanceAfter };
    });
  },

  async debitUserWalletForBuyOrder(input: {
    userId: string;
    amountLyd: number;
    orderId: string;
    orderNumber: string;
  }): Promise<{ ok: boolean; balanceAfterLyd: number; currentBalanceLyd: number; error?: string }> {
    return this.mutateWalletStore((store) => {
      const now = new Date().toISOString();
      const bal = store.balances[input.userId] || createEmptyBalanceRecord(now);
      const debitAmt = roundLyd(input.amountLyd);
      const currentBal = roundLyd(bal.balance_lyd);

      if (store.walletOrderMeta[input.orderId]?.paid_from_wallet) {
        return { ok: true, balanceAfterLyd: currentBal, currentBalanceLyd: currentBal };
      }

      if (debitAmt <= 0 || currentBal < debitAmt) {
        return {
          ok: false,
          balanceAfterLyd: currentBal,
          currentBalanceLyd: currentBal,
          error: 'رصيد المحفظة غير كافٍ لإتمام عملية الشراء',
        };
      }

      const nextBalance = roundLyd(currentBal - debitAmt);
      store.balances[input.userId] = {
        balance_lyd: nextBalance,
        total_deposited_lyd: bal.total_deposited_lyd,
        total_spent_lyd: roundLyd(bal.total_spent_lyd + debitAmt),
        updated_at: now,
      };
      store.walletOrderMeta[input.orderId] = {
        paid_from_wallet: true,
        wallet_debited_lyd: debitAmt,
        wallet_refunded_at: null,
      };
      store.transactions.unshift({
        id: crypto.randomUUID(),
        user_id: input.userId,
        type: 'buy_debit',
        amount_lyd: debitAmt,
        balance_after_lyd: nextBalance,
        reference_id: input.orderId,
        description: `خصم لشراء USDT — طلب #${input.orderNumber}`,
        created_by: input.userId,
        created_at: now,
      });
      if (store.transactions.length > 2500) {
        store.transactions = store.transactions.slice(0, 2500);
      }
      return { ok: true, balanceAfterLyd: nextBalance, currentBalanceLyd: currentBal };
    });
  },

  async refundUserWalletForOrder(input: {
    orderId: string;
    orderNumber: string;
    userId: string;
    fallbackAmountLyd?: number;
    actorId: string;
    reason?: string;
  }): Promise<{ refunded: boolean; amountLyd: number; balanceAfterLyd: number }> {
    return this.mutateWalletStore((store) => {
      const now = new Date().toISOString();
      const meta = store.walletOrderMeta[input.orderId];
      const existingBal = store.balances[input.userId] || createEmptyBalanceRecord(now);
      const currentBal = roundLyd(existingBal.balance_lyd);

      if (meta?.wallet_refunded_at) {
        return { refunded: false, amountLyd: 0, balanceAfterLyd: currentBal };
      }

      const refundAmt = roundLyd(meta?.wallet_debited_lyd ?? input.fallbackAmountLyd ?? 0);
      if (refundAmt <= 0) {
        return { refunded: false, amountLyd: 0, balanceAfterLyd: currentBal };
      }

      const nextBalance = roundLyd(currentBal + refundAmt);
      store.balances[input.userId] = {
        balance_lyd: nextBalance,
        total_deposited_lyd: existingBal.total_deposited_lyd,
        total_spent_lyd: Math.max(0, roundLyd(existingBal.total_spent_lyd - refundAmt)),
        updated_at: now,
      };
      store.walletOrderMeta[input.orderId] = {
        paid_from_wallet: true,
        wallet_debited_lyd: refundAmt,
        wallet_refunded_at: now,
      };
      store.transactions.unshift({
        id: crypto.randomUUID(),
        user_id: input.userId,
        type: 'buy_refund',
        amount_lyd: refundAmt,
        balance_after_lyd: nextBalance,
        reference_id: input.orderId,
        description:
          input.reason?.trim() ||
          `استرداد تلقائي لطلب الشراء #${input.orderNumber} إلى رصيد المحفظة`,
        created_by: input.actorId,
        created_at: now,
      });
      if (store.transactions.length > 2500) {
        store.transactions = store.transactions.slice(0, 2500);
      }
      return { refunded: true, amountLyd: refundAmt, balanceAfterLyd: nextBalance };
    });
  },

  async adjustUserWalletBalance(input: {
    userId: string;
    direction: 'credit' | 'debit';
    amountLyd: number;
    note: string;
    actorId: string;
  }): Promise<{ balance: WalletBalanceRecord; transaction: WalletTransaction }> {
    return this.mutateWalletStore((store) => {
      const now = new Date().toISOString();
      const amount = roundLyd(input.amountLyd);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('المبلغ يجب أن يكون أكبر من صفر');
      }

      const existing = store.balances[input.userId] || createEmptyBalanceRecord(now);
      if (input.direction === 'debit' && roundLyd(existing.balance_lyd) < amount) {
        throw new Error('رصيد العميل الحالي أقل من مبلغ الخصم المطلوب');
      }

      const nextBal =
        input.direction === 'credit'
          ? roundLyd(existing.balance_lyd + amount)
          : roundLyd(existing.balance_lyd - amount);

      const updatedBalance: WalletBalanceRecord = {
        balance_lyd: nextBal,
        total_deposited_lyd:
          input.direction === 'credit'
            ? roundLyd(existing.total_deposited_lyd + amount)
            : existing.total_deposited_lyd,
        total_spent_lyd:
          input.direction === 'debit'
            ? roundLyd(existing.total_spent_lyd + amount)
            : existing.total_spent_lyd,
        updated_at: now,
      };
      store.balances[input.userId] = updatedBalance;

      const tx: WalletTransaction = {
        id: crypto.randomUUID(),
        user_id: input.userId,
        type: input.direction === 'credit' ? 'admin_credit' : 'admin_debit',
        amount_lyd: amount,
        balance_after_lyd: nextBal,
        reference_id: null,
        description:
          input.note.trim() ||
          (input.direction === 'credit' ? 'شحن رصيد إداري مباشر' : 'خصم رصيد إداري مباشر'),
        created_by: input.actorId,
        created_at: now,
      };
      store.transactions.unshift(tx);
      if (store.transactions.length > 2500) {
        store.transactions = store.transactions.slice(0, 2500);
      }

      return { balance: updatedBalance, transaction: tx };
    });
  },

  // --- Internal Network Store (BEP20 & TRC20 Settings + BEP20 Wallets — Zero Migration) ---
  async getNetworkStore(): Promise<NetworkStoreState> {
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const pages = (data?.public_pages_json || {}) as Record<string, unknown>;
      return normalizeNetworkStore(pages.__network_state as Partial<NetworkStoreState> | undefined);
    }
    return normalizeNetworkStore(readLocalStore().network_state);
  },

  async saveNetworkStore(store: NetworkStoreState): Promise<void> {
    const snapshot: NetworkStoreState = {
      ...store,
      updatedAt: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      await this.getSiteContent();
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const existingPages = ((data?.public_pages_json || {}) as Record<string, unknown>);
      const mergedPages = {
        ...DEFAULT_PUBLIC_PAGES,
        ...existingPages,
        __network_state: snapshot,
      };
      const { error } = await sb
        .from('site_content')
        .update({ public_pages_json: mergedPages, updated_at: snapshot.updatedAt })
        .eq('id', 'default');
      if (error) throw new Error(error.message);
      return;
    }
    const local = readLocalStore();
    local.network_state = snapshot;
    writeLocalStore(local);
  },

  async mutateNetworkStore<T>(fn: (store: NetworkStoreState) => Promise<T> | T): Promise<T> {
    const g = globalThis as unknown as { __zarnixNetworkMutex?: Promise<unknown> };
    const prev = g.__zarnixNetworkMutex || Promise.resolve();
    let result!: T;
    const run = prev
      .catch(() => undefined)
      .then(async () => {
        const store = await this.getNetworkStore();
        result = await fn(store);
        await this.saveNetworkStore(store);
      });
    g.__zarnixNetworkMutex = run;
    await run;
    return result;
  },

  async getNetworkControlSettings(): Promise<NetworkControlSettings> {
    const store = await this.getNetworkStore();
    return store.settings;
  },

  async updateNetworkControlSettings(
    patch: Partial<NetworkControlSettings>
  ): Promise<NetworkControlSettings> {
    return this.mutateNetworkStore((store) => {
      const now = new Date().toISOString();
      const nextBep20 =
        patch.bep20_enabled !== undefined ? Boolean(patch.bep20_enabled) : store.settings.bep20_enabled;
      const nextTrc20 =
        patch.trc20_enabled !== undefined ? Boolean(patch.trc20_enabled) : store.settings.trc20_enabled;
      let nextDefault: CryptoNetwork =
        patch.default_network === 'TRC20'
          ? 'TRC20'
          : patch.default_network === 'BEP20'
            ? 'BEP20'
            : store.settings.default_network;

      if (nextDefault === 'BEP20' && !nextBep20 && nextTrc20) {
        nextDefault = 'TRC20';
      } else if (nextDefault === 'TRC20' && !nextTrc20 && nextBep20) {
        nextDefault = 'BEP20';
      }

      store.settings = {
        bep20_enabled: nextBep20,
        trc20_enabled: nextTrc20,
        default_network: nextDefault,
        updated_at: now,
      };
      return store.settings;
    });
  },

  // --- Supported Trading Platforms Store (Zero Migration — Supabase JSON + Local Store) ---
  async getTradingPlatformStore(): Promise<TradingPlatformStoreState> {
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const pages = (data?.public_pages_json || {}) as Record<string, unknown>;
      return normalizeTradingPlatformStore(
        pages.__trading_platforms_state as Partial<TradingPlatformStoreState> | undefined
      );
    }
    return normalizeTradingPlatformStore(readLocalStore().trading_platforms_state);
  },

  async saveTradingPlatformStore(store: TradingPlatformStoreState): Promise<void> {
    const snapshot: TradingPlatformStoreState = {
      ...store,
      updatedAt: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      await this.getSiteContent();
      const sb = getSupabaseAdmin()!;
      const { data } = await sb
        .from('site_content')
        .select('public_pages_json')
        .eq('id', 'default')
        .maybeSingle();
      const existingPages = (data?.public_pages_json || {}) as Record<string, unknown>;
      const mergedPages = {
        ...DEFAULT_PUBLIC_PAGES,
        ...existingPages,
        __trading_platforms_state: snapshot,
      };
      const { error } = await sb
        .from('site_content')
        .update({ public_pages_json: mergedPages, updated_at: snapshot.updatedAt })
        .eq('id', 'default');
      if (error) throw new Error(error.message);
      return;
    }
    const local = readLocalStore();
    local.trading_platforms_state = snapshot;
    writeLocalStore(local);
  },

  async mutateTradingPlatformStore<T>(
    fn: (store: TradingPlatformStoreState) => Promise<T> | T
  ): Promise<T> {
    const g = globalThis as unknown as { __zarnixPlatformsMutex?: Promise<unknown> };
    const prev = g.__zarnixPlatformsMutex || Promise.resolve();
    let result!: T;
    const run = prev
      .catch(() => undefined)
      .then(async () => {
        const store = await this.getTradingPlatformStore();
        result = await fn(store);
        await this.saveTradingPlatformStore(store);
      });
    g.__zarnixPlatformsMutex = run;
    await run;
    return result;
  },

  async listTradingPlatforms(activeOnly = false): Promise<TradingPlatform[]> {
    const store = await this.getTradingPlatformStore();
    const list = [...store.platforms].sort((a, b) => a.display_order - b.display_order);
    return activeOnly ? list.filter((p) => p.is_active) : list;
  },

  async getTradingPlatformBySlugOrId(slugOrId: string): Promise<TradingPlatform | null> {
    const clean = slugOrId.trim().toLowerCase();
    if (!clean) return null;
    const list = await this.listTradingPlatforms(false);
    return (
      list.find((p) => p.id.toLowerCase() === clean || p.slug.toLowerCase() === clean) || null
    );
  },

  async saveTradingPlatform(input: {
    id?: string;
    name?: string;
    name_ar?: string;
    slug?: string;
    category?: TradingPlatformCategory;
    subtitle_ar?: string;
    banner_tagline_ar?: string;
    brand_color?: string;
    logo_url?: string | null;
    default_delivery_mode?: PlatformDeliveryMode;
    supports_wallet?: boolean;
    supports_uid?: boolean;
    uid_label_ar?: string;
    uid_placeholder_ar?: string;
    is_active?: boolean;
    display_order?: number;
  }): Promise<TradingPlatform> {
    return this.mutateTradingPlatformStore((store) => {
      const now = new Date().toISOString();
      const existingIdx = input.id ? store.platforms.findIndex((p) => p.id === input.id) : -1;

      if (existingIdx !== -1) {
        const current = store.platforms[existingIdx];
        const cleanName = (input.name ?? current.name).trim() || current.name;
        const supportsWallet =
          input.supports_wallet !== undefined ? Boolean(input.supports_wallet) : current.supports_wallet;
        const supportsUid =
          input.supports_uid !== undefined ? Boolean(input.supports_uid) : current.supports_uid;
        const finalSupportsWallet = supportsWallet || !supportsUid;
        const requestedDefaultMode = input.default_delivery_mode ?? current.default_delivery_mode;
        const defaultMode: PlatformDeliveryMode =
          requestedDefaultMode === 'uid' && supportsUid
            ? 'uid'
            : finalSupportsWallet
              ? 'wallet'
              : 'uid';
        const nextSlug = input.slug ? slugifyPlatformName(input.slug) : current.slug;
        const updated: TradingPlatform = {
          ...current,
          name: cleanName,
          name_ar: (input.name_ar ?? current.name_ar).trim() || cleanName,
          slug: nextSlug,
          category: input.category ?? current.category,
          subtitle_ar: (input.subtitle_ar ?? current.subtitle_ar).trim(),
          banner_tagline_ar: (input.banner_tagline_ar ?? current.banner_tagline_ar).trim(),
          brand_color: (input.brand_color ?? current.brand_color).trim() || '#F5B731',
          logo_url: input.logo_url !== undefined ? input.logo_url : current.logo_url,
          default_delivery_mode: defaultMode,
          supports_wallet: finalSupportsWallet,
          supports_uid: supportsUid,
          uid_label_ar: (input.uid_label_ar ?? current.uid_label_ar).trim(),
          uid_placeholder_ar: (input.uid_placeholder_ar ?? current.uid_placeholder_ar).trim(),
          is_active: input.is_active !== undefined ? Boolean(input.is_active) : current.is_active,
          display_order:
            input.display_order !== undefined
              ? Number(input.display_order)
              : current.display_order,
          updated_at: now,
        };
        store.platforms[existingIdx] = updated;
        store.platforms.sort((a, b) => a.display_order - b.display_order);
        return updated;
      }

      const cleanName = (input.name || '').trim();
      if (!cleanName) {
        throw new Error('اسم المنصة مطلوب');
      }
      const supportsWallet = input.supports_wallet ?? true;
      const supportsUid = input.supports_uid ?? true;
      const finalSupportsWallet = supportsWallet || !supportsUid;
      const defaultMode: PlatformDeliveryMode =
        input.default_delivery_mode === 'uid' && supportsUid
          ? 'uid'
          : finalSupportsWallet
            ? 'wallet'
            : 'uid';

      const baseSlug = slugifyPlatformName(input.slug || cleanName);
      let uniqueSlug = baseSlug;
      let suffix = 2;
      while (store.platforms.some((p) => p.slug === uniqueSlug)) {
        uniqueSlug = `${baseSlug}-${suffix++}`;
      }
      const nextOrder =
        input.display_order !== undefined
          ? Number(input.display_order)
          : Math.max(0, ...store.platforms.map((p) => p.display_order)) + 1;

      const created: TradingPlatform = {
        id: `plat-${crypto.randomUUID().slice(0, 8)}`,
        slug: uniqueSlug,
        name: cleanName,
        name_ar: (input.name_ar || `منصة ${cleanName}`).trim(),
        category: input.category || 'crypto',
        subtitle_ar: (input.subtitle_ar || 'منصة تداول عالمية مدعومة').trim(),
        banner_tagline_ar: (
          input.banner_tagline_ar || `اشحن حسابك في ${cleanName} بسرعة وأمان`
        ).trim(),
        brand_color: (input.brand_color || '#F5B731').trim(),
        logo_url: input.logo_url || null,
        default_delivery_mode: defaultMode,
        supports_wallet: finalSupportsWallet,
        supports_uid: supportsUid,
        uid_label_ar: (input.uid_label_ar || `معرّف الحساب (${cleanName} UID)`).trim(),
        uid_placeholder_ar: (input.uid_placeholder_ar || `أدخل رقم حسابك في ${cleanName}`).trim(),
        is_active: input.is_active !== undefined ? Boolean(input.is_active) : true,
        display_order: nextOrder,
        created_at: now,
        updated_at: now,
      };
      store.platforms.push(created);
      store.platforms.sort((a, b) => a.display_order - b.display_order);
      return created;
    });
  },

  async deleteTradingPlatform(id: string): Promise<boolean> {
    return this.mutateTradingPlatformStore((store) => {
      const before = store.platforms.length;
      store.platforms = store.platforms.filter((p) => p.id !== id);
      return store.platforms.length < before;
    });
  },

  // --- Referral Program Repository (Supabase Tables + Local JSON Fallback) ---
  async creditUserWalletFromReferral(input: {
    userId: string;
    amountLyd: number;
    payoutId: string;
    usdCents: number;
    exchangeRate: number;
    actorId: string;
  }): Promise<{ balanceAfterLyd: number; transactionId: string; deduplicated: boolean }> {
    return this.mutateWalletStore((store) => {
      const now = new Date().toISOString();
      const amount = roundLyd(input.amountLyd);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('مبلغ التحويل للمحفظة غير صالح');
      }
      const existingTx = store.transactions.find(
        (t) => t.type === 'referral_transfer' && t.reference_id === input.payoutId
      );
      const existingBal = store.balances[input.userId] || createEmptyBalanceRecord(now);
      if (existingTx) {
        return {
          balanceAfterLyd: roundLyd(existingBal.balance_lyd),
          transactionId: existingTx.id,
          deduplicated: true,
        };
      }
      const nextBal = roundLyd(existingBal.balance_lyd + amount);
      store.balances[input.userId] = {
        balance_lyd: nextBal,
        total_deposited_lyd: roundLyd(existingBal.total_deposited_lyd + amount),
        total_spent_lyd: existingBal.total_spent_lyd,
        updated_at: now,
      };
      const txId = crypto.randomUUID();
      const usdText = (input.usdCents / 100).toFixed(2);
      store.transactions.unshift({
        id: txId,
        user_id: input.userId,
        type: 'referral_transfer',
        amount_lyd: amount,
        balance_after_lyd: nextBal,
        reference_id: input.payoutId,
        description: `تحويل أرباح الإحالات ($${usdText} × ${input.exchangeRate.toFixed(3)}) إلى المحفظة`,
        created_by: input.actorId,
        created_at: now,
      });
      if (store.transactions.length > 2500) {
        store.transactions = store.transactions.slice(0, 2500);
      }
      return { balanceAfterLyd: nextBal, transactionId: txId, deduplicated: false };
    });
  },

  async hasSharedDeviceBetweenUsers(userIdA: string, userIdB: string): Promise<boolean> {
    if (!userIdA || !userIdB || userIdA === userIdB) return false;
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const [{ data: devsA }, { data: devsB }] = await Promise.all([
        sb
          .from('trusted_devices')
          .select('device_token_hash')
          .eq('user_id', userIdA)
          .is('revoked_at', null),
        sb
          .from('trusted_devices')
          .select('device_token_hash')
          .eq('user_id', userIdB)
          .is('revoked_at', null),
      ]);
      const setA = new Set((devsA || []).map((d: { device_token_hash: string }) => d.device_token_hash));
      return (devsB || []).some((d: { device_token_hash: string }) => setA.has(d.device_token_hash));
    }
    const devs = readLocalStore().trusted_devices || [];
    const setA = new Set(
      devs.filter((d) => d.user_id === userIdA && !d.revoked_at).map((d) => d.device_token_hash)
    );
    return devs.some(
      (d) => d.user_id === userIdB && !d.revoked_at && setA.has(d.device_token_hash)
    );
  },

  _getLocalReferralStore(): ReferralStore {
    const local = readLocalStore();
    const normalized = normalizeReferralStore(local.referral_state);
    local.referral_state = normalized;
    return normalized;
  },

  _saveLocalReferralStore(refStore: ReferralStore): void {
    const local = readLocalStore();
    local.referral_state = {
      ...refStore,
      updatedAt: new Date().toISOString(),
    };
    writeLocalStore(local);
  },

  async withReferralLock<T>(fn: () => Promise<T>): Promise<T> {
    const g = globalThis as unknown as { __zarnixReferralMutex?: Promise<unknown> };
    const prev = g.__zarnixReferralMutex || Promise.resolve();
    let result!: T;
    const run = prev
      .catch(() => undefined)
      .then(async () => {
        result = await fn();
      });
    g.__zarnixReferralMutex = run;
    await run;
    return result;
  },

  async getReferralSettings(): Promise<ReferralSettings> {
    const fallback = createInitialReferralStore().settings;
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb
        .from('referral_settings')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) {
          return fallback;
        }
        throw new Error(error.message);
      }
      if (data) {
        return {
          ...fallback,
          ...(data as ReferralSettings),
          reward_cents: Number((data as ReferralSettings).reward_cents ?? 10),
          qualifying_usdt: Number((data as ReferralSettings).qualifying_usdt ?? 25),
          min_withdrawal_cents: Number((data as ReferralSettings).min_withdrawal_cents ?? 500),
          max_reward_per_user_cents:
            (data as ReferralSettings).max_reward_per_user_cents !== null &&
            (data as ReferralSettings).max_reward_per_user_cents !== undefined
              ? Number((data as ReferralSettings).max_reward_per_user_cents)
              : null,
        };
      }
      await sb.from('referral_settings').upsert(fallback);
      return fallback;
    }
    return this._getLocalReferralStore().settings;
  },

  async updateReferralSettings(
    patch: Partial<ReferralSettings>
  ): Promise<ReferralSettings> {
    const current = await this.getReferralSettings();
    const now = new Date().toISOString();
    const updated: ReferralSettings = {
      ...current,
      ...patch,
      id: 'default',
      reward_cents: Math.max(0, Math.trunc(Number(patch.reward_cents ?? current.reward_cents))),
      qualifying_usdt: Math.max(1, Number(patch.qualifying_usdt ?? current.qualifying_usdt)),
      min_withdrawal_cents: Math.max(
        0,
        Math.trunc(Number(patch.min_withdrawal_cents ?? current.min_withdrawal_cents))
      ),
      max_reward_per_user_cents:
        patch.max_reward_per_user_cents === null
          ? null
          : patch.max_reward_per_user_cents !== undefined
            ? Math.max(0, Math.trunc(Number(patch.max_reward_per_user_cents)))
            : current.max_reward_per_user_cents,
      updated_at: now,
    };
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb
        .from('referral_settings')
        .upsert(updated)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as ReferralSettings;
    }
    const store = this._getLocalReferralStore();
    store.settings = updated;
    this._saveLocalReferralStore(store);
    return updated;
  },

  async getReferralCodeByUserId(userId: string): Promise<ReferralCode | null> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_codes')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return null;
        throw new Error(error.message);
      }
      return data as ReferralCode | null;
    }
    return this._getLocalReferralStore().codes.find((c) => c.user_id === userId) || null;
  },

  async getReferralCodeByCode(code: string): Promise<ReferralCode | null> {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return null;
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_codes')
        .select('*')
        .eq('code', normalized)
        .maybeSingle();
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return null;
        throw new Error(error.message);
      }
      return data as ReferralCode | null;
    }
    return (
      this._getLocalReferralStore().codes.find((c) => c.code.toUpperCase() === normalized) || null
    );
  },

  async createReferralCode(record: ReferralCode): Promise<ReferralCode> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_codes')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as ReferralCode;
    }
    const store = this._getLocalReferralStore();
    const existingByUser = store.codes.find((c) => c.user_id === record.user_id);
    if (existingByUser) return existingByUser;
    if (store.codes.some((c) => c.code.toUpperCase() === record.code.toUpperCase())) {
      throw new Error('duplicate key value violates unique constraint referral_codes_code_key');
    }
    store.codes.push(record);
    this._saveLocalReferralStore(store);
    return record;
  },

  async getReferralAttributionByReferredUserId(
    referredUserId: string
  ): Promise<ReferralAttribution | null> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_attributions')
        .select('*')
        .eq('referred_user_id', referredUserId)
        .maybeSingle();
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return null;
        throw new Error(error.message);
      }
      if (!data) return null;
      return {
        ...(data as ReferralAttribution),
        cumulative_eligible_micro_usdt: Number(data.cumulative_eligible_micro_usdt || 0),
        cumulative_rewarded_cents: Number(data.cumulative_rewarded_cents || 0),
        suspicious_reasons: Array.isArray(data.suspicious_reasons) ? data.suspicious_reasons : [],
      };
    }
    return (
      this._getLocalReferralStore().attributions.find(
        (a) => a.referred_user_id === referredUserId
      ) || null
    );
  },

  async getReferralAttributionById(id: string): Promise<ReferralAttribution | null> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_attributions')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return null;
        throw new Error(error.message);
      }
      if (!data) return null;
      return {
        ...(data as ReferralAttribution),
        cumulative_eligible_micro_usdt: Number(data.cumulative_eligible_micro_usdt || 0),
        cumulative_rewarded_cents: Number(data.cumulative_rewarded_cents || 0),
        suspicious_reasons: Array.isArray(data.suspicious_reasons) ? data.suspicious_reasons : [],
      };
    }
    return this._getLocalReferralStore().attributions.find((a) => a.id === id) || null;
  },

  async listReferralAttributions(filter?: {
    referrerUserId?: string;
    status?: ReferralAttributionStatus;
    suspiciousOnly?: boolean;
  }): Promise<ReferralAttribution[]> {
    if (isSupabaseConfigured()) {
      let query = getSupabaseAdmin()!
        .from('referral_attributions')
        .select('*')
        .order('created_at', { ascending: false });
      if (filter?.referrerUserId) query = query.eq('referrer_user_id', filter.referrerUserId);
      if (filter?.status) query = query.eq('status', filter.status);
      if (filter?.suspiciousOnly) query = query.eq('is_suspicious', true);
      const { data, error } = await query;
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return [];
        throw new Error(error.message);
      }
      return ((data || []) as ReferralAttribution[]).map((row) => ({
        ...row,
        cumulative_eligible_micro_usdt: Number(row.cumulative_eligible_micro_usdt || 0),
        cumulative_rewarded_cents: Number(row.cumulative_rewarded_cents || 0),
        suspicious_reasons: Array.isArray(row.suspicious_reasons) ? row.suspicious_reasons : [],
      }));
    }
    let list = [...this._getLocalReferralStore().attributions].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
    if (filter?.referrerUserId) list = list.filter((a) => a.referrer_user_id === filter.referrerUserId);
    if (filter?.status) list = list.filter((a) => a.status === filter.status);
    if (filter?.suspiciousOnly) list = list.filter((a) => a.is_suspicious);
    return list;
  },

  async createReferralAttribution(record: ReferralAttribution): Promise<ReferralAttribution> {
    if (record.referrer_user_id === record.referred_user_id) {
      throw new Error('لا يمكن إحالة الحساب لنفسه');
    }
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_attributions')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        ...(data as ReferralAttribution),
        cumulative_eligible_micro_usdt: Number(data.cumulative_eligible_micro_usdt || 0),
        cumulative_rewarded_cents: Number(data.cumulative_rewarded_cents || 0),
        suspicious_reasons: Array.isArray(data.suspicious_reasons) ? data.suspicious_reasons : [],
      };
    }
    const store = this._getLocalReferralStore();
    if (store.attributions.some((a) => a.referred_user_id === record.referred_user_id)) {
      throw new Error('duplicate key value violates unique constraint referral_attributions_referred_user_id_key');
    }
    store.attributions.push(record);
    this._saveLocalReferralStore(store);
    return record;
  },

  async updateReferralAttribution(
    id: string,
    patch: Partial<
      Pick<
        ReferralAttribution,
        | 'status'
        | 'cumulative_eligible_micro_usdt'
        | 'cumulative_rewarded_cents'
        | 'is_suspicious'
        | 'suspicious_reasons'
        | 'qualified_at'
      >
    >
  ): Promise<ReferralAttribution | null> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_attributions')
        .update({ ...patch, updated_at: now })
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      return {
        ...(data as ReferralAttribution),
        cumulative_eligible_micro_usdt: Number(data.cumulative_eligible_micro_usdt || 0),
        cumulative_rewarded_cents: Number(data.cumulative_rewarded_cents || 0),
        suspicious_reasons: Array.isArray(data.suspicious_reasons) ? data.suspicious_reasons : [],
      };
    }
    const store = this._getLocalReferralStore();
    const idx = store.attributions.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    store.attributions[idx] = {
      ...store.attributions[idx],
      ...patch,
      updated_at: now,
    };
    this._saveLocalReferralStore(store);
    return store.attributions[idx];
  },

  async getReferralRewardByOrderId(orderId: string): Promise<ReferralReward | null> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_rewards')
        .select('*')
        .eq('order_id', orderId)
        .maybeSingle();
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return null;
        throw new Error(error.message);
      }
      if (!data) return null;
      return {
        ...(data as ReferralReward),
        order_usdt_micro: Number(data.order_usdt_micro || 0),
        cumulative_usdt_micro_after: Number(data.cumulative_usdt_micro_after || 0),
        reward_cents: Number(data.reward_cents || 0),
        exchange_rate_applied:
          data.exchange_rate_applied !== null ? Number(data.exchange_rate_applied) : null,
        lyd_amount_fils: data.lyd_amount_fils !== null ? Number(data.lyd_amount_fils) : null,
      };
    }
    return this._getLocalReferralStore().rewards.find((r) => r.order_id === orderId) || null;
  },

  async getReferralRewardById(rewardId: string): Promise<ReferralReward | null> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_rewards')
        .select('*')
        .eq('id', rewardId)
        .maybeSingle();
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return null;
        throw new Error(error.message);
      }
      if (!data) return null;
      return {
        ...(data as ReferralReward),
        order_usdt_micro: Number(data.order_usdt_micro || 0),
        cumulative_usdt_micro_after: Number(data.cumulative_usdt_micro_after || 0),
        reward_cents: Number(data.reward_cents || 0),
        exchange_rate_applied:
          data.exchange_rate_applied !== null ? Number(data.exchange_rate_applied) : null,
        lyd_amount_fils: data.lyd_amount_fils !== null ? Number(data.lyd_amount_fils) : null,
      };
    }
    return this._getLocalReferralStore().rewards.find((r) => r.id === rewardId) || null;
  },

  async listReferralRewards(filter?: {
    referrerUserId?: string;
    referredUserId?: string;
    status?: ReferralRewardStatus;
  }): Promise<ReferralReward[]> {
    if (isSupabaseConfigured()) {
      let query = getSupabaseAdmin()!
        .from('referral_rewards')
        .select('*')
        .order('created_at', { ascending: false });
      if (filter?.referrerUserId) query = query.eq('referrer_user_id', filter.referrerUserId);
      if (filter?.referredUserId) query = query.eq('referred_user_id', filter.referredUserId);
      if (filter?.status) query = query.eq('status', filter.status);
      const { data, error } = await query;
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return [];
        throw new Error(error.message);
      }
      return ((data || []) as ReferralReward[]).map((row) => ({
        ...row,
        order_usdt_micro: Number(row.order_usdt_micro || 0),
        cumulative_usdt_micro_after: Number(row.cumulative_usdt_micro_after || 0),
        reward_cents: Number(row.reward_cents || 0),
        exchange_rate_applied:
          row.exchange_rate_applied !== null ? Number(row.exchange_rate_applied) : null,
        lyd_amount_fils: row.lyd_amount_fils !== null ? Number(row.lyd_amount_fils) : null,
      }));
    }
    let list = [...this._getLocalReferralStore().rewards].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
    if (filter?.referrerUserId) list = list.filter((r) => r.referrer_user_id === filter.referrerUserId);
    if (filter?.referredUserId) list = list.filter((r) => r.referred_user_id === filter.referredUserId);
    if (filter?.status) list = list.filter((r) => r.status === filter.status);
    return list;
  },

  async createReferralReward(record: ReferralReward): Promise<ReferralReward> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_rewards')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        ...(data as ReferralReward),
        order_usdt_micro: Number(data.order_usdt_micro || 0),
        cumulative_usdt_micro_after: Number(data.cumulative_usdt_micro_after || 0),
        reward_cents: Number(data.reward_cents || 0),
        exchange_rate_applied:
          data.exchange_rate_applied !== null ? Number(data.exchange_rate_applied) : null,
        lyd_amount_fils: data.lyd_amount_fils !== null ? Number(data.lyd_amount_fils) : null,
      };
    }
    const store = this._getLocalReferralStore();
    if (store.rewards.some((r) => r.order_id === record.order_id)) {
      throw new Error('duplicate key value violates unique constraint referral_rewards_order_id_key');
    }
    store.rewards.push(record);
    this._saveLocalReferralStore(store);
    return record;
  },

  async updateReferralReward(
    id: string,
    patch: Partial<
      Pick<
        ReferralReward,
        | 'status'
        | 'exchange_rate_applied'
        | 'lyd_amount_fils'
        | 'approved_by'
        | 'approved_at'
        | 'paid_at'
        | 'reversed_at'
        | 'admin_note'
      >
    >
  ): Promise<ReferralReward | null> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_rewards')
        .update({ ...patch, updated_at: now })
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      return {
        ...(data as ReferralReward),
        order_usdt_micro: Number(data.order_usdt_micro || 0),
        cumulative_usdt_micro_after: Number(data.cumulative_usdt_micro_after || 0),
        reward_cents: Number(data.reward_cents || 0),
        exchange_rate_applied:
          data.exchange_rate_applied !== null ? Number(data.exchange_rate_applied) : null,
        lyd_amount_fils: data.lyd_amount_fils !== null ? Number(data.lyd_amount_fils) : null,
      };
    }
    const store = this._getLocalReferralStore();
    const idx = store.rewards.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    store.rewards[idx] = {
      ...store.rewards[idx],
      ...patch,
      updated_at: now,
    };
    this._saveLocalReferralStore(store);
    return store.rewards[idx];
  },

  async appendReferralLedgerEntry(
    input: Omit<ReferralLedgerEntry, 'id' | 'created_at'>
  ): Promise<{ entry: ReferralLedgerEntry; deduplicated: boolean }> {
    const record: ReferralLedgerEntry = {
      ...input,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin()!;
      const { data: existing } = await sb
        .from('referral_ledger')
        .select('*')
        .eq('idempotency_key', input.idempotency_key)
        .maybeSingle();
      if (existing) {
        return {
          entry: {
            ...(existing as ReferralLedgerEntry),
            amount_usd_cents: Number(existing.amount_usd_cents || 0),
            balance_after_approved_cents: Number(existing.balance_after_approved_cents || 0),
            exchange_rate_applied:
              existing.exchange_rate_applied !== null
                ? Number(existing.exchange_rate_applied)
                : null,
            amount_lyd_fils:
              existing.amount_lyd_fils !== null ? Number(existing.amount_lyd_fils) : null,
          },
          deduplicated: true,
        };
      }
      const { data, error } = await sb
        .from('referral_ledger')
        .insert(record)
        .select()
        .single();
      if (error) {
        if (/23505|duplicate/i.test(error.message)) {
          const { data: retry } = await sb
            .from('referral_ledger')
            .select('*')
            .eq('idempotency_key', input.idempotency_key)
            .single();
          if (retry) {
            return { entry: retry as ReferralLedgerEntry, deduplicated: true };
          }
        }
        throw new Error(error.message);
      }
      return { entry: data as ReferralLedgerEntry, deduplicated: false };
    }

    const store = this._getLocalReferralStore();
    const existing = store.ledger.find((l) => l.idempotency_key === input.idempotency_key);
    if (existing) {
      return { entry: existing, deduplicated: true };
    }
    store.ledger.unshift(record);
    this._saveLocalReferralStore(store);
    return { entry: record, deduplicated: false };
  },

  async listReferralLedger(filter?: {
    referrerUserId?: string;
    limit?: number;
  }): Promise<ReferralLedgerEntry[]> {
    const limit = filter?.limit || 300;
    if (isSupabaseConfigured()) {
      let query = getSupabaseAdmin()!
        .from('referral_ledger')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (filter?.referrerUserId) query = query.eq('referrer_user_id', filter.referrerUserId);
      const { data, error } = await query;
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return [];
        throw new Error(error.message);
      }
      return ((data || []) as ReferralLedgerEntry[]).map((row) => ({
        ...row,
        amount_usd_cents: Number(row.amount_usd_cents || 0),
        balance_after_approved_cents: Number(row.balance_after_approved_cents || 0),
        exchange_rate_applied:
          row.exchange_rate_applied !== null ? Number(row.exchange_rate_applied) : null,
        amount_lyd_fils: row.amount_lyd_fils !== null ? Number(row.amount_lyd_fils) : null,
      }));
    }
    let list = [...this._getLocalReferralStore().ledger].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
    if (filter?.referrerUserId) list = list.filter((l) => l.referrer_user_id === filter.referrerUserId);
    return list.slice(0, limit);
  },

  async appendReferralAuditLog(
    log: Omit<ReferralAuditLog, 'id' | 'created_at'>
  ): Promise<ReferralAuditLog> {
    const record: ReferralAuditLog = {
      ...log,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_audit_logs')
        .insert(record)
        .select()
        .single();
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return record;
        throw new Error(error.message);
      }
      return data as ReferralAuditLog;
    }
    const store = this._getLocalReferralStore();
    store.audit_logs.unshift(record);
    if (store.audit_logs.length > 2000) {
      store.audit_logs = store.audit_logs.slice(0, 2000);
    }
    this._saveLocalReferralStore(store);
    return record;
  },

  async listReferralAuditLogs(limit = 200): Promise<ReferralAuditLog[]> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabaseAdmin()!
        .from('referral_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) {
        if (/42P01|does not exist|schema cache/i.test(error.message)) return [];
        throw new Error(error.message);
      }
      return (data || []) as ReferralAuditLog[];
    }
    return [...this._getLocalReferralStore().audit_logs]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  },

  async checkReferralTablesReady(): Promise<boolean> {
    if (!isSupabaseConfigured()) return true;
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.from('referral_settings').select('id').limit(1);
    if (error && /42P01|does not exist|schema cache/i.test(error.message)) {
      return false;
    }
    return !error;
  },
};

export type { KycStatus, UserRole };


