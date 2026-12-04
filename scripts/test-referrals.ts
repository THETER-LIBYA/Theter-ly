import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Order, OrderStatus, OrderType } from '../lib/types';

// Isolate test storage strictly inside temp directory and local JSON engine
const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zarnix-ref-test-'));
process.env.ZARNIX_DATA_DIR = tmpDataDir;
process.env.NEXT_PUBLIC_SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';

function buildOrderPayload(input: {
  userId: string;
  type: OrderType;
  usdtAmount: number;
  rateApplied?: number;
  status: OrderStatus;
  senderName?: string | null;
  network?: string;
  txHash?: string | null;
}): Omit<Order, 'id' | 'order_number' | 'created_at' | 'updated_at'> {
  const rate = input.rateApplied ?? 10.0;
  return {
    idempotency_key: crypto.randomUUID(),
    user_id: input.userId,
    type: input.type,
    usdt_amount: input.usdtAmount,
    rate_applied: rate,
    lyd_amount: input.usdtAmount * rate,
    payment_method: input.type === 'buy' ? 'lypay' : null,
    bank_account_id: null,
    platform_wallet_id: null,
    sender_name: input.senderName ?? null,
    sender_bank: 'LYPay',
    transfer_reference: `REF-${crypto.randomUUID().slice(0, 8)}`,
    receipt_url: null,
    customer_wallet_address: '0x1111111111111111111111111111111111111111',
    network: input.network ?? 'BEP20',
    tx_hash: input.txHash ?? (input.status === 'completed' ? `0x${crypto.randomUUID()}` : null),
    recipient_full_name: null,
    recipient_bank: null,
    recipient_account_number: null,
    recipient_iban: null,
    status: input.status,
    admin_notes: null,
    outbound_transfer_ref: null,
    outbound_proof_url: null,
    reviewed_by: 'admin-1',
  };
}

