import {
  DEFAULT_MERCHANT_ADDRESS,
  SOL_NATIVE_MINT,
  TRACKED_TOKENS,
  getTokenBySymbol,
} from './token-registry';
import { BASE_TX_FEE_LAMPORTS, isValidSolanaAddress } from './solana-client';
import type { CheckoutQuoteInput, CheckoutQuoteResult, MarketSnapshot, TrackedToken } from './types';

export const CHECKOUT_TOKENS: readonly TrackedToken[] = TRACKED_TOKENS.filter(
  (t) => t.includeInCheckout,
);

export interface BillPreset {
  id: string;
  label: string;
  amountUsd: number;
}

export const BILL_PRESETS: readonly BillPreset[] = [
  { id: 'coffee', label: 'Morning Coffee & Pastry', amountUsd: 9.5 },
  { id: 'dinner', label: 'Coffee & Dinner', amountUsd: 48.5 },
  { id: 'tickets', label: 'Concert Tickets', amountUsd: 129.0 },
  { id: 'hotel', label: 'Weekend Hotel Stay', amountUsd: 340.0 },
];

export const MAX_SOLANA_MEMO_UTF8_BYTES = 566;

/**
 * Formats a positive decimal amount without scientific notation and clamped to the mint's decimals,
 * matching the Solana Pay URI specification.
 */
export function formatSolanaPayAmount(amount: number, maxDecimals: number): string {
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 1e20) {
    return '0';
  }
  const safeDecimals = Math.max(0, Math.min(maxDecimals, 9));
  const fixed = amount.toFixed(safeDecimals);
  if (/[eE]/.test(fixed)) {
    return '0';
  }
  if (!fixed.includes('.')) return fixed;
  const trimmed = fixed.replace(/\.?0+$/, '');
  return trimmed === '' || trimmed === '-0' ? '0' : trimmed;
}

function getBaseDexFeePct(symbol: string): number {
  const upper = symbol.toUpperCase();
  if (upper === 'USDC') return 0;
  if (upper === 'PYUSD') return 0.05;
  if (upper === 'SOL' || upper === 'JITOSOL') return 0.15;
  return 0.25;
}

/**
 * Estimates constant-product AMM price impact from live GeckoTerminal pool reserve depth.
 */
export function estimateLiquidityPriceImpactPct(
  billAmountUsd: number,
  poolReserveUsd: number,
): number {
  if (billAmountUsd <= 0) return 0;
  const effectiveDepth = Math.max(poolReserveUsd * 0.5, 10_000);
  const rawPct = (billAmountUsd / effectiveDepth) * 100;
  return Math.min(15, Math.max(0, rawPct));
}

/**
 * Builds a spec-compliant Solana Pay transfer request URI (`solana:<recipient>?...`).
 * Omits `spl-token` for native SOL transfers and includes it for SPL / Token-2022 mints.
 */
export function buildSolanaPayUri(params: {
  recipient: string;
  amountFormatted: string;
  mint: string;
  label: string;
  message: string;
  memo: string;
}): string {
  const recipient = isValidSolanaAddress(params.recipient)
    ? params.recipient.trim()
    : DEFAULT_MERCHANT_ADDRESS;

  const cleanAmount = /^\d+(?:\.\d+)?$/.test(params.amountFormatted.trim())
    ? params.amountFormatted.trim()
    : '0';
  const stripCtrl = (s: string) => s.replace(/[\x00-\x1f\x7f]/g, '').trim();

  const query = new URLSearchParams();
  query.set('amount', cleanAmount);
  if (params.mint !== SOL_NATIVE_MINT) {
    query.set('spl-token', params.mint);
  }
  const cleanLabel = stripCtrl(params.label);
  if (cleanLabel) {
    query.set('label', cleanLabel.slice(0, 60));
  }
  const cleanMsg = stripCtrl(params.message);
  if (cleanMsg) {
    query.set('message', cleanMsg.slice(0, 100));
  }
  const cleanMemo = stripCtrl(params.memo);
  if (cleanMemo) {
    query.set('memo', cleanMemo.slice(0, 160));
  }

  return `solana:${recipient}?${query.toString().replace(/\+/g, '%20')}`;
}

export function buildDevnetMemoPayload(params: {
  billLabel: string;
  billAmountUsd: number;
  paySymbol: string;
  formattedTokenAmount: string;
  conversionCostCents: number;
}): string {
  const cleanLabel =
    params.billLabel
      .replace(/[\x00-\x1f\x7f|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 42) || 'Everyday Bill';
  const cleanSymbol = params.paySymbol.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 12) || 'SOL';
  const memo = `pocketpulse:v1|item=${cleanLabel}|usdc=${params.billAmountUsd.toFixed(2)}|pay=${params.formattedTokenAmount} ${cleanSymbol}|fee_cents=${params.conversionCostCents}`;
  const bytes = new TextEncoder().encode(memo);
  if (bytes.length > MAX_SOLANA_MEMO_UTF8_BYTES) {
    return new TextDecoder().decode(bytes.slice(0, MAX_SOLANA_MEMO_UTF8_BYTES));
  }
  return memo;
}

/**
 * Calculates an everyday consumer multi-token-to-USDC checkout quote,
 * including exact live token amount, DEX conversion fee in plain cents, Solana Pay URI, and Devnet memo.
 */
