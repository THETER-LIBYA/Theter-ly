import { NextRequest, NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/auth';
import { db } from '@/lib/db';
import type { AnalyticsRange } from '@/lib/types';

export async function GET(req: NextRequest) {
  const check = await requireAdminPermission(req, 'overview');
  if (!check.ok) return check.response;

  const rangeParam = req.nextUrl.searchParams.get('range');
  const range: AnalyticsRange =
    rangeParam === 'today' || rangeParam === '7d' || rangeParam === '30d' || rangeParam === '90d'
      ? rangeParam
      : '7d';

  const summary = await db.getAdminAnalyticsSummary(range);
  return NextResponse.json(summary);
}
