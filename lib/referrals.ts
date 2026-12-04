import crypto from 'crypto';
import { db } from './db';
import { getOrRefreshRates } from './prices';
import {
  computeCumulativeRewardCents,
  formatLydFromFils,
  formatUsdFromCents,
  formatUsdtFromMicro,
  lydFilsToNumber,
  normalizeReferralCode,
  toMicroUsdt,
  usdCentsToLydFils,
} from './referral-math';
import { dispatchNotification } from './push';
import type {
  Order,
  ReferralAttribution,
  ReferralAttributionStatus,
  ReferralBalances,
  ReferralCode,
  ReferralLedgerEntry,
  ReferralReward,
  ReferralSettings,
  User,
} from './types';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRandomReferralCode(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `ZX${out.slice(0, 6)}`;
}

export async function ensureUserReferralCode(userId: string): Promise<ReferralCode> {
  const existing = await db.getReferralCodeByUserId(userId);
  if (existing) return existing;

  return db.withReferralLock(async () => {
    const doubleCheck = await db.getReferralCodeByUserId(userId);
    if (doubleCheck) return doubleCheck;

    const now = new Date().toISOString();
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = generateRandomReferralCode(8);
      const conflict = await db.getReferralCodeByCode(candidate);
      if (conflict) continue;
      try {
        return await db.createReferralCode({
          id: crypto.randomUUID(),
          user_id: userId,
          code: candidate,
          is_active: true,
          created_at: now,
          updated_at: now,
        });
      } catch (err) {
        const again = await db.getReferralCodeByUserId(userId);
        if (again) return again;
        if (attempt === 7) throw err;
      }
    }
    throw new Error('تعذر توليد رمز إحالة فريد');
  });
}

export async function computeReferrerBalances(
  referrerUserId: string,
  currentUsdLydRate?: number
): Promise<ReferralBalances> {
  const [rewards, ledger, rates] = await Promise.all([
    db.listReferralRewards({ referrerUserId }),
    db.listReferralLedger({ referrerUserId, limit: 2000 }),
    currentUsdLydRate ? Promise.resolve(null) : db.getExchangeRates(),
  ]);

  const activeRate = Number(currentUsdLydRate || rates?.base_usd_lyd || 11.4);

  const pendingCents = rewards
    .filter((r) => r.status === 'pending')
    .reduce((sum, r) => sum + Number(r.reward_cents || 0), 0);

  const approvedRewardIds = new Set(
    ledger
      .filter((l) => l.entry_type === 'approved_reward' && l.reward_id)
      .map((l) => l.reward_id as string)
  );

  let approvedCents = 0;
  let approvedLydFils = 0;
  let paidCents = 0;
  let paidLydFils = 0;
  let reversedCents = 0;

  // Replay chronologically (oldest -> newest)
  const chronological = [...ledger].sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const entry of chronological) {
    const cents = Math.trunc(Number(entry.amount_usd_cents || 0));
    const fils = Math.trunc(Number(entry.amount_lyd_fils || 0));

    if (entry.entry_type === 'approved_reward') {
      approvedCents += cents;
      approvedLydFils += fils;
    } else if (
      entry.entry_type === 'withdrawal_or_wallet_transfer' ||
      entry.entry_type === 'paid_reward'
    ) {
      approvedCents += cents; // negative debit
      approvedLydFils += fils; // negative debit
      paidCents += Math.abs(cents);
      paidLydFils += Math.abs(fils);
    } else if (entry.entry_type === 'admin_adjustment') {
      approvedCents += cents;
      approvedLydFils +=
        fils !== 0 ? fils : usdCentsToLydFils(cents, entry.exchange_rate_applied || activeRate);
    } else if (entry.entry_type === 'reversal') {
      reversedCents += Math.abs(cents);
      if (!entry.reward_id || approvedRewardIds.has(entry.reward_id)) {
        approvedCents += cents; // negative debit
        approvedLydFils +=
          fils !== 0 ? fils : usdCentsToLydFils(cents, entry.exchange_rate_applied || activeRate);
      }
    }
  }

  const pendingLydFils = usdCentsToLydFils(pendingCents, activeRate);
  const totalEarnedCents = Math.max(0, pendingCents + approvedCents + paidCents);

  return {
    pendingCents: Math.max(0, pendingCents),
    approvedCents,
    paidCents,
    reversedCents,
    totalEarnedCents,
    approvedLydFils,
    pendingLydFils,
    paidLydFils,
  };
}