export function buildCheckoutQuote(
  input: CheckoutQuoteInput,
  snapshot: MarketSnapshot,
): CheckoutQuoteResult {
  const token = getTokenBySymbol(input.payTokenSymbol) ?? getTokenBySymbol('SOL')!;
  const fxRate = snapshot.fxRates[input.currency] ?? 1;
  const safeInputAmount = Number.isFinite(input.billAmount) && input.billAmount > 0 ? input.billAmount : 0;
  const billAmountUsd = safeInputAmount / fxRate;

  const spot = snapshot.spotById[token.coingeckoId];
  const onchain = snapshot.onchainByMint[token.mint];
  const tokenPriceUsd = spot?.priceUsd ?? onchain?.dexPriceUsd ?? 1;
  const solSpotPriceUsd = snapshot.spotById.solana?.priceUsd ?? 56.45;
  const dexReserveUsd = onchain?.totalReserveUsd ?? 1_000_000;

  const isDirectUsdc = token.symbol === 'USDC';
  const dexFeePct = getBaseDexFeePct(token.symbol);
  const priceImpactPct = isDirectUsdc ? 0 : estimateLiquidityPriceImpactPct(billAmountUsd, dexReserveUsd);
  const totalFeePct = dexFeePct + priceImpactPct;

  const conversionCostUsd = isDirectUsdc ? 0 : billAmountUsd * (totalFeePct / 100);
  const conversionCostCents = Math.round(conversionCostUsd * 100);
  const networkFeeUsd = (BASE_TX_FEE_LAMPORTS / 1_000_000_000) * solSpotPriceUsd;
  const totalExtraCostUsd = conversionCostUsd + networkFeeUsd;

  const baseTokenAmount = tokenPriceUsd > 0 ? billAmountUsd / tokenPriceUsd : 0;
  const totalTokenAmount = tokenPriceUsd > 0 ? (billAmountUsd + conversionCostUsd) / tokenPriceUsd : 0;

  // Choose clean consumer precision without exceeding mint decimals.
  const displayPrecision =
    token.symbol === 'BONK'
      ? 0
      : token.symbol === 'USDC' || token.symbol === 'PYUSD'
        ? 2
        : token.symbol === 'JUP'
          ? 2
          : 5;
  const formattedTokenAmount = formatSolanaPayAmount(
    totalTokenAmount,
    Math.min(displayPrecision, token.decimals),
  );

  const billLabel = input.billLabel.trim() || 'Everyday Checkout';
  const merchantName = input.merchantName.trim() || 'PocketPulse Demo Merchant';
  const devnetMemoText = buildDevnetMemoPayload({
    billLabel,
    billAmountUsd,
    paySymbol: token.symbol,
    formattedTokenAmount,
    conversionCostCents,
  });

  const solanaPayUri = buildSolanaPayUri({
    recipient: input.merchantAddress,
    amountFormatted: formattedTokenAmount,
    mint: token.mint,
    label: merchantName,
    message: `${billLabel} ($${billAmountUsd.toFixed(2)} USDC value)`,
    memo: devnetMemoText,
  });

  let plainFeeSummary = '';
  if (isDirectUsdc) {
    plainFeeSummary = '$0.00 conversion fee — merchant receives exact USDC directly.';
  } else if (conversionCostCents < 1) {
    plainFeeSummary = 'Under 1¢ estimated swap cost on Solana pools.';
  } else if (conversionCostCents < 100) {
    plainFeeSummary = `About ${conversionCostCents}¢ estimated DEX conversion cost (${totalFeePct.toFixed(2)}%).`;
  } else {
    plainFeeSummary = `About $${conversionCostUsd.toFixed(2)} estimated DEX conversion cost (${totalFeePct.toFixed(2)}%).`;
  }

  let plainRecommendation = '';
  if (isDirectUsdc) {
    plainRecommendation = 'Best choice for everyday checkout — zero swap spread and instant USDC settlement.';
  } else if (conversionCostUsd <= 0.15) {
    plainRecommendation = `Smooth route: paying with ${token.symbol} adds only pennies on a $${billAmountUsd.toFixed(2)} bill.`;
  } else if (priceImpactPct >= 0.3) {
    plainRecommendation = `Large bill for ${token.symbol}'s pool depth — switching to USDC or SOL saves about $${conversionCostUsd.toFixed(2)}.`;
  } else {
    plainRecommendation = `Convenient one-tap option. Paying in USDC instead would save about $${conversionCostUsd.toFixed(2)} in swap fees.`;
  }

  return {
    billLabel,
    billAmountInput: safeInputAmount,
    currency: input.currency,
    billAmountUsd,
    merchantUsdcReceived: billAmountUsd,
    payToken: token,
    tokenPriceUsd,
    baseTokenAmount,
    totalTokenAmount,
    formattedTokenAmount,
    dexReserveUsd,
    dexFeePct,
    priceImpactPct,
    conversionCostUsd,
    conversionCostCents,
    networkFeeUsd,
    totalExtraCostUsd,
    isDirectUsdc,
    plainFeeSummary,
    plainRecommendation,
    solanaPayUri,
    devnetMemoText,
  };
}
