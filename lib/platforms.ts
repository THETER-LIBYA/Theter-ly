import type {
  Order,
  PlatformDeliveryMode,
  TradingPlatform,
  TradingPlatformCategory,
  TradingPlatformStoreState,
} from './types';

export const TRADING_PLATFORM_CATEGORY_LABELS: Record<TradingPlatformCategory, string> = {
  crypto: 'منصات العملات الرقمية',
  forex: 'منصات الفوركس',
  other: 'منصات تداول أخرى',
};

export function buildDefaultTradingPlatforms(now = new Date().toISOString()): TradingPlatform[] {
  return [
    {
      id: 'plat-binance',
      slug: 'binance',
      name: 'Binance',
      name_ar: 'منصة Binance',
      category: 'crypto',
      subtitle_ar: 'منصة العملات الرقمية الأولى عالمياً',
      banner_tagline_ar: 'شحن فوري لحسابك في Binance عبر UID أو عنوان المحفظة',
      brand_color: '#F3BA2F',
      logo_url: null,
      default_delivery_mode: 'uid',
      supports_wallet: true,
      supports_uid: true,
      uid_label_ar: 'معرّف الحساب (Binance UID)',
      uid_placeholder_ar: 'أدخل رقم حسابك (UID) في Binance',
      is_active: true,
      display_order: 1,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'plat-bybit',
      slug: 'bybit',
      name: 'Bybit',
      name_ar: 'منصة Bybit',
      category: 'crypto',
      subtitle_ar: 'تداول العقود والسبوت بسرعة عالية',
      banner_tagline_ar: 'شحن مباشر لحسابك في Bybit خلال دقائق',
      brand_color: '#F7A600',
      logo_url: null,
      default_delivery_mode: 'uid',
      supports_wallet: true,
      supports_uid: true,
      uid_label_ar: 'معرّف الحساب (Bybit UID)',
      uid_placeholder_ar: 'أدخل رقم حسابك (UID) في Bybit',
      is_active: true,
      display_order: 2,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'plat-mexc',
      slug: 'mexc',
      name: 'MEXC',
      name_ar: 'منصة MEXC',
      category: 'crypto',
      subtitle_ar: 'أكبر تنوع للعملات الرقمية والسيولة',
      banner_tagline_ar: 'اشحن حسابك في MEXC بأفضل سعر في السوق',
      brand_color: '#1972E2',
      logo_url: null,
      default_delivery_mode: 'uid',
      supports_wallet: true,
      supports_uid: true,
      uid_label_ar: 'معرّف الحساب (MEXC UID)',
      uid_placeholder_ar: 'أدخل رقم حسابك (UID) في MEXC',
      is_active: true,
      display_order: 3,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'plat-gateio',
      slug: 'gateio',
      name: 'Gate.io',
      name_ar: 'منصة Gate.io',
      category: 'crypto',
      subtitle_ar: 'بوابة تداول عالمية موثوقة',
      banner_tagline_ar: 'شحن سريع وآمن لحسابك في Gate.io',
      brand_color: '#17E6A1',
      logo_url: null,
      default_delivery_mode: 'uid',
      supports_wallet: true,
      supports_uid: true,
      uid_label_ar: 'معرّف الحساب (Gate.io UID)',
      uid_placeholder_ar: 'أدخل رقم حسابك (UID) في Gate.io',
      is_active: true,
      display_order: 4,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'plat-xm',
      slug: 'xm',
      name: 'XM',
      name_ar: 'شركة XM',
      category: 'forex',
      subtitle_ar: 'تداول الفوركس والذهب والمؤشرات العالمية',
      banner_tagline_ar: 'اشحن حساب التداول الخاص بك في XM عبر USDT بسهولة',
      brand_color: '#DE2A2A',
      logo_url: null,
      default_delivery_mode: 'wallet',
      supports_wallet: true,
      supports_uid: true,
      uid_label_ar: 'رقم حساب التداول (MT4/MT5 ID)',
      uid_placeholder_ar: 'أدخل رقم حساب التداول أو معرّف الحساب في XM',
      is_active: true,
      display_order: 5,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'plat-exness',
      slug: 'exness',
      name: 'Exness',
      name_ar: 'شركة Exness',
      category: 'forex',
      subtitle_ar: 'فروقات أسعار منخفضة وسحب فوري',
      banner_tagline_ar: 'تمويل مباشر لمحفظة أو حساب Exness عبر USDT',
      brand_color: '#FFCF01',
      logo_url: null,
      default_delivery_mode: 'wallet',
      supports_wallet: true,
      supports_uid: true,
      uid_label_ar: 'رقم حساب التداول (Exness ID)',
      uid_placeholder_ar: 'أدخل رقم حساب التداول في Exness',
      is_active: true,
      display_order: 6,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'plat-icmarkets',
      slug: 'icmarkets',
      name: 'IC Markets',
      name_ar: 'شركة IC Markets',
      category: 'forex',
      subtitle_ar: 'سيولة مؤسسية وتنفيذ فائق السرعة',
      banner_tagline_ar: 'اشحن حساب IC Markets مباشرة عبر عنوان محفظة الإيداع',
      brand_color: '#22C55E',
      logo_url: null,
      default_delivery_mode: 'wallet',
      supports_wallet: true,
      supports_uid: true,
      uid_label_ar: 'رقم حساب التداول (IC Markets ID)',
      uid_placeholder_ar: 'أدخل رقم حساب التداول في IC Markets',
      is_active: true,
      display_order: 7,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'plat-fbs',
      slug: 'fbs',
      name: 'FBS',
      name_ar: 'شركة FBS',
      category: 'forex',
      subtitle_ar: 'وسيط فوركس عالمي موثوق للمتداولين',
      banner_tagline_ar: 'تمويل سريع وآمن لحسابك في FBS بـ USDT',
      brand_color: '#18A34A',
      logo_url: null,
      default_delivery_mode: 'wallet',
      supports_wallet: true,
      supports_uid: true,
      uid_label_ar: 'رقم حساب التداول (FBS ID)',
      uid_placeholder_ar: 'أدخل رقم حساب التداول في FBS',
      is_active: true,
      display_order: 8,
      created_at: now,
      updated_at: now,
    },
  ];
}