export async function bindReferralAttributionOnSignup(input: {
  referredUser: User;
  rawCode?: string | null;
  signupIp?: string | null;
  signupDeviceHash?: string | null;
}): Promise<{
  bound: boolean;
  attribution?: ReferralAttribution;
  reason?: string;
}> {
  const code = normalizeReferralCode(input.rawCode);
  if (!code) return { bound: false, reason: 'no_code' };

  return db.withReferralLock(async () => {
    const existingAttr = await db.getReferralAttributionByReferredUserId(input.referredUser.id);
    if (existingAttr) {
      return { bound: false, reason: 'already_attributed', attribution: existingAttr };
    }

    const referralCode = await db.getReferralCodeByCode(code);
    if (!referralCode || !referralCode.is_active) {
      return { bound: false, reason: 'invalid_or_inactive_code' };
    }

    if (referralCode.user_id === input.referredUser.id) {
      await db.appendReferralAuditLog({
        actor_id: input.referredUser.id,
        actor_role: 'user',
        action: 'SELF_REFERRAL_BLOCKED',
        target_type: 'user',
        target_id: input.referredUser.id,
        reason: 'Self-referral attempt blocked during signup',
        details_json: { code },
        ip_address: input.signupIp || null,
      });
      return { bound: false, reason: 'self_referral' };
    }

    const referrer = await db.getUserById(referralCode.user_id);
    if (!referrer || referrer.is_banned || referrer.phone === input.referredUser.phone) {
      return { bound: false, reason: 'invalid_referrer' };
    }

    // Suspicious signals detection (NOTE: NEVER reject attribution solely for shared IP!)
    const suspiciousReasons: string[] = [];
    const sharedDevice = await db.hasSharedDeviceBetweenUsers(
      referrer.id,
      input.referredUser.id
    );
    if (sharedDevice) {
      suspiciousReasons.push('shared_trusted_device');
    }

    if (input.signupIp && input.signupIp !== 'unknown') {
      const referrerSessions = await db.listActiveUserSessions(referrer.id);
      if (referrerSessions.some((s) => s.ip_address === input.signupIp)) {
        suspiciousReasons.push('shared_signup_ip');
      }
    }

    const referrerAttributions = await db.listReferralAttributions({
      referrerUserId: referrer.id,
    });
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    const recentHourCount = referrerAttributions.filter(
      (a) => new Date(a.created_at).getTime() >= oneHourAgo
    ).length;
    if (recentHourCount >= 10) {
      suspiciousReasons.push('high_hourly_signup_velocity');
    }

    const isSuspicious = suspiciousReasons.length > 0;
    const now = new Date().toISOString();
    const initialStatus: ReferralAttributionStatus = sharedDevice
      ? 'flagged'
      : input.referredUser.kyc_status === 'verified'
        ? 'qualified'
        : 'pending_kyc';

    const record: ReferralAttribution = {
      id: crypto.randomUUID(),
      referrer_user_id: referrer.id,
      referred_user_id: input.referredUser.id,
      referral_code_id: referralCode.id,
      referral_code: referralCode.code,
      status: initialStatus,
      cumulative_eligible_micro_usdt: 0,
      cumulative_rewarded_cents: 0,
      is_suspicious: isSuspicious,
      suspicious_reasons: suspiciousReasons,
      signup_ip: input.signupIp || null,
      signup_device_hash: input.signupDeviceHash || null,
      qualified_at: initialStatus === 'qualified' ? now : null,
      created_at: now,
      updated_at: now,
    };

    const created = await db.createReferralAttribution(record);

    await db.appendReferralAuditLog({
      actor_id: input.referredUser.id,
      actor_role: 'user',
      action: 'REFERRAL_BOUND',
      target_type: 'referral_attribution',
      target_id: created.id,
      reason: isSuspicious ? `Flagged on signup: ${suspiciousReasons.join(', ')}` : 'Valid new customer attribution',
      details_json: {
        referrer_user_id: referrer.id,
        referred_user_id: input.referredUser.id,
        code: referralCode.code,
        status: initialStatus,
        suspicious_reasons: suspiciousReasons,
      },
      ip_address: input.signupIp || null,
    });

    await dispatchNotification({
      userId: referrer.id,
      type: 'promotions',
      fallbackTitle: 'تسجيل صديق جديد عبر رابط إحالتك',
      fallbackBody: `سجّل عميل جديد باستخدام رمز إحالتك (${referralCode.code}). ستُحتسب أرباحك فور توثيق حسابه وإتمام مشترياته من USDT.`,
      actionUrl: '/referrals',
    }).catch(() => undefined);

    return { bound: true, attribution: created };
  });
}

