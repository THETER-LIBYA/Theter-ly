import { NextRequest } from 'next/server';

export interface WebAuthnRpConfig {
  rpName: string;
  rpID: string;
  expectedOrigins: string[];
}

export function getWebAuthnRpConfig(req: NextRequest): WebAuthnRpConfig {
  const rawHost =
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    'zarnixpay.ly';

  const hostOnly = rawHost.split(',')[0].trim();
  const hostname = hostOnly.split(':')[0].toLowerCase();
  const proto = (req.headers.get('x-forwarded-proto') || (hostname === 'localhost' || hostname === '127.0.0.1' ? 'http' : 'https'))
    .split(',')[0]
    .trim();

  // Share passkeys cleanly between zarnixpay.ly and www.zarnixpay.ly
  const rpID =
    hostname === 'www.zarnixpay.ly' || hostname.endsWith('.zarnixpay.ly')
      ? 'zarnixpay.ly'
      : hostname;

  const expectedOrigins = new Set<string>([
    `${proto}://${hostOnly}`,
    'https://zarnixpay.ly',
    'https://www.zarnixpay.ly',
  ]);

  const originHeader = req.headers.get('origin');
  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.host.toLowerCase() === hostOnly.toLowerCase()) {
        expectedOrigins.add(parsed.origin);
      }
    } catch {
      // ignore invalid origin header
    }
  }

  if (process.env.APP_URL) {
    try {
      expectedOrigins.add(new URL(process.env.APP_URL).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }

  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    expectedOrigins.add(`http://${hostOnly}`);
    expectedOrigins.add(`https://${hostOnly}`);
  }

  return {
    rpName: 'ZarnixPay',
    rpID,
    expectedOrigins: Array.from(expectedOrigins),
  };
}
