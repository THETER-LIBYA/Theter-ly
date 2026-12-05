import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const platforms = await db.listTradingPlatforms(true);
  return NextResponse.json({ platforms });
}
