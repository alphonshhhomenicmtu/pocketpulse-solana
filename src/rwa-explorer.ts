import { TRACKED_TOKENS } from './token-registry';
import type {
  FairValueBadgeKind,
  LiquidityRating,
  MarketSnapshot,
  RwaFairValueItem,
} from './types';

export type RwaFilterTab =
  | 'all'
  | 'digital-dollar'
  | 'tokenized-stock'
  | 'gold-treasury'
  | 'staked-sol';

/**
 * Threshold in percent within which an onchain Solana pool price is considered "Fair Price"
 * for everyday consumer purchases.
 */
export const FAIR_PRICE_THRESHOLD_PCT = 0.25;
export const MIN_HEALTHY_POOL_RESERVE_USD = 25_000;
export const EXTREME_SPREAD_ALERT_PCT = 5;

export function isTraditionalMarketWeekendUtc(date: Date = new Date()): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

export function classifyFairValue(spreadPct: number): {
  badgeKind: FairValueBadgeKind;
  badgeText: string;
} {
  if (Math.abs(spreadPct) <= FAIR_PRICE_THRESHOLD_PCT) {
    return {
      badgeKind: 'fair',
      badgeText: 'Fair Price',
    };
  }
  if (spreadPct > FAIR_PRICE_THRESHOLD_PCT) {
    return {
      badgeKind: 'premium',
      badgeText: `Paying +${spreadPct.toFixed(2)}% Extra`,
    };
  }
  return {
    badgeKind: 'discount',
    badgeText: `Discount (${spreadPct.toFixed(2)}%)`,
  };
}

export function classifyPoolLiquidity(reserveUsd: number): {
  rating: LiquidityRating;
  label: string;
} {
  if (reserveUsd >= 2_000_000) {
    return { rating: 'deep', label: 'Deep Pool — Smooth Fill' };
  }
  if (reserveUsd >= 300_000) {
    return { rating: 'moderate', label: 'Moderate Depth' };
  }
  return { rating: 'thin', label: 'Thin Pool — Small Orders Only' };
}

function buildPlainExplanation(
  symbol: string,
  badgeKind: FairValueBadgeKind,
  diffPerThousandUsd: number,
  liquidityRating: LiquidityRating,
): string {
  const absPerK = Math.abs(diffPerThousandUsd).toFixed(2);
  if (badgeKind === 'fair') {
    return liquidityRating === 'thin'
      ? `${symbol} matches global market value closely, though pool depth is modest — stick to smaller buys.`
      : `${symbol} trades right in line with global market pricing on Solana right now.`;
  }
  if (badgeKind === 'premium') {
    return `Buying ${symbol} on Solana pools costs about $${absPerK} more per $1,000 than global reference pricing. Consider waiting or checking a limit order.`;
  }
  return `${symbol} trades about $${absPerK} cheaper per $1,000 on Solana pools than global reference pricing right now.`;
}

/**
 * Compares Solana onchain DEX prices (GeckoTerminal) against CoinGecko global reference prices
 * for digital dollars, tokenized stocks, tokenized gold, U.S. Treasury yield, and liquid-staked SOL.
 */