export function createInitialTradingPlatformStore(): TradingPlatformStoreState {
  const now = new Date().toISOString();
  return {
    version: 1,
    platforms: buildDefaultTradingPlatforms(now),
    updatedAt: now,
  };
}

export function normalizeTradingPlatformStore(
  raw: Partial<TradingPlatformStoreState> | null | undefined
): TradingPlatformStoreState {
  const base = createInitialTradingPlatformStore();
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.platforms) || raw.platforms.length === 0) {
    return base;
  }

  const normalized = raw.platforms
    .filter((p): p is TradingPlatform => Boolean(p && typeof p === 'object' && p.name && p.slug))
    .map((p, idx) => {
      const supportsWallet = typeof p.supports_wallet === 'boolean' ? p.supports_wallet : true;
      const supportsUid = typeof p.supports_uid === 'boolean' ? p.supports_uid : true;
      const defaultMode: PlatformDeliveryMode =
        p.default_delivery_mode === 'uid' && supportsUid
          ? 'uid'
          : supportsWallet
            ? 'wallet'
            : 'uid';
      return {
        id: String(p.id || `plat-${p.slug}`),
        slug: String(p.slug).toLowerCase().replace(/[^a-z0-9-_]/g, ''),
        name: String(p.name).trim(),
        name_ar: String(p.name_ar || p.name).trim(),
        category: (p.category === 'crypto' || p.category === 'forex' ? p.category : 'other') as TradingPlatformCategory,
        subtitle_ar: String(p.subtitle_ar || 'منصة تداول مدعومة للشحن الفوري').trim(),
        banner_tagline_ar: String(p.banner_tagline_ar || `اشحن حسابك في ${p.name} بأمان وسرعة`).trim(),
        brand_color: String(p.brand_color || '#F5B731').trim(),
        logo_url: p.logo_url ? String(p.logo_url).trim() : null,
        default_delivery_mode: defaultMode,
        supports_wallet: supportsWallet || !supportsUid,
        supports_uid: supportsUid,
        uid_label_ar: String(p.uid_label_ar || `معرّف الحساب (${p.name} UID)`).trim(),
        uid_placeholder_ar: String(p.uid_placeholder_ar || `أدخل رقم حسابك في ${p.name}`).trim(),
        is_active: typeof p.is_active === 'boolean' ? p.is_active : true,
        display_order: Number.isFinite(Number(p.display_order)) ? Number(p.display_order) : idx + 1,
        created_at: p.created_at || base.updatedAt,
        updated_at: p.updated_at || base.updatedAt,
      };
    })
    .sort((a, b) => a.display_order - b.display_order);

  return {
    version: 1,
    platforms: normalized.length > 0 ? normalized : base.platforms,
    updatedAt: raw.updatedAt || base.updatedAt,
  };
}

