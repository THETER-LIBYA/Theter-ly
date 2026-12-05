export type UserRole = 'user' | 'support' | 'finance' | 'admin' | 'super_admin';
export type KycStatus = 'unverified' | 'pending' | 'verified' | 'needs_reverification';
export type OrderType = 'buy' | 'sell';
export type CryptoNetwork = 'BEP20' | 'TRC20';
export type PaymentMethod = 'lypay' | 'onepay' | 'bank_transfer' | 'tron_trc20' | 'wallet_lyd';
export type OrderStatus =
  | 'pending_review'
  | 'under_review'
  | 'needs_edit'
  | 'approved'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export interface User {
  id: string;
  phone: string;
  full_name: string;
  first_name: string | null;
  last_name: string | null;
  city_area: string | null;
  passport_image_url: string | null;
  birth_cert_image_url: string | null;
  kyc_note: string | null;
  terms_accepted_at: string | null;
  onboarding_completed: boolean;
  last_active_at: string | null;
  email: string | null;
  avatar_url: string | null;
  kyc_status: KycStatus;
  role: UserRole;
  is_banned: boolean;
  ban_reason: string | null;
  total_volume_usdt: number;
  created_at: string;
  updated_at: string;
}

export interface ExchangeRates {
  id: string;
  source: 'prices_ly' | 'manual';
  base_usd_lyd: number;
  buy_margin: number;
  sell_margin: number;
  buy_rate: number;
  sell_rate: number;
  auto_update_enabled: boolean;
  buy_enabled: boolean;
  sell_enabled: boolean;
  min_order_usdt: number;
  max_order_usdt: number;
  unverified_daily_limit_usdt: number;
  verified_daily_limit_usdt: number;
  last_fetched_at: string;
  updated_by: string | null;
  updated_at: string;
}

export interface DailyLimitSummary {
  isVerified: boolean;
  isPendingKyc: boolean;
  needsReverification: boolean;
  dailyLimitUsdt: number;
  unverifiedLimitUsdt: number;
  verifiedLimitUsdt: number;
  usedTodayUsdt: number;
  remainingUsdt: number;
  progressPercent: number;
}