export function buildRwaFairValueList(
  snapshot: MarketSnapshot,
  orderSizeUsd = 1000,
  nowDate: Date = new Date(),
): RwaFairValueItem[] {
  const safeOrderSize = Number.isFinite(orderSizeUsd) && orderSizeUsd > 0 ? orderSizeUsd : 1000;
  const rwaTokens = TRACKED_TOKENS.filter((t) => t.includeInRwaExplorer);
  const isWeekend = isTraditionalMarketWeekendUtc(nowDate);

  const items: RwaFairValueItem[] = [];

  for (const token of rwaTokens) {
    const spot = snapshot.spotById[token.coingeckoId];
    const onchain = snapshot.onchainByMint[token.mint];
    const hasLivePoolQuote = Boolean(onchain && Number.isFinite(onchain.dexPriceUsd) && onchain.dexPriceUsd > 0);
    const referencePriceUsd = spot?.priceUsd ?? onchain?.dexPriceUsd ?? 0;
    const onchainPriceUsd = hasLivePoolQuote ? onchain!.dexPriceUsd : referencePriceUsd;

    if (referencePriceUsd <= 0 || onchainPriceUsd <= 0) continue;

    const spreadPct = ((onchainPriceUsd - referencePriceUsd) / referencePriceUsd) * 100;
    const diffPerThousandUsd = 1000 * (spreadPct / 100);
    const orderCostDeltaUsd = safeOrderSize * (spreadPct / 100);
    const { badgeKind, badgeText } = classifyFairValue(spreadPct);
    const poolReserveUsd = hasLivePoolQuote ? onchain!.totalReserveUsd : 0;
    const liquidity = hasLivePoolQuote
      ? classifyPoolLiquidity(poolReserveUsd)
      : { rating: 'thin' as LiquidityRating, label: 'Pool Quote Pending' };

    let cautionNote: string | null = null;
    if (!hasLivePoolQuote) {
      cautionNote =
        'Live Solana pool quote is temporarily unavailable — showing CoinGecko global reference price.';
    } else if (Math.abs(spreadPct) >= EXTREME_SPREAD_ALERT_PCT || poolReserveUsd < MIN_HEALTHY_POOL_RESERVE_USD) {
      cautionNote =
        'Unusually wide spread or very shallow Solana pool — verify price carefully and stick to smaller buys.';
    } else if (isWeekend && token.category === 'tokenized-stock') {
      cautionNote =
        'Traditional stock markets are closed on weekends — 24/7 Solana prices can temporarily drift from Friday’s close.';
    }

    items.push({
      symbol: token.symbol,
      name: token.name,
      plainLabel: token.plainLabel,
      plainDescription: token.plainDescription,
      category: token.category,
      mint: token.mint,
      coingeckoId: token.coingeckoId,
      accentColor: token.accentColor,
      referencePriceUsd,
      onchainPriceUsd,
      spreadPct,
      diffPerThousandUsd,
      orderCostDeltaUsd,
      badgeKind,
      badgeText,
      plainExplanation: buildPlainExplanation(
        token.symbol,
        badgeKind,
        diffPerThousandUsd,
        liquidity.rating,
      ),
      poolReserveUsd,
      liquidityRating: liquidity.rating,
      liquidityLabel: liquidity.label,
      change7dPct: spot?.change7dPct ?? 0,
      sparkline7d: spot?.sparkline7d ?? [],
      rwaReferenceNote: token.rwaReferenceNote ?? 'Checked against live CoinGecko spot reference.',
      hasLivePoolQuote,
      cautionNote,
    });
  }

  return items;
}

export function filterRwaItems(
  items: readonly RwaFairValueItem[],
  filter: RwaFilterTab,
): RwaFairValueItem[] {
  if (filter === 'all') return [...items];
  if (filter === 'digital-dollar') {
    return items.filter((item) => item.category === 'digital-dollar');
  }
  if (filter === 'tokenized-stock') {
    return items.filter((item) => item.category === 'tokenized-stock');
  }
  if (filter === 'gold-treasury') {
    return items.filter(
      (item) => item.category === 'tokenized-gold' || item.category === 'treasury-yield',
    );
  }
  return items.filter((item) => item.category === 'staked-sol');
}

export function summarizeRwaMarket(items: readonly RwaFairValueItem[]): {
  fairCount: number;
  premiumCount: number;
  discountCount: number;
  widestPremium: RwaFairValueItem | null;
  bestDiscount: RwaFairValueItem | null;
} {
  let fairCount = 0;
  let premiumCount = 0;
  let discountCount = 0;
  let widestPremium: RwaFairValueItem | null = null;
  let bestDiscount: RwaFairValueItem | null = null;

  for (const item of items) {
    if (item.badgeKind === 'fair') {
      fairCount += 1;
    } else if (item.badgeKind === 'premium') {
      premiumCount += 1;
      if (!widestPremium || item.spreadPct > widestPremium.spreadPct) {
        widestPremium = item;
      }
    } else {
      discountCount += 1;
      if (!bestDiscount || item.spreadPct < bestDiscount.spreadPct) {
        bestDiscount = item;
      }
    }
  }

  return {
    fairCount,
    premiumCount,
    discountCount,
    widestPremium,
    bestDiscount,
  };
}