async function processCompletedBuyOrderInternal(
  order: Order,
  settings: ReferralSettings,
  activeUsdLydRate: number
): Promise<{
  processed: boolean;
  reward?: ReferralReward;
  deltaCents: number;
  reason?: string;
}> {
  if (order.type !== 'buy') {
    return { processed: false, deltaCents: 0, reason: 'not_buy_order' };
  }
  if (order.status !== 'completed') {
    return { processed: false, deltaCents: 0, reason: 'order_not_completed' };
  }
  if (!settings.is_enabled) {
    return { processed: false, deltaCents: 0, reason: 'program_disabled' };
  }

  const existingReward = await db.getReferralRewardByOrderId(order.id);
  if (existingReward) {
    return {
      processed: false,
      reward: existingReward,
      deltaCents: 0,
      reason: 'duplicate_order_reward',
    };
  }

  const attribution = await db.getReferralAttributionByReferredUserId(order.user_id);
  if (!attribution) {
    return { processed: false, deltaCents: 0, reason: 'no_attribution' };
  }
  if (attribution.status === 'rejected') {
    return { processed: false, deltaCents: 0, reason: 'attribution_rejected' };
  }

  const [referredUser, referrerUser] = await Promise.all([
    db.getUserById(order.user_id),
    db.getUserById(attribution.referrer_user_id),
  ]);
  if (!referredUser || !referrerUser || referredUser.is_banned || referrerUser.is_banned) {
    return { processed: false, deltaCents: 0, reason: 'user_inactive_or_banned' };
  }

  // Mandatory KYC Gate: referred user MUST be KYC-verified before profits can be calculated
  if (settings.require_kyc_verified && referredUser.kyc_status !== 'verified') {
    if (attribution.status === 'qualified') {
      await db.updateReferralAttribution(attribution.id, { status: 'pending_kyc' });
    }
    return { processed: false, deltaCents: 0, reason: 'referred_user_kyc_not_verified' };
  }

  const now = new Date().toISOString();
  let currentStatus = attribution.status;
  let isSuspicious = attribution.is_suspicious;
  const suspiciousReasons = [...attribution.suspicious_reasons];

  // Check shared device at purchase/qualification time too
  const sharedDeviceNow = await db.hasSharedDeviceBetweenUsers(referrerUser.id, referredUser.id);
  if (sharedDeviceNow && !suspiciousReasons.includes('shared_trusted_device')) {
    suspiciousReasons.push('shared_trusted_device');
    isSuspicious = true;
    currentStatus = 'flagged';
  }

  // Check identical bank sender name on external payments (soft suspicious flag)
  if (
    order.sender_name &&
    referrerUser.full_name &&
    order.sender_name.trim().length > 3 &&
    order.sender_name.trim().toLowerCase() === referrerUser.full_name.trim().toLowerCase() &&
    !suspiciousReasons.includes('matching_sender_name')
  ) {
    suspiciousReasons.push('matching_sender_name');
    isSuspicious = true;
  }

  if (currentStatus === 'pending_kyc' && referredUser.kyc_status === 'verified') {
    currentStatus = 'qualified';
  }

  const orderMicro = toMicroUsdt(order.usdt_amount);
  if (orderMicro <= 0) {
    return { processed: false, deltaCents: 0, reason: 'invalid_order_amount' };
  }

  const prevMicro = attribution.cumulative_eligible_micro_usdt;
  const newCumulativeMicro = prevMicro + orderMicro;

  const earnedBefore = computeCumulativeRewardCents(
    prevMicro,
    settings.qualifying_usdt,
    settings.reward_cents
  );
  const earnedAfter = computeCumulativeRewardCents(
    newCumulativeMicro,
    settings.qualifying_usdt,
    settings.reward_cents
  );

  // Delta calculation ensuring we NEVER re-award already-awarded thresholds
  const baselineAlreadyEarned = Math.max(earnedBefore, attribution.cumulative_rewarded_cents);
  let deltaCents = Math.max(0, earnedAfter - baselineAlreadyEarned);

  // Enforce max_reward_per_user_cents cap if configured
  if (
    deltaCents > 0 &&
    settings.max_reward_per_user_cents !== null &&
    settings.max_reward_per_user_cents >= 0
  ) {
    const referrerRewards = await db.listReferralRewards({ referrerUserId: referrerUser.id });
    const existingReferrerTotal = referrerRewards
      .filter((r) => r.status !== 'rejected' && r.status !== 'reversed')
      .reduce((sum, r) => sum + Number(r.reward_cents || 0), 0);
    const remainingCap = Math.max(0, settings.max_reward_per_user_cents - existingReferrerTotal);
    deltaCents = Math.min(deltaCents, remainingCap);
  }

  const shouldAutoApprove =
    deltaCents > 0 &&
    settings.auto_approve_rewards &&
    !isSuspicious &&
    currentStatus === 'qualified';

  const rewardId = crypto.randomUUID();
  const lockedRate = shouldAutoApprove ? activeUsdLydRate : null;
  const lockedLydFils = shouldAutoApprove ? usdCentsToLydFils(deltaCents, activeUsdLydRate) : null;

  const rewardRecord: ReferralReward = {
    id: rewardId,
    attribution_id: attribution.id,
    referrer_user_id: referrerUser.id,
    referred_user_id: referredUser.id,
    order_id: order.id,
    order_number: order.order_number,
    order_usdt_micro: orderMicro,
    cumulative_usdt_micro_after: newCumulativeMicro,
    reward_cents: deltaCents,
    status: deltaCents === 0 ? 'approved' : shouldAutoApprove ? 'approved' : 'pending',
    exchange_rate_applied: lockedRate,
    lyd_amount_fils: lockedLydFils,
    approved_by: null,
    approved_at: shouldAutoApprove ? now : null,
    paid_at: null,
    reversed_at: null,
    admin_note:
      deltaCents === 0
        ? 'تراكم حجم شراء أقل من حد الاستحقاق الكامل'
        : shouldAutoApprove
          ? 'اعتماد تلقائي بواسطة النظام'
          : null,
    created_at: now,
    updated_at: now,
  };

  const createdReward = await db.createReferralReward(rewardRecord);

  await db.updateReferralAttribution(attribution.id, {
    status: currentStatus,
    cumulative_eligible_micro_usdt: newCumulativeMicro,
    cumulative_rewarded_cents: attribution.cumulative_rewarded_cents + deltaCents,
    is_suspicious: isSuspicious,
    suspicious_reasons: suspiciousReasons,
    qualified_at: attribution.qualified_at || (currentStatus === 'qualified' ? now : null),
  });

  if (deltaCents > 0) {
    const currentBalances = await computeReferrerBalances(referrerUser.id, activeUsdLydRate);
    await db.appendReferralLedgerEntry({
      idempotency_key: `reward:${createdReward.id}:pending`,
      referrer_user_id: referrerUser.id,
      referred_user_id: referredUser.id,
      attribution_id: attribution.id,
      reward_id: createdReward.id,
      order_id: order.id,
      entry_type: 'pending_reward',
      amount_usd_cents: deltaCents,
      exchange_rate_applied: null,
      amount_lyd_fils: null,
      balance_after_approved_cents: currentBalances.approvedCents,
      description: `مكافأة إحالة معلقة لطلب شراء #${order.order_number} (${formatUsdtFromMicro(orderMicro, 2)} USDT)`,
      created_by: null,
    });

    if (shouldAutoApprove && lockedRate && lockedLydFils !== null) {
      const nextApprovedCents = currentBalances.approvedCents + deltaCents;
      await db.appendReferralLedgerEntry({
        idempotency_key: `reward:${createdReward.id}:approved`,
        referrer_user_id: referrerUser.id,
        referred_user_id: referredUser.id,
        attribution_id: attribution.id,
        reward_id: createdReward.id,
        order_id: order.id,
        entry_type: 'approved_reward',
        amount_usd_cents: deltaCents,
        exchange_rate_applied: lockedRate,
        amount_lyd_fils: lockedLydFils,
        balance_after_approved_cents: nextApprovedCents,
        description: `اعتماد تلقائي لمكافأة إحالة #${order.order_number} (+$${formatUsdFromCents(deltaCents)} / ${formatLydFromFils(lockedLydFils)} د.ل)`,
        created_by: null,
      });
    }

    await dispatchNotification({
      userId: referrerUser.id,
      type: 'promotions',
      fallbackTitle: shouldAutoApprove
        ? 'تم اعتماد مكافأة إحالة جديدة!'
        : 'مكافأة إحالة جديدة بانتظار الاعتماد',
      fallbackBody: `حصلت على $${formatUsdFromCents(deltaCents)} من مشتريات عميلك المحال على طلب #${order.order_number}.`,
      actionUrl: '/referrals',
    }).catch(() => undefined);
  }

  return { processed: true, reward: createdReward, deltaCents };
}