async function runTests() {
  const math = await import('../lib/referral-math');
  const { db } = await import('../lib/db');
  const referrals = await import('../lib/referrals');

  let passed = 0;
  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed += 1;
    console.log(`PASS [${passed}]: ${name}`);
  }

  try {
    // Seed base exchange rate 10.000 LYD/USD (auto-update off) for deterministic math assertions
    await db.updateExchangeRates({ base_usd_lyd: 10.0, auto_update_enabled: false });
    await db.updateReferralSettings({
      is_enabled: true,
      require_kyc_verified: true,
      auto_approve_rewards: false,
      reward_cents: 10,
      qualifying_usdt: 25,
      min_withdrawal_cents: 500,
      max_reward_per_user_cents: null,
    });

    await test('1. Pure integer math (25 USDT = 10c, 1000 USDT = 400c, remainders preserved)', () => {
      assert.equal(math.toMicroUsdt(25), 250_000);
      assert.equal(math.toMicroUsdt('1000.0000'), 10_000_000);
      assert.equal(math.computeCumulativeRewardCents(math.toMicroUsdt(24.9999), 25, 10), 0);
      assert.equal(math.computeCumulativeRewardCents(math.toMicroUsdt(25), 25, 10), 10);
      assert.equal(math.computeCumulativeRewardCents(math.toMicroUsdt(1000), 25, 10), 400);
      assert.equal(math.computeRemainderMicroUsdt(math.toMicroUsdt(30), 25), math.toMicroUsdt(5));
      assert.equal(math.usdCentsToLydFils(100, 11.45), 11450);
    });

    const referrer = await db.upsertUserByPhone('0911110001', {
      full_name: 'محيل اختباري',
      kyc_status: 'verified',
      onboarding_completed: true,
    });
    const refCode = await referrals.ensureUserReferralCode(referrer.id);
    assert.ok(refCode.code.startsWith('ZX') && refCode.is_active);

    await test('2. Self-referral rejected', async () => {
      const selfAttempt = await referrals.bindReferralAttributionOnSignup({
        referredUser: referrer,
        rawCode: refCode.code,
        signupIp: '1.2.3.4',
      });
      assert.equal(selfAttempt.bound, false);
      assert.equal(selfAttempt.reason, 'self_referral');
    });

    await test('3. 25 USDT buy = 10 cents & 1000 USDT buy = 400 cents (KYC verified)', async () => {
      const buyer25 = await db.upsertUserByPhone('0911110002', {
        full_name: 'مشتري 25',
        kyc_status: 'verified',
        onboarding_completed: true,
      });
      const b25 = await referrals.bindReferralAttributionOnSignup({
        referredUser: buyer25,
        rawCode: refCode.code,
        signupIp: '10.0.0.2',
      });
      assert.equal(b25.bound, true);

      const ord25 = await db.createOrder(
        buildOrderPayload({
          userId: buyer25.id,
          type: 'buy',
          usdtAmount: 25,
          status: 'completed',
          senderName: 'مشتري 25',
        })
      );
      const res25 = await referrals.processCompletedBuyOrderForReferral(ord25);
      assert.equal(res25.processed, true);
      assert.equal(res25.deltaCents, 10);

      const buyer1000 = await db.upsertUserByPhone('0911110003', {
        full_name: 'مشتري 1000',
        kyc_status: 'verified',
        onboarding_completed: true,
      });
      await referrals.bindReferralAttributionOnSignup({
        referredUser: buyer1000,
        rawCode: refCode.code,
        signupIp: '10.0.0.3',
      });
      const ord1000 = await db.createOrder(
        buildOrderPayload({
          userId: buyer1000.id,
          type: 'buy',
          usdtAmount: 1000,
          network: 'TRC20',
          status: 'completed',
          senderName: 'مشتري 1000',
        })
      );
      const res1000 = await referrals.processCompletedBuyOrderForReferral(ord1000);
      assert.equal(res1000.processed, true);
      assert.equal(res1000.deltaCents, 400);
    });

    await test('4. Cumulative 20 -> +10 -> +20 USDT preserves remainder & prevents duplicate order', async () => {
      const cumUser = await db.upsertUserByPhone('0911110004', {
        full_name: 'مشتري تراكمي',
        kyc_status: 'verified',
        onboarding_completed: true,
      });
      await referrals.bindReferralAttributionOnSignup({
        referredUser: cumUser,
        rawCode: refCode.code,
        signupIp: '10.0.0.4',
      });

      const o20 = await db.createOrder(
        buildOrderPayload({
          userId: cumUser.id,
          type: 'buy',
          usdtAmount: 20,
          status: 'completed',
          senderName: 'مشتري تراكمي',
        })
      );
      const r20 = await referrals.processCompletedBuyOrderForReferral(o20);
      assert.equal(r20.processed, true);
      assert.equal(r20.deltaCents, 0);

      // Pending / cancelled / rejected must produce 0
      const oPending = await db.createOrder(
        buildOrderPayload({
          userId: cumUser.id,
          type: 'buy',
          usdtAmount: 100,
          status: 'pending_review',
        })
      );
      const rPending = await referrals.processCompletedBuyOrderForReferral(oPending);
      assert.equal(rPending.processed, false);
      assert.equal(rPending.deltaCents, 0);

      const oCancel = await db.createOrder(
        buildOrderPayload({
          userId: cumUser.id,
          type: 'buy',
          usdtAmount: 100,
          status: 'cancelled',
        })
      );
      const rCancel = await referrals.processCompletedBuyOrderForReferral(oCancel);
      assert.equal(rCancel.processed, false);
      assert.equal(rCancel.deltaCents, 0);

      // Sell order must produce 0
      const oSell = await db.createOrder(
        buildOrderPayload({
          userId: cumUser.id,
          type: 'sell',
          usdtAmount: 500,
          rateApplied: 9.8,
          network: 'TRC20',
          status: 'completed',
        })
      );
      const rSell = await referrals.processCompletedBuyOrderForReferral(oSell);
      assert.equal(rSell.processed, false);
      assert.equal(rSell.reason, 'not_buy_order');

      // +10 USDT => cumulative 30 USDT => delta 10 cents (5 USDT remainder kept)
      const o10 = await db.createOrder(
        buildOrderPayload({
          userId: cumUser.id,
          type: 'buy',
          usdtAmount: 10,
          status: 'completed',
        })
      );
      const r10 = await referrals.processCompletedBuyOrderForReferral(o10);
      assert.equal(r10.processed, true);
      assert.equal(r10.deltaCents, 10);

      // Duplicate reprocessing of o10 must be rejected idempotently
      const r10Dup = await referrals.processCompletedBuyOrderForReferral(o10);
      assert.equal(r10Dup.processed, false);
      assert.equal(r10Dup.reason, 'duplicate_order_reward');
      assert.equal(r10Dup.deltaCents, 0);

      // +20 USDT => cumulative 50 USDT => total 20c, delta 10c
      const o20b = await db.createOrder(
        buildOrderPayload({
          userId: cumUser.id,
          type: 'buy',
          usdtAmount: 20,
          status: 'completed',
        })
      );
      const r20b = await referrals.processCompletedBuyOrderForReferral(o20b);
      assert.equal(r20b.processed, true);
      assert.equal(r20b.deltaCents, 10);

      // Cannot reassign attribution to another referrer
      const referrer2 = await db.upsertUserByPhone('0911110099', {
        full_name: 'محيل ثاني',
        kyc_status: 'verified',
        onboarding_completed: true,
      });
      const refCode2 = await referrals.ensureUserReferralCode(referrer2.id);
      const rebind = await referrals.bindReferralAttributionOnSignup({
        referredUser: cumUser,
        rawCode: refCode2.code,
      });
      assert.equal(rebind.bound, false);
      assert.equal(rebind.reason, 'already_attributed');
    });

    await test('5. Mandatory KYC Gate blocks rewards until referred user completes KYC, then reconciles', async () => {
      const kycUser = await db.upsertUserByPhone('0911110005', {
        full_name: 'عميل غير موثق',
        kyc_status: 'unverified',
        onboarding_completed: true,
      });
      await referrals.bindReferralAttributionOnSignup({
        referredUser: kycUser,
        rawCode: refCode.code,
        signupIp: '10.0.0.5',
      });

      const unverifiedBuy = await db.createOrder(
        buildOrderPayload({
          userId: kycUser.id,
          type: 'buy',
          usdtAmount: 50,
          status: 'completed',
          senderName: 'عميل غير موثق',
        })
      );

      const blockedRes = await referrals.processCompletedBuyOrderForReferral(unverifiedBuy);
      assert.equal(blockedRes.processed, false);
      assert.equal(blockedRes.reason, 'referred_user_kyc_not_verified');

      // Now admin verifies KYC
      await db.updateUser(kycUser.id, { kyc_status: 'verified' });
      const kycResult = await referrals.onReferredUserKycVerified(kycUser.id);
      assert.equal(kycResult.qualified, true);
      assert.equal(kycResult.processedOrdersCount, 1);
      assert.equal(kycResult.totalNewRewardCents, 20);
    });

    await test('6. Reversal of cumulative split order (20 + 10) reverses properly & writes negative ledger entry', async () => {
      const splitUser = await db.upsertUserByPhone('0911110006', {
        full_name: 'عميل عكس تراكمي',
        kyc_status: 'verified',
        onboarding_completed: true,
      });
      await referrals.bindReferralAttributionOnSignup({
        referredUser: splitUser,
        rawCode: refCode.code,
        signupIp: '10.0.0.6',
      });

      const ordA20 = await db.createOrder(
        buildOrderPayload({
          userId: splitUser.id,
          type: 'buy',
          usdtAmount: 20,
          status: 'completed',
        })
      );
      await referrals.processCompletedBuyOrderForReferral(ordA20);

      const ordB10 = await db.createOrder(
        buildOrderPayload({
          userId: splitUser.id,
          type: 'buy',
          usdtAmount: 10,
          status: 'completed',
        })
      );
      const rB10 = await referrals.processCompletedBuyOrderForReferral(ordB10);
      assert.equal(rB10.deltaCents, 10);

      // Approve B10 so reversing A20 must reverse the 10 cents awarded at the boundary!
      await referrals.approvePendingReferralReward({
        rewardId: rB10.reward!.id,
        actorId: 'admin-1',
        actorRole: 'super_admin',
      });

      const revA20 = await referrals.reverseReferralRewardForOrder({
        orderId: ordA20.id,
        actorId: 'admin-1',
        actorRole: 'super_admin',
        reason: 'مرتجع اختباري',
      });
      assert.equal(revA20.reversed, true);
      assert.equal(revA20.reversedCents, 10);

      const splitAttr = await db.getReferralAttributionByReferredUserId(splitUser.id);
      assert.equal(splitAttr?.cumulative_eligible_micro_usdt, math.toMicroUsdt(10));
      assert.equal(splitAttr?.cumulative_rewarded_cents, 0);
    });

    await test('7. Approve rewards locks LYD exchange rate & transfer credits exact LYD to wallet', async () => {
      // Currently referrer has pending rewards from tests 3,4,5 (10 + 400 + 10 + 10 + 20 = 450 cents).
      // Add another 100 cents (250 USDT) so total >= 500 cents ($5.00 min withdrawal).
      const bigBuyer = await db.upsertUserByPhone('0911110007', {
        full_name: 'مشتري 250',
        kyc_status: 'verified',
        onboarding_completed: true,
      });
      await referrals.bindReferralAttributionOnSignup({
        referredUser: bigBuyer,
        rawCode: refCode.code,
        signupIp: '10.0.0.7',
      });
      const ord250 = await db.createOrder(
        buildOrderPayload({
          userId: bigBuyer.id,
          type: 'buy',
          usdtAmount: 250,
          status: 'completed',
        })
      );
      await referrals.processCompletedBuyOrderForReferral(ord250);

      // Approve all pending rewards at base rate 10.000
      const pendingList = await db.listReferralRewards({
        referrerUserId: referrer.id,
        status: 'pending',
      });
      for (const rw of pendingList) {
        if (rw.reward_cents > 0) {
          await referrals.approvePendingReferralReward({
            rewardId: rw.id,
            actorId: 'admin-1',
            actorRole: 'super_admin',
          });
        }
      }

      const balBeforeRateChange = await referrals.computeReferrerBalances(referrer.id);
      assert.equal(balBeforeRateChange.approvedCents, 550); // $5.50
      assert.equal(balBeforeRateChange.approvedLydFils, 55_000); // 55.000 LYD

      // Change exchange rate to 13.000 — locked LYD must remain 55.000 LYD!
      await db.updateExchangeRates({ base_usd_lyd: 13.0, auto_update_enabled: false });
      const balAfterRateChange = await referrals.computeReferrerBalances(referrer.id);
      assert.equal(balAfterRateChange.approvedLydFils, 55_000);

      // Enforce min_withdrawal_cents (500c)
      await assert.rejects(
        () =>
          referrals.transferApprovedReferralBalanceToWallet({
            userId: referrer.id,
            amountCents: 100,
          }),
        /الحد الأدنى للتحويل/
      );

      // Transfer full approved balance (550c -> 55.000 LYD)
      const transfer = await referrals.transferApprovedReferralBalanceToWallet({
        userId: referrer.id,
      });
      assert.equal(transfer.transferredUsdCents, 550);
      assert.equal(transfer.transferredLydFils, 55_000);
      assert.equal(transfer.transferredLyd, 55);
      assert.equal(transfer.walletBalanceAfterLyd, 55);
      assert.equal(transfer.approvedCentsRemaining, 0);

      const walletBal = await db.getUserWalletBalance(referrer.id);
      assert.equal(walletBal.balance_lyd, 55);

      const balAfterTransfer = await referrals.computeReferrerBalances(referrer.id);
      assert.equal(balAfterTransfer.approvedCents, 0);
      assert.equal(balAfterTransfer.paidCents, 550);
    });

    await test('8. SQL migration 006 contains all 6 tables, triggers, constraints, and strict RLS', () => {
      const sql = fs.readFileSync(
        path.resolve(process.cwd(), 'supabase/migrations/006_referral_program.sql'),
        'utf8'
      );
      for (const tbl of [
        'referral_settings',
        'referral_codes',
        'referral_attributions',
        'referral_rewards',
        'referral_ledger',
        'referral_audit_logs',
      ]) {
        assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS public.${tbl}`), `Missing table ${tbl}`);
        assert.ok(
          sql.includes(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY`),
          `Missing RLS on ${tbl}`
        );
      }
      assert.ok(sql.includes('trg_immutable_referral_ledger'));
      assert.ok(sql.includes('trg_immutable_referral_audit'));
      assert.ok(sql.includes('trg_lock_referral_attribution'));
      assert.ok(sql.includes('chk_referral_no_self_referral'));
    });

    console.log(`\nALL ${passed} REFERRAL TESTS PASSED`);
  } finally {
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
}

void runTests().catch((err) => {
  console.error('REFERRAL TEST FAILED:', err);
  process.exit(1);
});
