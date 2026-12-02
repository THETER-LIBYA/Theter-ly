import type {
  AnalyticsDeviceType,
  AnalyticsOsType,
  SiteAnalyticsDayBucket,
  SiteAnalyticsStore,
  TrafficSourceKey,
} from './types';

export const TRAFFIC_SOURCE_LABELS: Record<TrafficSourceKey, string> = {
  pwa: 'التطبيق المثبت (PWA)',
  direct: 'دخول مباشر',
  google: 'بحث Google',
  facebook: 'فيسبوك (Facebook)',
  telegram: 'تيليجرام (Telegram)',
  whatsapp: 'واتساب (WhatsApp)',
  instagram: 'إنستغرام (Instagram)',
  tiktok: 'تيك توك (TikTok)',
  youtube: 'يوتيوب (YouTube)',
  x: 'منصة X',
  search: 'محركات بحث أخرى',
  other: 'مواقع خارجية أخرى',
};

export const ANALYTICS_DEVICE_LABELS: Record<AnalyticsDeviceType, string> = {
  mobile: 'هاتف محمول',
  tablet: 'جهاز لوحي',
  desktop: 'حاسوب مكتبي',
};

export const ANALYTICS_OS_LABELS: Record<AnalyticsOsType, string> = {
  android: 'أندرويد (Android)',
  ios: 'آيفون / آيباد (iOS)',
  windows: 'ويندوز (Windows)',
  macos: 'ماك (macOS)',
  linux: 'لينكس (Linux)',
  other: 'أنظمة أخرى',
};

export const ANALYTICS_PAGE_LABELS: Record<string, string> = {
  '/': 'الصفحة الرئيسية',
  '/buy': 'صفحة شراء USDT',
  '/sell': 'صفحة بيع USDT',
  '/rates': 'أسعار الصرف المباشرة',
  '/orders': 'سجل الطلبات',
  '/profile': 'الملف الشخصي والتوثيق',
  '/notifications': 'مركز الإشعارات',
  '/auth': 'تسجيل الدخول / حساب جديد',
  '/about': 'من نحن',
  '/how-it-works': 'آلية الشراء والبيع',
  '/faq': 'الأسئلة الشائعة',
  '/contact': 'اتصل بنا والدعم',
  '/terms': 'الشروط والأحكام',
  '/privacy': 'سياسة الخصوصية',
  '/security': 'الأمان والموثوقية',
  '/rewards': 'المكافآت والعروض',
  '/risk-disclosure': 'الإفصاحات والمخاطر',
};

export function getAnalyticsPageLabel(path: string): string {
  if (ANALYTICS_PAGE_LABELS[path]) return ANALYTICS_PAGE_LABELS[path];
  if (path.startsWith('/orders/')) return 'تفاصيل طلب';
  return path;
}

export function normalizeTrackedPath(rawPath: string): string | null {
  const trimmed = (rawPath || '').trim();
  if (!trimmed.startsWith('/')) return null;
  const withoutHash = trimmed.split('#')[0] || '/';
  const withoutQuery = withoutHash.split('?')[0] || '/';
  const clean = withoutQuery.length > 1 ? withoutQuery.replace(/\/+$/, '') : '/';
  if (clean.startsWith('/admin') || clean.startsWith('/api') || clean.startsWith('/_next')) {
    return null;
  }
  return clean.slice(0, 120);
}

export function toTripoliDayAndHour(dateInput: Date = new Date()): {
  dayKey: string;
  hour: number;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Tripoli',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(dateInput);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const dayKey = `${map.year || '2026'}-${map.month || '01'}-${map.day || '01'}`;
  const rawHour = Number.parseInt(map.hour || '0', 10);
  const hour = Number.isFinite(rawHour) ? Math.max(0, Math.min(23, rawHour % 24)) : 0;
  return { dayKey, hour };
}

export function extractExternalDomain(referrer?: string | null, selfHost?: string | null): string | null {
  if (!referrer) return null;
  const trimmed = referrer.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!hostname) return null;
    if (selfHost) {
      const cleanSelfHost = selfHost.split(':')[0].toLowerCase().replace(/^www\./, '');
      if (cleanSelfHost && (hostname === cleanSelfHost || hostname.endsWith(`.${cleanSelfHost}`))) {
        return null;
      }
    }
    return hostname.slice(0, 120);
  } catch {
    return null;
  }
}