export async function processCompletedBuyOrderForReferral(order: Order): Promise<{
  processed: boolean;
  reward?: ReferralReward;
  deltaCents: number;
  reason?: string;
}> {
  return db.withReferralLock(async () => {
    const [settings, rateRes] = await Promise.all([
      db.getReferralSettings(),
      getOrRefreshRates(false).catch(async () => ({
        rates: await db.getExchangeRates(),
        syncedFromPricesLy: false,
      })),
    ]);
    return processCompletedBuyOrderInternal(
      order,
      settings,
      Number(rateRes.rates.base_usd_lyd || 11.4)
    );
  });
}

/**
 * Triggered when admin verifies a user's KYC (`kyc_status === 'verified'`).
 * Qualifies the attribution and evaluates any previously completed buy orders
 * that were held back pending KYC verification.
 */
export async function onReferredUserKycVerified(userId: string): Promise<{
  qualified: boolean;
  processedOrdersCount: number;
  totalNewRewardCents: number;
}> {
  return db.withReferralLock(async () => {
    const user = await db.getUserById(userId);
    if (!user || user.kyc_status !== 'verified' || user.is_banned) {
      return { qualified: false, processedOrdersCount: 0, totalNewRewardCents: 0 };
    }

    const attribution = await db.getReferralAttributionByReferredUserId(userId);
    if (!attribution || attribution.status === 'rejected') {
      return { qualified: false, processedOrdersCount: 0, totalNewRewardCents: 0 };
    }

    const now = new Date().toISOString();
    if (attribution.status === 'pending_kyc') {
      await db.updateReferralAttribution(attribution.id, {
        status: attribution.is_suspicious ? 'flagged' : 'qualified',
        qualified_at: attribution.qualified_at || now,
      });
    } else if (!attribution.qualified_at) {
      await db.updateReferralAttribution(attribution.id, {
        qualified_at: now,
      });
    }

    await db.appendReferralAuditLog({
      actor_id: userId,
      actor_role: 'system',
      action: 'REFERRED_USER_KYC_VERIFIED',
      target_type: 'referral_attribution',
      target_id: attribution.id,
      reason: 'Referred user KYC verified — attribution qualified',
      details_json: {
        referrer_user_id: attribution.referrer_user_id,
        referred_user_id: userId,
      },
      ip_address: null,
    });

    const [settings, rates, userOrders] = await Promise.all([
      db.getReferralSettings(),
      db.getExchangeRates(),
      db.listOrders({ userId, status: 'completed', type: 'buy', limit: 500 }),
    ]);

    const orderedAsc = [...userOrders].sort((a, b) => a.created_at.localeCompare(b.created_at));
    let processedOrdersCount = 0;
    let totalNewRewardCents = 0;

    for (const ord of orderedAsc) {
      const res = await processCompletedBuyOrderInternal(
        ord,
        settings,
        Number(rates.base_usd_lyd || 11.4)
      );
      if (res.processed) {
        processedOrdersCount += 1;
        totalNewRewardCents += res.deltaCents;
      }
    }

    if (totalNewRewardCents === 0) {
      await dispatchNotification({
        userId: attribution.referrer_user_id,
        type: 'promotions',
        fallbackTitle: 'تم توثيق حساب عميلك المحال!',
        fallbackBody: `أتمّ العميل الذي دعوته توثيق هويته بنجاح. ستُحتسب أرباحك تلقائياً مع كل عملية شراء USDT مكتملة يقوم بها.`,
        actionUrl: '/referrals',
      }).catch(() => undefined);
    }

    return {
      qualified: true,
      processedOrdersCount,
      totalNewRewardCents,
    };
  });
}

