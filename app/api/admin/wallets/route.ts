import { NextRequest, NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { getClientIp, isValidWalletAddressForNetwork, sanitizeUrl, verifyOrigin } from '@/lib/security';
import type { CryptoNetwork } from '@/lib/types';

export async function GET(req: NextRequest) {
  const check = await requireAdminPermission(req, 'payments');
  if (!check.ok) return check.response;
  const wallets = await db.listPlatformWallets(false);
  return NextResponse.json({ wallets });
}

export async function POST(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }
  const check = await requireAdminPermission(req, 'payments');
  if (!check.ok) return check.response;
  const { admin } = check;

  const body = (await req.json()) as {
    id?: string;
    label: string;
    network?: string;
    address: string;
    qr_code_url?: string | null;
    is_active?: boolean;
  };

  const rawNet = (body.network || 'TRC20').trim().toUpperCase();
  if (rawNet !== 'BEP20' && rawNet !== 'TRC20') {
    return NextResponse.json(
      { error: 'يرجى اختيار شبكة صالحة (BEP20 أو TRC20)' },
      { status: 400 }
    );
  }
  const network: CryptoNetwork = rawNet;

  if (!body.label?.trim() || !isValidWalletAddressForNetwork(body.address || '', network)) {
    return NextResponse.json(
      {
        error:
          network === 'BEP20'
            ? 'يرجى إدخال اسم المحفظة وعنوان BNB Smart Chain (BEP20) صحيح يبدأ بـ 0x ويتكون من 42 خانة'
            : 'يرجى إدخال اسم المحفظة وعنوان TRON (TRC20) صحيح يبدأ بحرف T ويتكون من 34 خانة',
      },
      { status: 400 }
    );
  }

  try {
    const saved = await db.savePlatformWallet({
      id: body.id,
      label: body.label.trim(),
      network,
      address: body.address.trim(),
      qr_code_url: body.qr_code_url ? sanitizeUrl(body.qr_code_url) || null : null,
      is_active: body.is_active ?? false,
    });

    await db.appendAuditLog({
      actor_id: admin.actorId,
      actor_role: admin.actorRole,
      action: body.id ? 'WALLET_UPDATED' : 'WALLET_CREATED',
      target_type: 'platform_wallet',
      target_id: saved.id,
      details_json: {
        label: saved.label,
        network: saved.network,
        address: saved.address,
        is_active: saved.is_active,
      },
      ip_address: getClientIp(req),
    });

    return NextResponse.json({ ok: true, wallet: saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر حفظ المحفظة' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!verifyOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به' }, { status: 403 });
  }
  const check = await requireAdminPermission(req, 'payments');
  if (!check.ok) return check.response;
  const { admin } = check;

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'معرف المحفظة مطلوب' }, { status: 400 });
  }

  try {
    await db.deletePlatformWallet(id);
    await db.appendAuditLog({
      actor_id: admin.actorId,
      actor_role: admin.actorRole,
      action: 'WALLET_DELETED',
      target_type: 'platform_wallet',
      target_id: id,
      details_json: {},
      ip_address: getClientIp(req),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'تعذر حذف المحفظة' },
      { status: 500 }
    );
  }
}
