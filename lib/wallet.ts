import type { Order, WalletBalanceRecord, WalletOrderMeta, WalletStore } from './types';

export function roundLyd(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 1000) / 1000;
}

export function createEmptyBalanceRecord(nowIso = new Date().toISOString()): WalletBalanceRecord {
  return {
    balance_lyd: 0,
    total_deposited_lyd: 0,
    total_spent_lyd: 0,
    updated_at: nowIso,
  };
}

export function createInitialWalletStore(): WalletStore {
  const now = new Date().toISOString();
  return {
    version: 1,
    settings: {
      wallet_topup_enabled: true,
      wallet_buy_only: true,
      min_topup_lyd: 50,
      max_topup_lyd: 50000,
      updated_at: now,
    },
    balances: {},
    topups: [],
    transactions: [],
    walletOrderMeta: {},
    updatedAt: now,
  };
}

export function normalizeWalletStore(raw: Partial<WalletStore> | null | undefined): WalletStore {
  const base = createInitialWalletStore();
  if (!raw || typeof raw !== 'object') return base;
  const rawSettings = raw.settings;
  return {
    version: 1,
    settings: {
      wallet_topup_enabled:
        typeof rawSettings?.wallet_topup_enabled === 'boolean'
          ? rawSettings.wallet_topup_enabled
          : base.settings.wallet_topup_enabled,
      wallet_buy_only:
        typeof rawSettings?.wallet_buy_only === 'boolean'
          ? rawSettings.wallet_buy_only
          : base.settings.wallet_buy_only,
      min_topup_lyd:
        Number.isFinite(Number(rawSettings?.min_topup_lyd)) && Number(rawSettings?.min_topup_lyd) > 0
          ? Number(rawSettings?.min_topup_lyd)
          : base.settings.min_topup_lyd,
      max_topup_lyd:
        Number.isFinite(Number(rawSettings?.max_topup_lyd)) && Number(rawSettings?.max_topup_lyd) >= 50
          ? Number(rawSettings?.max_topup_lyd)
          : base.settings.max_topup_lyd,
      updated_at: rawSettings?.updated_at || base.settings.updated_at,
    },
    balances: raw.balances && typeof raw.balances === 'object' ? { ...raw.balances } : {},
    topups: Array.isArray(raw.topups) ? [...raw.topups] : [],
    transactions: Array.isArray(raw.transactions) ? [...raw.transactions] : [],
    walletOrderMeta:
      raw.walletOrderMeta && typeof raw.walletOrderMeta === 'object' ? { ...raw.walletOrderMeta } : {},
    updatedAt: raw.updatedAt || base.updatedAt,
  };
}

export function isWalletFundedBuyOrder(order: Order, meta?: WalletOrderMeta | null): boolean {
  if (meta?.paid_from_wallet) return true;
  if (order.type !== 'buy') return false;
  if (order.payment_method === 'wallet_lyd') return true;
  return (
    !order.payment_method &&
    Boolean(
      order.sender_bank === 'ZarnixPay Wallet' ||
        order.sender_bank?.startsWith('ZarnixPay Wallet | ')
    )
  );
}