export async function approvePendingReferralReward(input: {
  rewardId: string;
  actorId: string;
  actorRole: string;
  adminNote?: string;
  ipAddress?: string | null;
}): Promise<{ reward: ReferralReward; entry: ReferralLedgerEntry }> {
  return db.withReferralLock(async () => {
    const reward = await db.getReferralRewardById(input.rewardId);
    if (!reward) throw new Error('سجل المكافأة غير موجود');
    if (reward.status !== 'pending') {
      throw new Error('يمكن اعتماد المكافآت المعلقة فقط');
    }

    const attribution = await db.getReferralAttributionById(reward.attribution_id);
    const referredUser = await db.getUserById(reward.referred_user_id);
    const settings = await db.getReferralSettings();

    if (settings.require_kyc_verified && referredUser?.kyc_status !== 'verified') {
      throw new Error('لا يمكن اعتماد المكافأة قبل إتمام توثيق هوية العميل المحال (KYC)');
    }

    const rateRes = await getOrRefreshRates(false).catch(async () => ({
      rates: await db.getExchangeRates(),
      syncedFromPricesLy: false,
    }));
    const lockedRate = Number(rateRes.rates.base_usd_lyd || 11.4);
    const lockedLydFils = usdCentsToLydFils(reward.reward_cents, lockedRate);
    const now = new Date().toISOString();

    const currentBalances = await computeReferrerBalances(reward.referrer_user_id, lockedRate);
    const nextApprovedCents = currentBalances.approvedCents + reward.reward_cents;

    const updatedReward = await db.updateReferralReward(reward.id, {
      status: 'approved',
      exchange_rate_applied: lockedRate,
      lyd_amount_fils: lockedLydFils,
      approved_by: input.actorId,
      approved_at: now,
      admin_note: input.adminNote?.trim() || reward.admin_note,
    });
    if (!updatedReward) throw new Error('تعذر تحديث المكافأة');

    if (attribution && attribution.status === 'flagged') {
      await db.updateReferralAttribution(attribution.id, {
        status: 'qualified',
        is_suspicious: false,
      });
    }

    const { entry } = await db.appendReferralLedgerEntry({
      idempotency_key: `reward:${reward.id}:approved`,
      referrer_user_id: reward.referrer_user_id,
      referred_user_id: reward.referred_user_id,
      attribution_id: reward.attribution_id,
      reward_id: reward.id,
      order_id: reward.order_id,
      entry_type: 'approved_reward',
      amount_usd_cents: reward.reward_cents,
      exchange_rate_applied: lockedRate,
      amount_lyd_fils: lockedLydFils,
      balance_after_approved_cents: nextApprovedCents,
      description: `اعتماد مكافأة طلب #${reward.order_number} (+$${formatUsdFromCents(reward.reward_cents)} = ${formatLydFromFils(lockedLydFils)} د.ل بسعر ${lockedRate.toFixed(3)})`,
      created_by: input.actorId,
    });

    await db.appendReferralAuditLog({
      actor_id: input.actorId,
      actor_role: input.actorRole,
      action: 'REFERRAL_REWARD_APPROVED',
      target_type: 'referral_reward',
      target_id: reward.id,
      reason: input.adminNote?.trim() || 'Admin approval',
      details_json: {
        reward_cents: reward.reward_cents,
        exchange_rate_applied: lockedRate,
        lyd_amount_fils: lockedLydFils,
      },
      ip_address: input.ipAddress || null,
    });

    await dispatchNotification({
      userId: reward.referrer_user_id,
      type: 'promotions',
      fallbackTitle: 'تمت الموافقة على مكافأة إحالة!',
      fallbackBody: `تم اعتماد مبلغ $${formatUsdFromCents(reward.reward_cents)} (${formatLydFromFils(lockedLydFils)} د.ل) وإضافته لرصيد أرباحك القابل للتحويل.`,
      actionUrl: '/referrals',
    }).catch(() => undefined);

    return { reward: updatedReward, entry };
  });
}