export interface PaymentAccount {
  id: string;
  method: 'lypay' | 'onepay' | 'bank_transfer';
  bank_name: string;
  account_holder: string;
  account_number: string;
  iban: string | null;
  phone_or_id: string | null;
  instructions: string | null;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface PlatformWallet {
  id: string;
  label: string;
  network: CryptoNetwork;
  address: string;
  qr_code_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface NetworkControlSettings {
  bep20_enabled: boolean;
  trc20_enabled: boolean;
  default_network: CryptoNetwork;
  updated_at: string;
}

export interface NetworkStoreState {
  version: number;
  settings: NetworkControlSettings;
  bep20_wallets: PlatformWallet[];
  updatedAt: string;
}

export type TradingPlatformCategory = 'crypto' | 'forex' | 'other';
export type PlatformDeliveryMode = 'wallet' | 'uid';

export interface TradingPlatform {
  id: string;
  slug: string;
  name: string;
  name_ar: string;
  category: TradingPlatformCategory;
  subtitle_ar: string;
  banner_tagline_ar: string;
  brand_color: string;
  logo_url: string | null;
  default_delivery_mode: PlatformDeliveryMode;
  supports_wallet: boolean;
  supports_uid: boolean;
  uid_label_ar: string;
  uid_placeholder_ar: string;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface TradingPlatformStoreState {
  version: number;
  platforms: TradingPlatform[];
  updatedAt: string;
}

export interface Order {
  id: string;
  order_number: string;
  idempotency_key: string;
  user_id: string;
  type: OrderType;
  usdt_amount: number;
  rate_applied: number;
  lyd_amount: number;
  payment_method: PaymentMethod | null;
  bank_account_id: string | null;
  platform_wallet_id: string | null;
  sender_name: string | null;
  sender_bank: string | null;
  transfer_reference: string | null;
  receipt_url: string | null;
  customer_wallet_address: string | null;
  network: string;
  tx_hash: string | null;
  recipient_full_name: string | null;
  recipient_bank: string | null;
  recipient_account_number: string | null;
  recipient_iban: string | null;
  status: OrderStatus;
  admin_notes: string | null;
  outbound_transfer_ref: string | null;
  outbound_proof_url: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderStatusHistory {
  id: string;
  order_id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  changed_by: string | null;
  note: string | null;
  created_at: string;
}

export interface LedgerEntry {
  id: string;
  order_id: string;
  user_id: string;
  entry_type: 'buy_inflow' | 'buy_outflow' | 'sell_inflow' | 'sell_outflow' | 'platform_margin';
  currency: 'USDT' | 'LYD';
  amount: number;
  direction: 'credit' | 'debit';
  description: string;
  created_by: string | null;
  created_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  order_id: string | null;
  type: string;
  title: string;
  body: string;
  action_url: string | null;
  is_read: boolean;
  read_at: string | null;
  push_status: string;
  created_at: string;
}

export interface NotificationTemplate {
  id: string;
  key: string;
  name_ar: string;
  title_template: string;
  body_template: string;
  is_enabled: boolean;
  channel_push: boolean;
  channel_in_app: boolean;
  updated_at: string;
}

export interface UserNotificationPreferences {
  user_id: string;
  order_updates: boolean;
  rate_alerts: boolean;
  promotions: boolean;
  admin_alerts: boolean;
  web_push_enabled: boolean;
  updated_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  is_active: boolean;
  created_at: string;
}

export interface PublicPageContent {
  slug: string;
  title_ar: string;
  subtitle_ar: string;
  body_ar: string;
  is_visible: boolean;
}

export interface SiteContent {
  id: string;
  logo_url: string;
  app_name_ar: string;
  app_name_en: string;
  tagline_ar: string;
  icon_192_url: string;
  icon_512_url: string;
  icon_maskable_url: string;
  apple_touch_icon_url: string;
  promo_banner_title: string;
  promo_banner_subtitle: string;
  promo_banner_image_url: string;
  primary_color: string;
  accent_color: string;
  support_phone: string;
  support_whatsapp: string;
  support_email: string;
  telegram_url: string;
  facebook_url: string;
  maintenance_mode: boolean;
  maintenance_message: string;
  public_pages_json: Record<string, PublicPageContent>;
  updated_at: string;
}

export interface SeoSetting {
  id: string;
  page_slug: string;
  title: string;
  description: string;
  keywords: string;
  canonical_url: string;
  og_title: string;
  og_description: string;
  og_image_url: string;
  noindex: boolean;
  schema_type: string;
  schema_json: Record<string, unknown> | null;
  ga4_measurement_id: string;
  gsc_verification_code: string;
  updated_at: string;
}

export interface AdminAuditLog {
  id: string;
  actor_id: string | null;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  details_json: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface OtpSession {
  id: string;
  phone: string;
  pin_hash: string;
  resala_reference: string | null;
  attempts: number;
  expires_at: string;
  verified_at: string | null;
  created_at: string;
}

export interface UserSession {
  id: string;
  user_id: string;
  device_id?: string | null;
  token_hash: string;
  user_agent: string | null;
  ip_address: string | null;
  expires_at: string;
  last_active_at?: string;
  revoked_at: string | null;
  created_at: string;
}

export type TrustedDeviceType = 'mobile' | 'tablet' | 'desktop' | 'unknown';

export interface TrustedDevice {
  id: string;
  user_id: string;
  device_token_hash: string;
  device_name: string;
  device_type: TrustedDeviceType;
  browser: string;
  os: string;
  user_agent: string | null;
  ip_address: string | null;
  is_trusted: boolean;
  last_active_at: string;
  revoked_at: string | null;
  created_at: string;
}

export interface TrustedDeviceView {
  id: string;
  device_name: string;
  device_type: TrustedDeviceType;
  browser: string;
  os: string;
  ip_address: string | null;
  is_trusted: boolean;
  is_current: boolean;
  has_active_session: boolean;
  active_session_count: number;
  last_active_at: string;
  created_at: string;
}

export interface UserPasskey {
  id: string;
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
  last_used_at: string | null;
  created_at: string;
}

export interface WebAuthnChallenge {
  id: string;
  challenge: string;
  user_id: string | null;
  purpose: 'register' | 'authenticate';
  rp_id: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface SupportMessage {
  id: string;
  name: string;
  phone: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  admin_reply_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupportChatTurn {
  id: string;
  sender: 'user' | 'admin' | 'welcome';
  sender_name: string;
  text: string;
  created_at: string;
}

export interface SupportChatMeta {
  __chat_v1: true;
  owner_key: string;
  user_id: string | null;
  is_registered: boolean;
  unread_by_admin: number;
  unread_by_user: number;
  turns: SupportChatTurn[];
}

export interface PublicSupportChatThread {
  id: string;
  name: string;
  phone: string;
  status: SupportMessage['status'];
  unread_by_user: number;
  turns: SupportChatTurn[];
  updated_at: string;
}

export interface AdminSupportChatThread {
  id: string;
  name: string;
  phone: string;
  subject: string;
  status: SupportMessage['status'];
  is_registered: boolean;
  user_id: string | null;
  unread_by_admin: number;
  unread_by_user: number;
  last_message: string;
  turns: SupportChatTurn[];
  created_at: string;
  updated_at: string;
}

export type StaffRole = string;

export type AdminPermission =
  | 'overview'
  | 'orders'
  | 'rates'
  | 'payments'
  | 'users'
  | 'referrals'
  | 'support'
  | 'notifications'
  | 'content'
  | 'seo'
  | 'audit'
  | 'staff';

export const STAFF_ASSIGNABLE_PERMISSIONS: AdminPermission[] = [
  'overview',
  'orders',
  'rates',
  'payments',
  'users',
  'referrals',
  'support',
  'notifications',
  'content',
  'seo',
  'audit',
];

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = [
  ...STAFF_ASSIGNABLE_PERMISSIONS,
  'staff',
];

export const STAFF_ROLE_LABELS: Record<string, string> = {
  super_admin: 'المالك / المدير العام (Super Admin)',
  admin: 'مدير النظام (Admin)',
  finance: 'مدير المدفوعات والمالية (Finance)',
  support: 'مدير الدعم الفني (Support)',
  moderator: 'مراقب العمليات (Moderator)',
  editor: 'محرر المحتوى والإعلانات (Editor)',
  marketing: 'التسويق والإشعارات (Marketing)',
  manager: 'مشرف تشغيلي (Manager)',
};

export const STAFF_ROLE_DEFAULT_PERMISSIONS: Record<string, AdminPermission[]> = {
  admin: [
    'overview',
    'orders',
    'rates',
    'payments',
    'users',
    'referrals',
    'support',
    'notifications',
    'content',
    'seo',
    'audit',
  ],
  finance: ['overview', 'orders', 'rates', 'payments', 'referrals', 'audit'],
  support: ['overview', 'orders', 'users', 'support'],
  moderator: ['overview', 'orders', 'users', 'referrals', 'support', 'audit'],
  editor: ['overview', 'notifications', 'content', 'seo'],
  marketing: ['overview', 'referrals', 'notifications', 'content', 'seo'],
  manager: [
    'overview',
    'orders',
    'rates',
    'payments',
    'users',
    'referrals',
    'support',
    'notifications',
    'content',
    'seo',
    'audit',
  ],
};

export const ADMIN_PERMISSION_LABELS: Record<AdminPermission, string> = {
  overview: 'عرض التحليلات والمؤشرات المالية',
  orders: 'إدارة واستعراض الطلبات',
  rates: 'إدارة التسعير والهوامش',
  payments: 'إدارة الحسابات المصرفية والمحافظ',
  users: 'إدارة سجلات العملاء وتوثيق الهوية',
  referrals: 'إدارة برنامج الإحالات والمكافآت',
  support: 'متابعة وتنفيذ تذاكر الدعم الفني',
  notifications: 'إدارة الإشعارات والقوالب',
  content: 'إدارة المحتوى والهوية البصرية',
  seo: 'إعدادات المنصة وSEO',
  audit: 'عرض السجل المالي والتدقيق الأمني (Audit)',
  staff: 'إدارة الأدوار والصلاحيات (RBAC)',
};

export interface AdminPermissionDirectoryItem {
  key: AdminPermission;
  title: string;
  category: string;
  description: string;
}

export const ADMIN_PERMISSIONS_DIRECTORY: AdminPermissionDirectoryItem[] = [
  {
    key: 'orders',
    title: 'إدارة واستعراض الطلبات',
    category: 'العمليات',
    description: 'الاطلاع على كافة طلبات الشراء والبيع، فحص إيصالات الدفع ومعاملات BNB (BEP20) وTRON (TRC20)، واعتماد أو رفض الطلبات.',
  },
  {
    key: 'rates',
    title: 'إدارة التسعير والهوامش',
    category: 'المالية',
    description: 'تعديل سعر الصرف الأساسي، هوامش الشراء والبيع، حدود الطلبات اليومية، وإيقاف أو تشغيل التداول.',
  },
  {
    key: 'payments',
    title: 'إدارة الحسابات المصرفية والمحافظ',
    category: 'المالية',
    description: 'إضافة وتعديل حسابات المصارف الليبية (LYPay وOnePay والتحويل المصرفي) وعناوين محافظ الشبكات (BEP20 وTRC20).',
  },
  {
    key: 'users',
    title: 'إدارة سجلات العملاء وتوثيق الهوية',
    category: 'المستخدمون',
    description: 'مراجعة جوازات السفر وشهادات الميلاد، اعتماد التوثيق أو طلب إعادة التوثيق، وتعليق أو تفعيل حسابات العملاء.',
  },
  {
    key: 'referrals',
    title: 'إدارة برنامج الإحالات والمكافآت',
    category: 'التسويق والمالية',
    description: 'ضبط قواعد ومكافآت الإحالات، اعتماد أو رفض المكافآت المعلقة، مراجعة الحالات المشبوهة، وعكس أو تعديل القيود المالية.',
  },
  {
    key: 'support',
    title: 'متابعة وتنفيذ تذاكر الدعم الفني',
    category: 'الدعم والخدمات',
    description: 'استعراض رسائل العملاء من صفحة التواصل وتحديث حالة المعالجة وإضافة ملاحظات فريق الدعم.',
  },
  {
    key: 'notifications',
    title: 'إدارة الإشعارات والقوالب',
    category: 'التسويق والتواصل',
    description: 'إرسال إشعارات جماعية أو مخصصة داخل التطبيق وعبر Web Push وضبط قوالب التنبيهات التلقائية.',
  },
  {
    key: 'content',
    title: 'إدارة المحتوى والهوية البصرية',
    category: 'المحتوى',
    description: 'تعديل شعار المنصة وأيقونات التطبيق، البانر الإعلاني، وضع الصيانة، بيانات التواصل، ومحتوى الصفحات العامة.',
  },
  {
    key: 'seo',
    title: 'إعدادات المنصة وSEO',
    category: 'النظام',
    description: 'تحديث عناوين محركات البحث، الكلمات المفتاحية، بيانات OpenGraph وSchema.org لكل صفحة عامة.',
  },
  {
    key: 'overview',
    title: 'عرض التحليلات والمؤشرات المالية',
    category: 'التقارير',
    description: 'الاطلاع على مؤشرات التداول اليومية والأرباح والعمولات وجاهزية التكاملات في لوحة القيادة.',
  },
  {
    key: 'audit',
    title: 'عرض السجل المالي والتدقيق الأمني (Audit)',
    category: 'الأمان',
    description: 'مراقبة القيود المالية غير القابلة للتعديل وسجل كافة العمليات الإدارية الحساسة وعناوين الـ IP.',
  },
  {
    key: 'staff',
    title: 'إدارة الأدوار والصلاحيات (RBAC)',
    category: 'الإدارة العليا',
    description: 'إنشاء الأدوار المخصصة، ضبط مصفوفة الصلاحيات، وتعيين طاقم العمل (حصري للمالك / المدير العام فقط).',
  },
];

export interface AdminRoleDefinition {
  id: string;
  slug: string;
  name_ar: string;
  description_ar: string;
  permissions_json: AdminPermission[];
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminStaff {
  id: string;
  full_name: string;
  username: string;
  password_hash: string;
  role: StaffRole;
  permissions_json: AdminPermission[];
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminSession {
  id: string;
  actor_type: 'super_admin' | 'staff';
  staff_id: string | null;
  actor_name: string;
  actor_role: string;
  token_hash: string;
  user_agent: string | null;
  ip_address: string | null;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

export type AnalyticsRange = 'today' | '7d' | '30d' | '90d';

export type TrafficSourceKey =
  | 'pwa'
  | 'direct'
  | 'google'
  | 'facebook'
  | 'telegram'
  | 'whatsapp'
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'x'
  | 'search'
  | 'other';

export type AnalyticsDeviceType = 'mobile' | 'tablet' | 'desktop';
export type AnalyticsOsType = 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'other';

export interface SiteAnalyticsDayBucket {
  date: string;
  visits: number;
  pageViews: number;
  pwaVisits: number;
  pwaInstalls: number;
  uniqueVisitorIds: string[];
  hourlyVisits: number[];
  sources: Record<string, number>;
  pages: Record<string, number>;
  devices: Record<string, number>;
  osCounts: Record<string, number>;
}

export interface SiteAnalyticsActiveSession {
  sessionId: string;
  visitorId: string;
  currentPath: string;
  source: TrafficSourceKey;
  deviceType: AnalyticsDeviceType;
  os: AnalyticsOsType;
  isPwa: boolean;
  lastSeenAt: string;
  startedAt: string;
}

export interface SiteAnalyticsRecentEvent {
  id: string;
  type: 'visit' | 'pwa_install';
  path: string;
  source: TrafficSourceKey;
  deviceType: AnalyticsDeviceType;
  os: AnalyticsOsType;
  isPwa: boolean;
  referrerDomain: string | null;
  createdAt: string;
}

export interface SiteAnalyticsStore {
  version: number;
  totalVisitsAllTime: number;
  totalPageViewsAllTime: number;
  knownVisitorIds: string[];
  extraArchivedUniqueVisitors: number;
  pwaInstalledVisitorIds: string[];
  extraArchivedPwaInstalls: number;
  pwaInstallsByOs: {
    android: number;
    ios: number;
    desktop: number;
    other: number;
  };
  referrerDomains: Record<string, number>;
  daily: Record<string, SiteAnalyticsDayBucket>;
  activeSessions: Record<string, SiteAnalyticsActiveSession>;
  recentEvents: SiteAnalyticsRecentEvent[];
  updatedAt: string;
}

export interface AdminAnalyticsResponse {
  range: AnalyticsRange;
  generatedAt: string;
  kpis: {
    liveNowCount: number;
    livePwaCount: number;
    liveBrowserCount: number;
    uniqueVisitorsInRange: number;
    visitsInRange: number;
    pageViewsInRange: number;
    totalUniqueVisitorsAllTime: number;
    totalVisitsAllTime: number;
    pwaInstallsTotal: number;
    pwaInstallsInRange: number;
    pwaSharePercent: number;
    todayVisits: number;
    todayUniqueVisitors: number;
    peakHour: number;
    peakHourVisits: number;
  };
  dailySeries: Array<{
    date: string;
    label: string;
    visits: number;
    uniqueVisitors: number;
    pageViews: number;
    pwaVisits: number;
    pwaInstalls: number;
  }>;
  hourlyDistribution: Array<{
    hour: number;
    label: string;
    visits: number;
    sharePercent: number;
  }>;
  periodBreakdown: Array<{
    key: 'night' | 'morning' | 'afternoon' | 'evening';
    label: string;
    rangeLabel: string;
    visits: number;
    sharePercent: number;
  }>;
  sources: Array<{
    key: TrafficSourceKey;
    label: string;
    visits: number;
    sharePercent: number;
  }>;
  topReferrerDomains: Array<{
    domain: string;
    visits: number;
  }>;
  devices: Array<{
    key: AnalyticsDeviceType;
    label: string;
    visits: number;
    sharePercent: number;
  }>;
  osBreakdown: Array<{
    key: AnalyticsOsType;
    label: string;
    visits: number;
    sharePercent: number;
  }>;
  pwaByPlatform: {
    android: number;
    ios: number;
    desktop: number;
    other: number;
  };
  topPages: Array<{
    path: string;
    label: string;
    views: number;
    sharePercent: number;
  }>;
  liveSessions: Array<{
    sessionId: string;
    currentPath: string;
    pathLabel: string;
    source: TrafficSourceKey;
    sourceLabel: string;
    deviceType: AnalyticsDeviceType;
    os: AnalyticsOsType;
    isPwa: boolean;
    lastSeenAt: string;
  }>;
  recentEvents: Array<{
    id: string;
    type: 'visit' | 'pwa_install';
    path: string;
    pathLabel: string;
    source: TrafficSourceKey;
    sourceLabel: string;
    deviceType: AnalyticsDeviceType;
    os: AnalyticsOsType;
    isPwa: boolean;
    referrerDomain: string | null;
    createdAt: string;
  }>;
}

// --- Internal LYD Wallet & Top-Up Types ---
export type WalletTopupStatus =
  | 'pending_review'
  | 'under_review'
  | 'needs_edit'
  | 'completed'
  | 'rejected';

export interface WalletBalanceRecord {
  balance_lyd: number;
  total_deposited_lyd: number;
  total_spent_lyd: number;
  updated_at: string;
}

export interface WalletTopupRequest {
  id: string;
  request_number: string;
  idempotency_key: string;
  user_id: string;
  amount_lyd: number;
  payment_method: 'lypay' | 'onepay' | 'bank_transfer';
  bank_account_id: string | null;
  sender_name: string;
  sender_bank: string;
  transfer_reference: string;
  receipt_url: string;
  status: WalletTopupStatus;
  admin_notes: string | null;
  reviewed_by: string | null;
  credited_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EnrichedWalletTopupRequest extends WalletTopupRequest {
  user: User | null;
  bank_account: PaymentAccount | null;
}

export type WalletTransactionType =
  | 'topup_credit'
  | 'buy_debit'
  | 'buy_refund'
  | 'admin_credit'
  | 'admin_debit'
  | 'referral_transfer';

export interface WalletTransaction {
  id: string;
  user_id: string;
  type: WalletTransactionType;
  amount_lyd: number;
  balance_after_lyd: number;
  reference_id: string | null;
  description: string;
  created_by: string | null;
  created_at: string;
}

export interface WalletControlSettings {
  wallet_topup_enabled: boolean;
  wallet_buy_only: boolean;
  min_topup_lyd: number;
  max_topup_lyd: number;
  updated_at: string;
}

export interface WalletOrderMeta {
  paid_from_wallet: boolean;
  wallet_debited_lyd: number;
  wallet_refunded_at: string | null;
}

export interface WalletStore {
  version: number;
  settings: WalletControlSettings;
  balances: Record<string, WalletBalanceRecord>;
  topups: WalletTopupRequest[];
  transactions: WalletTransaction[];
  walletOrderMeta: Record<string, WalletOrderMeta>;
  updatedAt: string;
}

// --- Referral Program (Viral Profit Engine) ---
export type ReferralAttributionStatus = 'pending_kyc' | 'qualified' | 'flagged' | 'rejected';
export type ReferralRewardStatus = 'pending' | 'approved' | 'paid' | 'rejected' | 'reversed';
export type ReferralLedgerEntryType =
  | 'pending_reward'
  | 'approved_reward'
  | 'paid_reward'
  | 'reversal'
  | 'withdrawal_or_wallet_transfer'
  | 'admin_adjustment';

export interface ReferralSettings {
  id: string;
  is_enabled: boolean;
  require_kyc_verified: boolean;
  auto_approve_rewards: boolean;
  reward_cents: number;
  qualifying_usdt: number;
  min_withdrawal_cents: number;
  max_reward_per_user_cents: number | null;
  updated_by: string | null;
  updated_at: string;
}

export interface ReferralCode {
  id: string;
  user_id: string;
  code: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ReferralAttribution {
  id: string;
  referrer_user_id: string;
  referred_user_id: string;
  referral_code_id: string;
  referral_code: string;
  status: ReferralAttributionStatus;
  cumulative_eligible_micro_usdt: number;
  cumulative_rewarded_cents: number;
  is_suspicious: boolean;
  suspicious_reasons: string[];
  signup_ip: string | null;
  signup_device_hash: string | null;
  qualified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReferralReward {
  id: string;
  attribution_id: string;
  referrer_user_id: string;
  referred_user_id: string;
  order_id: string;
  order_number: string;
  order_usdt_micro: number;
  cumulative_usdt_micro_after: number;
  reward_cents: number;
  status: ReferralRewardStatus;
  exchange_rate_applied: number | null;
  lyd_amount_fils: number | null;
  approved_by: string | null;
  approved_at: string | null;
  paid_at: string | null;
  reversed_at: string | null;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReferralLedgerEntry {
  id: string;
  idempotency_key: string;
  referrer_user_id: string;
  referred_user_id: string | null;
  attribution_id: string | null;
  reward_id: string | null;
  order_id: string | null;
  entry_type: ReferralLedgerEntryType;
  amount_usd_cents: number;
  exchange_rate_applied: number | null;
  amount_lyd_fils: number | null;
  balance_after_approved_cents: number;
  description: string;
  created_by: string | null;
  created_at: string;
}

export interface ReferralAuditLog {
  id: string;
  actor_id: string | null;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  reason: string | null;
  details_json: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface ReferralStore {
  version: number;
  settings: ReferralSettings;
  codes: ReferralCode[];
  attributions: ReferralAttribution[];
  rewards: ReferralReward[];
  ledger: ReferralLedgerEntry[];
  audit_logs: ReferralAuditLog[];
  updatedAt: string;
}

export interface ReferralBalances {
  pendingCents: number;
  approvedCents: number;
  paidCents: number;
  reversedCents: number;
  totalEarnedCents: number;
  approvedLydFils: number;
  pendingLydFils: number;
  paidLydFils: number;
}


