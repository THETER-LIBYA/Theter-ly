import { NextRequest, NextResponse } from 'next/server';
import {
  extractExternalDomain,
  normalizeTrackedPath,
  parseDeviceAndOs,
  resolveTrafficSource,
} from '@/lib/analytics';
import { db } from '@/lib/db';
import { checkRateLimit, getClientIp, verifyOrigin } from '@/lib/security';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{8,80}$/;

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`analytics:${ip}`, 150, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many analytics events' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const visitorId = typeof body.visitorId === 'string' ? body.visitorId.trim() : '';
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  const eventTypeRaw = typeof body.eventType === 'string' ? body.eventType.trim() : '';
  const rawPath = typeof body.path === 'string' ? body.path : '/';

  if (!SAFE_ID_REGEX.test(visitorId) || !SAFE_ID_REGEX.test(sessionId)) {
    return NextResponse.json({ error: 'Invalid analytics identifiers' }, { status: 400 });
  }

  if (
    eventTypeRaw !== 'pageview' &&
    eventTypeRaw !== 'heartbeat' &&
    eventTypeRaw !== 'pwa_install'
  ) {
    return NextResponse.json({ error: 'Invalid event type' }, { status: 400 });
  }

  const cleanPath = normalizeTrackedPath(rawPath);
  if (!cleanPath) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  const isNewSession = body.isNewSession === true;
  const isStandalone = body.isStandalone === true;
  const rawReferrer = typeof body.referrer === 'string' ? body.referrer.slice(0, 500) : null;
  const rawUtmSource = typeof body.utmSource === 'string' ? body.utmSource.slice(0, 64) : null;
  const clientOsHint = typeof body.clientOsHint === 'string' ? body.clientOsHint.slice(0, 24) : null;

  const selfHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const referrerDomain = extractExternalDomain(rawReferrer, selfHost);
  const source = resolveTrafficSource({
    utmSource: rawUtmSource,
    referrerDomain,
    isStandalone,
  });

  const { deviceType, os } = parseDeviceAndOs(req.headers.get('user-agent'), clientOsHint);

  try {
    await db.recordAnalyticsEvent({
      visitorId,
      sessionId,
      eventType: eventTypeRaw,
      isNewSession,
      path: cleanPath,
      source,
      deviceType,
      os,
      isStandalone,
      referrerDomain,
    });
  } catch (err) {
    console.error('Analytics track error:', err);
    return NextResponse.json({ error: 'Failed to record event' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