export async function rejectPendingReferralReward(input: {
  rewardId: string;
  actorId: string;
  actorRole: string;
  reason: string;
  ipAddress?: string | null;
}): Promise<ReferralReward> {
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Error('سبب الرفض إلزامي (3 أحرف على الأقل)');

  return db.withReferralLock(async () => {
    const reward = await db.getReferralRewardById(input.rewardId);
    if (!reward) throw new Error('سجل المكافأة غير موجود');
    if (reward.status !== 'pending') {
      throw new Error('يمكن رفض المكافآت المعلقة فقط؛ استخدم العكس (Reverse) للمكافآت المعتمدة');
    }

    const attribution = await db.getReferralAttributionById(reward.attribution_id);
    const settings = await db.getReferralSettings();
    const now = new Date().toISOString();

    const updated = await db.updateReferralReward(reward.id, {
      status: 'rejected',
      reversed_at: now,
      admin_note: reason,
    });
    if (!updated) throw new Error('تعذر رفض المكافأة');

    if (attribution) {
      const nextMicro = Math.max(0, attribution.cumulative_eligible_micro_usdt - reward.order_usdt_micro);
      const nextDeserved = computeCumulativeRewardCents(
        nextMicro,
        settings.qualifying_usdt,
        settings.reward_cents
      );
      await db.updateReferralAttribution(attribution.id, {
        cumulative_eligible_micro_usdt: nextMicro,
        cumulative_rewarded_cents: Math.min(attribution.cumulative_rewarded_cents, nextDeserved),
      });
    }

    const balances = await computeReferrerBalances(reward.referrer_user_id);
    if (reward.reward_cents > 0) {
      await db.appendReferralLedgerEntry({
        idempotency_key: `reward:${reward.id}:rejected`,
        referrer_user_id: reward.referrer_user_id,
        referred_user_id: reward.referred_user_id,
        attribution_id: reward.attribution_id,
        reward_id: reward.id,
        order_id: reward.order_id,
        entry_type: 'reversal',
        amount_usd_cents: -reward.reward_cents,
        exchange_rate_applied: null,
        amount_lyd_fils: null,
        balance_after_approved_cents: balances.approvedCents,
        description: `رفض مكافأة طلب #${reward.order_number} — السبب: ${reason}`,
        created_by: input.actorId,
      });
    }

    await db.appendReferralAuditLog({
      actor_id: input.actorId,
      actor_role: input.actorRole,
      action: 'REFERRAL_REWARD_REJECTED',
      target_type: 'referral_reward',
      target_id: reward.id,
      reason,
      details_json: { reward_cents: reward.reward_cents, order_id: reward.order_id },
      ip_address: input.ipAddress || null,
    });

    return updated;
  });
}

export async function reverseReferralRewardForOrder(input: {
  orderId: string;
  actorId: string;
  actorRole: string;
  reason: string;
  ipAddress?: string | null;
}): Promise<{ reversed: boolean; reversedCents: number; reward?: ReferralReward; reason?: string }> {
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Error('سبب عكس المكافأة إلزامي');

  return db.withReferralLock(async () => {
    const reward = await db.getReferralRewardByOrderId(input.orderId);
    if (!reward) {
      return { reversed: false, reversedCents: 0, reason: 'no_reward_for_order' };
    }
    if (reward.status === 'reversed' || reward.status === 'rejected') {
      return { reversed: false, reversedCents: 0, reward, reason: 'already_reversed' };
    }

    const attribution = await db.getReferralAttributionById(reward.attribution_id);
    const settings = await db.getReferralSettings();
    const rates = await db.getExchangeRates();
    const now = new Date().toISOString();

    const prevAttributionMicro = attribution?.cumulative_eligible_micro_usdt ?? reward.order_usdt_micro;
    const prevAttributionRewarded = attribution?.cumulative_rewarded_cents ?? reward.reward_cents;

    const nextMicro = Math.max(0, prevAttributionMicro - reward.order_usdt_micro);
    const nextDeserved = computeCumulativeRewardCents(
      nextMicro,
      settings.qualifying_usdt,
      settings.reward_cents
    );

    const cumulativeDrop = Math.max(0, prevAttributionRewarded - nextDeserved);
    const reversalCents = Math.max(reward.reward_cents, cumulativeDrop);

    const updatedReward = await db.updateReferralReward(reward.id, {
      status: 'reversed',
      reversed_at: now,
      admin_note: reason,
    });

    if (attribution) {
      await db.updateReferralAttribution(attribution.id, {
        cumulative_eligible_micro_usdt: nextMicro,
        cumulative_rewarded_cents: Math.max(0, prevAttributionRewarded - reversalCents),
      });
    }

    if (reversalCents > 0) {
      // Determine whether this reversal affects approved balance
      const ledgerForUser = await db.listReferralLedger({
        referrerUserId: reward.referrer_user_id,
        limit: 2000,
      });
      const wasThisRewardApproved =
        reward.approved_at !== null ||
        ledgerForUser.some(
          (l) => l.entry_type === 'approved_reward' && l.reward_id === reward.id
        );

      // Find an approved reward to tie excess cumulative drop to if `reward` itself had 0c (e.g. 20+10 scenario)
      let ledgerRewardIdForReversal: string | null = reward.id;
      let lockedReversalRate = reward.exchange_rate_applied || Number(rates.base_usd_lyd || 11.4);
      let lockedReversalFils = reward.lyd_amount_fils
        ? -Math.abs(reward.lyd_amount_fils)
        : -usdCentsToLydFils(reversalCents, lockedReversalRate);

      if (!wasThisRewardApproved && reversalCents > reward.reward_cents) {
        const otherRewards = await db.listReferralRewards({
          referredUserId: reward.referred_user_id,
        });
        const approvedSibling = otherRewards.find(
          (r) => r.id !== reward.id && (r.status === 'approved' || r.status === 'paid') && r.reward_cents > 0
        );
        if (approvedSibling) {
          await db.updateReferralReward(approvedSibling.id, {
            status: 'reversed',
            reversed_at: now,
            admin_note: `عكس بسبب إلغاء الطلب التراكمي #${reward.order_number}: ${reason}`,
          });
          ledgerRewardIdForReversal = approvedSibling.id;
          lockedReversalRate =
            approvedSibling.exchange_rate_applied || Number(rates.base_usd_lyd || 11.4);
          lockedReversalFils = approvedSibling.lyd_amount_fils
            ? -Math.abs(approvedSibling.lyd_amount_fils)
            : -usdCentsToLydFils(reversalCents, lockedReversalRate);
        }
      }

      const balancesBefore = await computeReferrerBalances(reward.referrer_user_id, lockedReversalRate);
      const affectsApproved =
        wasThisRewardApproved || ledgerRewardIdForReversal !== reward.id;
      const nextApprovedBalance = affectsApproved
        ? balancesBefore.approvedCents - reversalCents
        : balancesBefore.approvedCents;

      await db.appendReferralLedgerEntry({
        idempotency_key: `reversal:order:${reward.order_id}`,
        referrer_user_id: reward.referrer_user_id,
        referred_user_id: reward.referred_user_id,
        attribution_id: reward.attribution_id,
        reward_id: ledgerRewardIdForReversal,
        order_id: reward.order_id,
        entry_type: 'reversal',
        amount_usd_cents: -reversalCents,
        exchange_rate_applied: affectsApproved ? lockedReversalRate : null,
        amount_lyd_fils: affectsApproved ? lockedReversalFils : null,
        balance_after_approved_cents: nextApprovedBalance,
        description: `عكس مكافأة طلب #${reward.order_number} — السبب: ${reason}`,
        created_by: input.actorId,
      });
    }

    await db.appendReferralAuditLog({
      actor_id: input.actorId,
      actor_role: input.actorRole,
      action: 'REFERRAL_REWARD_REVERSED',
      target_type: 'referral_reward',
      target_id: reward.id,
      reason,
      details_json: {
        order_id: reward.order_id,
        order_number: reward.order_number,
        reversed_cents: reversalCents,
      },
      ip_address: input.ipAddress || null,
    });

    return {
      reversed: true,
      reversedCents: reversalCents,
      reward: updatedReward || reward,
    };
  });
}

