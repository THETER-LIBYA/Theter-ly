import { TrustedDeviceType } from './types';

export interface ParsedDeviceMetadata {
  deviceType: TrustedDeviceType;
  browser: string;
  os: string;
  deviceName: string;
}

export function parseDeviceFromUserAgent(rawUa: string | null | undefined): ParsedDeviceMetadata {
  const ua = (rawUa || '').trim();
  if (!ua) {
    return {
      deviceType: 'unknown',
      browser: 'متصفح غير معروف',
      os: 'نظام غير معروف',
      deviceName: 'جهاز غير معروف',
    };
  }

  let os = 'نظام غير معروف';
  let deviceModel = '';
  let deviceType: TrustedDeviceType = 'desktop';

  if (/iPhone/i.test(ua)) {
    os = 'iOS';
    deviceModel = 'iPhone';
    deviceType = 'mobile';
  } else if (/iPad/i.test(ua)) {
    os = 'iPadOS';
    deviceModel = 'iPad';
    deviceType = 'tablet';
  } else if (/Android/i.test(ua)) {
    const verMatch = ua.match(/Android\s+([\d.]+)/i);
    os = verMatch ? `Android ${verMatch[1].split('.')[0]}` : 'Android';
    if (/Mobile/i.test(ua)) {
      deviceType = 'mobile';
      deviceModel = 'هاتف Android';
    } else {
      deviceType = 'tablet';
      deviceModel = 'جهاز لوحي Android';
    }
  } else if (/Windows NT/i.test(ua)) {
    os = 'Windows';
    deviceModel = 'جهاز Windows';
    deviceType = 'desktop';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    os = 'macOS';
    deviceModel = 'Mac';
    deviceType = 'desktop';
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
    deviceModel = 'Chromebook';
    deviceType = 'desktop';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
    deviceModel = 'جهاز Linux';
    deviceType = 'desktop';
  }

  let browser = 'متصفح غير معروف';
  if (/EdgA|EdgiOS|Edg\//i.test(ua)) {
    browser = 'Microsoft Edge';
  } else if (/OPR\/|Opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/SamsungBrowser/i.test(ua)) {
    browser = 'Samsung Internet';
  } else if (/CriOS/i.test(ua) || (/Chrome\//i.test(ua) && !/Edg\/|OPR\/|SamsungBrowser/i.test(ua))) {
    browser = 'Google Chrome';
  } else if (/FxiOS|Firefox\//i.test(ua)) {
    browser = 'Mozilla Firefox';
  } else if (/Safari\//i.test(ua) && !/Chrome|CriOS|Edg|OPR/i.test(ua)) {
    browser = 'Safari';
  }

  const deviceName = deviceModel ? `${deviceModel} (${browser})` : browser;
  return {
    deviceType,
    browser,
    os,
    deviceName,
  };
}

export function formatDeviceTypeArabic(type: TrustedDeviceType): string {
  switch (type) {
    case 'mobile':
      return 'هاتف محمول';
    case 'tablet':
      return 'جهاز لوحي';
    case 'desktop':
      return 'كمبيوتر';
    default:
      return 'جهاز';
  }
}
