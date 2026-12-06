import { describe, expect, it } from 'vitest';
import {
  FAIR_PRICE_THRESHOLD_PCT,
  buildRwaFairValueList,
  classifyFairValue,
  classifyPoolLiquidity,
  filterRwaItems,
  summarizeRwaMarket,
} from '../src/rwa-explorer';
import { createFallbackMarketSnapshot } from '../src/token-registry';

describe('rwa-explorer', () => {
  const snapshot = createFallbackMarketSnapshot();

  it('classifies fair price within +/-0.25% threshold', () => {
    expect(classifyFairValue(0)).toEqual({ badgeKind: 'fair', badgeText: 'Fair Price' });
    expect(classifyFairValue(FAIR_PRICE_THRESHOLD_PCT)).toEqual({
      badgeKind: 'fair',
      badgeText: 'Fair Price',
    });
    expect(classifyFairValue(-FAIR_PRICE_THRESHOLD_PCT)).toEqual({
      badgeKind: 'fair',
      badgeText: 'Fair Price',
    });
  });

  it('classifies premiums above +0.25% with plain-English extra charge text', () => {
    const res = classifyFairValue(0.42);
    expect(res.badgeKind).toBe('premium');
    expect(res.badgeText).toBe('Paying +0.42% Extra');
  });

  it('classifies discounts below -0.25% with plain-English discount text', () => {
    const res = classifyFairValue(-0.56);
    expect(res.badgeKind).toBe('discount');
    expect(res.badgeText).toBe('Discount (-0.56%)');
  });

  it('classifies pool liquidity into deep, moderate, and thin tiers', () => {
    expect(classifyPoolLiquidity(5_000_000).rating).toBe('deep');
    expect(classifyPoolLiquidity(750_000).rating).toBe('moderate');
    expect(classifyPoolLiquidity(120_000).rating).toBe('thin');
  });

  it('builds fair-value rows for all 10 tracked RWA, digital-dollar, and staked-SOL assets', () => {
    const items = buildRwaFairValueList(snapshot, 1000);
    expect(items).toHaveLength(10);
    const symbols = items.map((i) => i.symbol);
    expect(symbols).toContain('USDC');
    expect(symbols).toContain('PYUSD');
    expect(symbols).toContain('USDS');
    expect(symbols).toContain('USDY');
    expect(symbols).toContain('NVDAx');
    expect(symbols).toContain('GLDx');
    expect(symbols).toContain('PAXG');
    expect(symbols).toContain('XAUt0');
    expect(symbols).toContain('jitoSOL');
    expect(symbols).toContain('mSOL');
  });

  it('detects live spread badges across fair, premium, and discount items in snapshot', () => {
    const items = buildRwaFairValueList(snapshot, 1000);
    const bySym = Object.fromEntries(items.map((i) => [i.symbol, i]));

    expect(bySym.USDC.badgeKind).toBe('fair');
    expect(bySym.PYUSD.badgeKind).toBe('premium');
    expect(bySym.PAXG.badgeKind).toBe('premium');
    expect(bySym.USDY.badgeKind).toBe('discount');
  });

  it('scales orderCostDeltaUsd proportionally with simulated order size', () => {
    const small = buildRwaFairValueList(snapshot, 100);
    const large = buildRwaFairValueList(snapshot, 5000);

    const pyusdSmall = small.find((i) => i.symbol === 'PYUSD')!;
    const pyusdLarge = large.find((i) => i.symbol === 'PYUSD')!;

    expect(pyusdLarge.orderCostDeltaUsd).toBeCloseTo(pyusdSmall.orderCostDeltaUsd * 50, 5);
  });

  it('falls back safely to $1,000 when order size is invalid or non-positive', () => {
    const invalid = buildRwaFairValueList(snapshot, -250);
    const standard = buildRwaFairValueList(snapshot, 1000);
    expect(invalid[1].orderCostDeltaUsd).toBeCloseTo(standard[1].orderCostDeltaUsd, 6);
  });

  it('filters assets accurately across every consumer category tab', () => {
    const items = buildRwaFairValueList(snapshot, 1000);
    expect(filterRwaItems(items, 'all')).toHaveLength(10);
    expect(filterRwaItems(items, 'digital-dollar').map((i) => i.symbol)).toEqual([
      'USDC',
      'PYUSD',
      'USDS',
    ]);
    expect(filterRwaItems(items, 'tokenized-stock').map((i) => i.symbol)).toEqual(['NVDAx']);
    expect(filterRwaItems(items, 'gold-treasury').map((i) => i.symbol)).toEqual([
      'USDY',
      'GLDx',
      'PAXG',
      'XAUt0',
    ]);
    expect(filterRwaItems(items, 'staked-sol').map((i) => i.symbol)).toEqual(['jitoSOL', 'mSOL']);
  });

  it('summarizes counts, widest premium, and best discount accurately', () => {
    const items = buildRwaFairValueList(snapshot, 1000);
    const summary = summarizeRwaMarket(items);

    expect(summary.fairCount + summary.premiumCount + summary.discountCount).toBe(items.length);
    expect(summary.widestPremium).not.toBeNull();
    expect(summary.bestDiscount).not.toBeNull();
    expect(summary.widestPremium!.spreadPct).toBeGreaterThan(FAIR_PRICE_THRESHOLD_PCT);
    expect(summary.bestDiscount!.spreadPct).toBeLessThan(-FAIR_PRICE_THRESHOLD_PCT);
  });

  it('handles missing onchain quote gracefully by falling back to spot reference (0% spread)', () => {
    const custom = createFallbackMarketSnapshot();
    delete custom.onchainByMint['2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo'];

    const items = buildRwaFairValueList(custom, 1000);
    const pyusd = items.find((i) => i.symbol === 'PYUSD')!;
    expect(pyusd.spreadPct).toBe(0);
    expect(pyusd.badgeKind).toBe('fair');
  });

  it('mentions pool caution in plain explanation when fair-priced pool is thin', () => {
    const custom = createFallbackMarketSnapshot();
    custom.onchainByMint['USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA'].totalReserveUsd = 50_000;
    const items = buildRwaFairValueList(custom, 1000);
    const usds = items.find((i) => i.symbol === 'USDS')!;
    expect(usds.liquidityRating).toBe('thin');
    expect(usds.plainExplanation.toLowerCase()).toContain('smaller buys');
  });

  it('surfaces plain-English caution notes for missing pool quotes, thin liquidity, extreme spreads, and weekend stock pricing', () => {
    const missingPool = createFallbackMarketSnapshot();
    delete missingPool.onchainByMint['2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo'];
    const pyusd = buildRwaFairValueList(missingPool, 1000, new Date('2026-12-03T15:00:00Z')).find(
      (i) => i.symbol === 'PYUSD',
    )!;
    expect(pyusd.hasLivePoolQuote).toBe(false);
    expect(pyusd.liquidityLabel).toBe('Pool Quote Pending');
    expect(pyusd.cautionNote).toContain('temporarily unavailable');

    const extremePool = createFallbackMarketSnapshot();
    extremePool.onchainByMint['USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA'].totalReserveUsd = 12_000;
    const usds = buildRwaFairValueList(extremePool, 1000, new Date('2026-12-03T15:00:00Z')).find(
      (i) => i.symbol === 'USDS',
    )!;
    expect(usds.cautionNote).toContain('shallow Solana pool');

    // Saturday UTC -> traditional stock market closed caution on NVDAx
    const sundayItems = buildRwaFairValueList(snapshot, 1000, new Date('2026-12-06T12:00:00Z'));
    const nvdaWeekend = sundayItems.find((i) => i.symbol === 'NVDAx')!;
    expect(nvdaWeekend.cautionNote).toContain('closed on weekends');

    // Thursday UTC -> no weekend stock caution on NVDAx
    const weekdayItems = buildRwaFairValueList(snapshot, 1000, new Date('2026-12-03T15:00:00Z'));
    const nvdaWeekday = weekdayItems.find((i) => i.symbol === 'NVDAx')!;
    expect(nvdaWeekday.cautionNote).toBeNull();
  });
});