export async function adminAdjustReferrerBalance(input: {
  referrerUserId: string;
  amountUsdCents: number; // positive credit or negative debit
  reason: string;
  actorId: string;
  actorRole: string;
  ipAddress?: string | null;
}): Promise<ReferralLedgerEntry> {
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Error('سبب التعديل الإداري إلزامي');
  const deltaCents = Math.trunc(input.amountUsdCents);
  if (!Number.isFinite(deltaCents) || deltaCents === 0) {
    throw new Error('قيمة التعديل يجب أن تكون غير صفرية');
  }

  return db.withReferralLock(async () => {
    const user = await db.getUserById(input.referrerUserId);
    if (!user) throw new Error('المستخدم غير موجود');

    const rates = await db.getExchangeRates();
    const rate = Number(rates.base_usd_lyd || 11.4);
    const balances = await computeReferrerBalances(user.id, rate);
    const nextApproved = balances.approvedCents + deltaCents;
    if (nextApproved < 0) {
      throw new Error('رصيد المكافآت المعتمد الحالي أقل من مبلغ الخصم المطلوب');
    }

    const lydFils = usdCentsToLydFils(deltaCents, rate);
    const adjustmentId = crypto.randomUUID();
    const { entry } = await db.appendReferralLedgerEntry({
      idempotency_key: `admin_adj:${adjustmentId}`,
      referrer_user_id: user.id,
      referred_user_id: null,
      attribution_id: null,
      reward_id: null,
      order_id: null,
      entry_type: 'admin_adjustment',
      amount_usd_cents: deltaCents,
      exchange_rate_applied: rate,
      amount_lyd_fils: lydFils,
      balance_after_approved_cents: nextApproved,
      description: `تعديل إداري (${deltaCents > 0 ? '+' : ''}$${formatUsdFromCents(deltaCents)}): ${reason}`,
      created_by: input.actorId,
    });

    await db.appendReferralAuditLog({
      actor_id: input.actorId,
      actor_role: input.actorRole,
      action: 'REFERRAL_ADMIN_ADJUSTMENT',
      target_type: 'user',
      target_id: user.id,
      reason,
      details_json: {
        amount_usd_cents: deltaCents,
        amount_lyd_fils: lydFils,
        balance_after_approved_cents: nextApproved,
      },
      ip_address: input.ipAddress || null,
    });

    return entry;
  });
}