export function slugifyPlatformName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `platform-${Date.now().toString(36)}`;
}

export function encodePlatformSenderBank(input: {
  usingWallet: boolean;
  senderBank?: string;
  platformName?: string | null;
}): string {
  const cleanPlatform = input.platformName?.trim();
  if (input.usingWallet) {
    return cleanPlatform ? `ZarnixPay Wallet | ${cleanPlatform}` : 'ZarnixPay Wallet';
  }
  const baseBank = (input.senderBank || '').trim();
  return cleanPlatform ? `${baseBank} [${cleanPlatform}]` : baseBank;
}

export function encodeDestinationValue(
  deliveryMode: PlatformDeliveryMode,
  value: string
): string {
  const trimmed = value.trim();
  if (deliveryMode === 'uid') {
    return trimmed.startsWith('UID:') ? trimmed : `UID:${trimmed}`;
  }
  return trimmed;
}

export function isValidAccountUid(uid: string): boolean {
  const trimmed = uid.trim().replace(/^UID:/i, '').trim();
  if (trimmed.length < 3 || trimmed.length > 64) return false;
  return /^[A-Za-z0-9._@-]+$/.test(trimmed);
}

export interface ParsedPlatformOrderMeta {
  platformName: string | null;
  deliveryMode: PlatformDeliveryMode;
  destinationValue: string;
  rawSenderBank: string;
  networkLabel: string;
}

export function parsePlatformOrderMeta(order: Order): ParsedPlatformOrderMeta {
  const senderBank = order.sender_bank || '';
  let platformName: string | null = null;
  let rawSenderBank = senderBank;

  if (senderBank.startsWith('ZarnixPay Wallet | ')) {
    platformName = senderBank.slice('ZarnixPay Wallet | '.length).trim() || null;
    rawSenderBank = 'ZarnixPay Wallet';
  } else {
    const bracketMatch = senderBank.match(/\s*\[([^\]]+)\]\s*$/);
    if (bracketMatch) {
      platformName = bracketMatch[1].trim() || null;
      rawSenderBank = senderBank.replace(/\s*\[[^\]]+\]\s*$/, '').trim();
    }
  }

  const rawDest = order.customer_wallet_address || '';
  const isUid = order.network === 'UID' || rawDest.startsWith('UID:');
  const deliveryMode: PlatformDeliveryMode = isUid ? 'uid' : 'wallet';
  const destinationValue = isUid ? rawDest.replace(/^UID:/, '').trim() : rawDest.trim();

  const networkLabel = isUid
    ? 'معرّف الحساب (UID)'
    : order.network === 'BEP20'
      ? 'BNB Smart Chain (BEP20)'
      : 'TRON (TRC20)';

  return {
    platformName,
    deliveryMode,
    destinationValue,
    rawSenderBank,
    networkLabel,
  };
}