export function resolveTrafficSource(params: {
  utmSource?: string | null;
  referrerDomain?: string | null;
  isStandalone?: boolean;
}): TrafficSourceKey {
  const utm = (params.utmSource || '').trim().toLowerCase();
  if (utm) {
    if (utm.includes('fb') || utm.includes('facebook') || utm === 'meta') return 'facebook';
    if (utm.includes('tg') || utm.includes('telegram')) return 'telegram';
    if (utm.includes('wa') || utm.includes('whatsapp')) return 'whatsapp';
    if (utm.includes('ig') || utm.includes('instagram')) return 'instagram';
    if (utm.includes('tt') || utm.includes('tiktok')) return 'tiktok';
    if (utm.includes('yt') || utm.includes('youtube')) return 'youtube';
    if (utm === 'x' || utm.includes('twitter')) return 'x';
    if (utm.includes('google')) return 'google';
    if (utm.includes('pwa') || utm.includes('app')) return 'pwa';
  }

  const host = (params.referrerDomain || '').toLowerCase();
  if (host) {
    if (host === 'fb.com' || host.endsWith('facebook.com') || host === 'fb.me' || host === 'm.me') {
      return 'facebook';
    }
    if (host === 't.me' || host.endsWith('telegram.org') || host.endsWith('telegram.me')) {
      return 'telegram';
    }
    if (host === 'wa.me' || host.endsWith('whatsapp.com')) {
      return 'whatsapp';
    }
    if (host.endsWith('instagram.com') || host === 'instagr.am') {
      return 'instagram';
    }
    if (host.endsWith('tiktok.com')) {
      return 'tiktok';
    }
    if (host.endsWith('youtube.com') || host === 'youtu.be') {
      return 'youtube';
    }
    if (host === 't.co' || host.endsWith('twitter.com') || host === 'x.com') {
      return 'x';
    }
    if (host === 'google.com' || host.startsWith('google.') || host.includes('.google.')) {
      return 'google';
    }
    if (
      host.includes('bing.com') ||
      host.includes('duckduckgo.com') ||
      host.includes('yahoo.com') ||
      host.includes('yandex.') ||
      host.includes('baidu.com')
    ) {
      return 'search';
    }
    return 'other';
  }

  if (params.isStandalone) {
    return 'pwa';
  }

  return 'direct';
}

export function parseDeviceAndOs(
  userAgent: string | null | undefined,
  clientOsHint?: string | null
): { deviceType: AnalyticsDeviceType; os: AnalyticsOsType } {
  const ua = (userAgent || '').toLowerCase();
  const hint = (clientOsHint || '').toLowerCase();

  let os: AnalyticsOsType = 'other';
  if (/iphone|ipad|ipod/.test(ua) || hint === 'ios') {
    os = 'ios';
  } else if (/android/.test(ua) || hint === 'android') {
    os = 'android';
  } else if (/windows nt|win32|win64/.test(ua) || hint === 'windows') {
    os = 'windows';
  } else if (/macintosh|mac os x/.test(ua) || hint === 'macos') {
    os = 'macos';
  } else if (/linux|x11/.test(ua) || hint === 'linux') {
    os = 'linux';
  }

  let deviceType: AnalyticsDeviceType = 'desktop';
  if (/ipad|tablet|playbook|silk/.test(ua) || (/android/.test(ua) && !/mobile/.test(ua))) {
    deviceType = 'tablet';
  } else if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/.test(ua)) {
    deviceType = 'mobile';
  } else if (os === 'ios' || os === 'android') {
    deviceType = 'mobile';
  }

  return { deviceType, os };
}

export function createEmptyDayBucket(date: string): SiteAnalyticsDayBucket {
  return {
    date,
    visits: 0,
    pageViews: 0,
    pwaVisits: 0,
    pwaInstalls: 0,
    uniqueVisitorIds: [],
    hourlyVisits: Array.from({ length: 24 }, () => 0),
    sources: {},
    pages: {},
    devices: {},
    osCounts: {},
  };
}

export function createInitialSiteAnalyticsStore(): SiteAnalyticsStore {
  return {
    version: 1,
    totalVisitsAllTime: 0,
    totalPageViewsAllTime: 0,
    knownVisitorIds: [],
    extraArchivedUniqueVisitors: 0,
    pwaInstalledVisitorIds: [],
    extraArchivedPwaInstalls: 0,
    pwaInstallsByOs: {
      android: 0,
      ios: 0,
      desktop: 0,
      other: 0,
    },
    referrerDomains: {},
    daily: {},
    activeSessions: {},
    recentEvents: [],
    updatedAt: new Date().toISOString(),
  };
}