export async function transferApprovedReferralBalanceToWallet(input: {
  userId: string;
  amountCents?: number;
  ipAddress?: string | null;
}): Promise<{
  payoutId: string;
  transferredUsdCents: number;
  transferredLydFils: number;
  transferredLyd: number;
  walletBalanceAfterLyd: number;
  approvedCentsRemaining: number;
}> {
  return db.withReferralLock(async () => {
    const user = await db.getUserById(input.userId);
    if (!user || user.is_banned) throw new Error('الحساب غير مؤهل حالياً');

    const [settings, rates] = await Promise.all([
      db.getReferralSettings(),
      db.getExchangeRates(),
    ]);
    const currentRate = Number(rates.base_usd_lyd || 11.4);
    const balances = await computeReferrerBalances(user.id, currentRate);

    if (balances.approvedCents <= 0) {
      throw new Error('لا يوجد رصيد أرباح معتمد متاح للتحويل حالياً');
    }

    const requestedCents =
      input.amountCents !== undefined ? Math.trunc(input.amountCents) : balances.approvedCents;

    if (!Number.isFinite(requestedCents) || requestedCents <= 0) {
      throw new Error('مبلغ السحب غير صالح');
    }
    if (requestedCents > balances.approvedCents) {
      throw new Error('المبلغ المطلوب يتجاوز رصيد الأرباح المعتمد المتاح');
    }
    if (requestedCents < settings.min_withdrawal_cents) {
      throw new Error(
        `الحد الأدنى للتحويل هو $${formatUsdFromCents(settings.min_withdrawal_cents)}`
      );
    }

    // Honor exact locked LYD balance from approved rewards (no rate drift on already-approved rewards)
    let payoutLydFils: number;
    if (balances.approvedLydFils > 0) {
      if (requestedCents === balances.approvedCents) {
        payoutLydFils = balances.approvedLydFils;
      } else {
        payoutLydFils = Number(
          (BigInt(balances.approvedLydFils) * BigInt(requestedCents)) /
            BigInt(balances.approvedCents)
        );
      }
    } else {
      payoutLydFils = usdCentsToLydFils(requestedCents, currentRate);
    }

    if (payoutLydFils <= 0) {
      payoutLydFils = usdCentsToLydFils(requestedCents, currentRate);
    }

    const payoutLyd = lydFilsToNumber(payoutLydFils);
    const payoutId = crypto.randomUUID();
    const effectiveRate =
      requestedCents > 0 ? Number(((payoutLydFils / 1000) / (requestedCents / 100)).toFixed(4)) : currentRate;
    const nextApprovedCents = balances.approvedCents - requestedCents;
    const now = new Date().toISOString();

    await db.appendReferralLedgerEntry({
      idempotency_key: `payout:${payoutId}`,
      referrer_user_id: user.id,
      referred_user_id: null,
      attribution_id: null,
      reward_id: null,
      order_id: null,
      entry_type: 'withdrawal_or_wallet_transfer',
      amount_usd_cents: -requestedCents,
      exchange_rate_applied: effectiveRate,
      amount_lyd_fils: -payoutLydFils,
      balance_after_approved_cents: nextApprovedCents,
      description: `تحويل رصيد الأرباح إلى محفظة الدينار ($${formatUsdFromCents(requestedCents)} = ${formatLydFromFils(payoutLydFils)} د.ل)`,
      created_by: user.id,
    });

    // Mark covered approved rewards as paid (oldest first)
    const approvedRewards = (
      await db.listReferralRewards({ referrerUserId: user.id, status: 'approved' })
    ).sort((a, b) => a.created_at.localeCompare(b.created_at));

    let remainingToCover = requestedCents;
    for (const rw of approvedRewards) {
      if (remainingToCover <= 0) break;
      if (rw.reward_cents === 0 || rw.reward_cents <= remainingToCover) {
        await db.updateReferralReward(rw.id, { status: 'paid', paid_at: now });
        remainingToCover -= rw.reward_cents;
      }
    }

    const walletRes = await db.creditUserWalletFromReferral({
      userId: user.id,
      amountLyd: payoutLyd,
      payoutId,
      usdCents: requestedCents,
      exchangeRate: effectiveRate,
      actorId: user.id,
    });

    await db.appendReferralAuditLog({
      actor_id: user.id,
      actor_role: 'user',
      action: 'REFERRAL_TRANSFERRED_TO_WALLET',
      target_type: 'user',
      target_id: user.id,
      reason: 'User transferred approved referral balance to LYD wallet',
      details_json: {
        payout_id: payoutId,
        transferred_usd_cents: requestedCents,
        transferred_lyd_fils: payoutLydFils,
        wallet_transaction_id: walletRes.transactionId,
        wallet_balance_after_lyd: walletRes.balanceAfterLyd,
      },
      ip_address: input.ipAddress || null,
    });

    await dispatchNotification({
      userId: user.id,
      type: 'promotions',
      fallbackTitle: 'تم تحويل أرباح الإحالات إلى محفظتك',
      fallbackBody: `تم إضافة ${payoutLyd.toFixed(3)} د.ل (ما يعادل $${formatUsdFromCents(requestedCents)}) إلى محفظتك في ZarnixPay.`,
      actionUrl: '/wallet',
    }).catch(() => undefined);

    return {
      payoutId,
      transferredUsdCents: requestedCents,
      transferredLydFils: payoutLydFils,
      transferredLyd: payoutLyd,
      walletBalanceAfterLyd: walletRes.balanceAfterLyd,
      approvedCentsRemaining: nextApprovedCents,
    };
  });
}
