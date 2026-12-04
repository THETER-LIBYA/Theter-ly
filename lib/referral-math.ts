export const MICRO_USDT_SCALE = 10_000;
export const LYD_FILS_PER_LYD = 1_000;
export const REFERRAL_COOKIE_NAME = 'tl_ref_code';
export const REFERRAL_COOKIE_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

/**
 * Parses a decimal string or number into an exact integer scaled by 10^decimals.
 * Avoids floating-point multiplication/rounding drift.
 */
export function decimalToScaledInt(input: number | string, decimals: number): number {
  const raw = typeof input === 'number' ? input.toFixed(decimals) : String(input).trim();
  if (!raw || raw.startsWith('-')) return 0;
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;

  const [wholePartRaw, fracPartRaw = ''] = cleaned.split('.');
  const wholePart = wholePartRaw ? BigInt(wholePartRaw) : BigInt(0);
  const fracPadded = (fracPartRaw + '0'.repeat(decimals)).slice(0, decimals);
  const fracPart = fracPadded ? BigInt(fracPadded) : BigInt(0);
  const scale = BigInt(10) ** BigInt(decimals);
  const combined = wholePart * scale + fracPart;
  if (combined > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Numeric value exceeds safe integer range');
  }
  return Number(combined);
}

/** Converts USDT amount to exact integer micro-USDT (1 USDT = 10,000 units). */
export function toMicroUsdt(usdt: number | string): number {
  return decimalToScaledInt(usdt, 4);
}

/**
 * Exact integer reward formula:
 *   reward_cents = floor(total_eligible_usdt / qualifying_usdt) * reward_cents_per_block
 * Uses BigInt integer division — zero floating point operations.
 */
export function computeCumulativeRewardCents(
  cumulativeMicroUsdt: number,
  qualifyingUsdt: number | string,
  rewardCentsPerBlock: number
): number {
  const safeCumulative = Math.max(0, Math.trunc(cumulativeMicroUsdt));
  const qualifyingMicro = toMicroUsdt(qualifyingUsdt);
  const safeRewardPerBlock = Math.max(0, Math.trunc(rewardCentsPerBlock));
  if (qualifyingMicro <= 0 || safeRewardPerBlock <= 0 || safeCumulative < qualifyingMicro) {
    return 0;
  }
  const blocks = BigInt(safeCumulative) / BigInt(qualifyingMicro);
  const total = blocks * BigInt(safeRewardPerBlock);
  return Number(total);
}

/** Returns remaining micro-USDT below the qualifying block threshold (retained across purchases). */
export function computeRemainderMicroUsdt(
  cumulativeMicroUsdt: number,
  qualifyingUsdt: number | string
): number {
  const safeCumulative = Math.max(0, Math.trunc(cumulativeMicroUsdt));
  const qualifyingMicro = toMicroUsdt(qualifyingUsdt);
  if (qualifyingMicro <= 0) return safeCumulative;
  return Number(BigInt(safeCumulative) % BigInt(qualifyingMicro));
}

/**
 * Converts USD cents to LYD fils (1 LYD = 1000 fils) using exact integer math.
 * `exchangeRate` is converted to 4-decimal integer (e.g. 11.400 -> 114000).
 */
export function usdCentsToLydFils(usdCents: number, exchangeRate: number | string): number {
  const sign = usdCents < 0 ? BigInt(-1) : BigInt(1);
  const absCents = BigInt(Math.abs(Math.trunc(usdCents)));
  const rate4dp = BigInt(decimalToScaledInt(exchangeRate, 4));
  if (absCents === BigInt(0) || rate4dp <= BigInt(0)) return 0;
  const fils = (absCents * rate4dp + BigInt(500)) / BigInt(1000);
  return Number(sign * fils);
}

export function lydFilsToNumber(fils: number): number {
  const sign = fils < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(fils));
  const whole = Math.floor(abs / 1000);
  const rem = String(abs % 1000).padStart(3, '0');
  return Number(`${sign}${whole}.${rem}`);
}

export function formatUsdFromCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  const whole = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${rem}`;
}

export function formatLydFromFils(fils: number): string {
  const sign = fils < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(fils));
  const whole = Math.floor(abs / 1000);
  const rem = String(abs % 1000).padStart(3, '0');
  return `${sign}${whole}.${rem}`;
}

export function formatUsdtFromMicro(micro: number, decimals = 2): string {
  const safe = Math.max(0, Math.trunc(micro));
  const whole = Math.floor(safe / MICRO_USDT_SCALE);
  const rem4 = String(safe % MICRO_USDT_SCALE).padStart(4, '0');
  if (decimals <= 0) return String(whole);
  return `${whole}.${rem4.slice(0, Math.min(4, decimals))}`;
}

export function normalizeReferralCode(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}
