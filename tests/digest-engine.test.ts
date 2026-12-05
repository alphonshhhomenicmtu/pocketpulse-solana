import { describe, expect, it } from 'vitest';
import {
  buildWeeklyWalletDigest,
  evaluateWalletHealth,
  formatFiat,
  formatSignedFiat,
  formatSignedPct,
} from '../src/digest-engine';
import {
  DEMO_WALLETS,
  SOL_NATIVE_MINT,
  USDC_MAINNET_MINT,
  createFallbackMarketSnapshot,
} from '../src/token-registry';

describe('digest-engine', () => {
  const baseSnapshot = createFallbackMarketSnapshot();

  it('formats USD, EUR, and JPY amounts cleanly', () => {
    expect(formatFiat(1234.56, 'USD')).toBe('$1,234.56');
    expect(formatFiat(-48.5, 'EUR')).toBe('-€48.50');
    expect(formatFiat(15420.7, 'JPY')).toBe('¥15,421');
    expect(formatFiat(-99.4, 'JPY')).toBe('-¥99');
  });

  it('formats signed fiat and percentages with clean zero handling', () => {
    expect(formatSignedFiat(12.34, 'USD')).toBe('+$12.34');
    expect(formatSignedFiat(-5.1, 'USD')).toBe('-$5.10');
    expect(formatSignedFiat(0.001, 'USD')).toBe('$0.00');
    expect(formatSignedPct(4.26)).toBe('+4.3%');
    expect(formatSignedPct(-7.14)).toBe('-7.1%');
    expect(formatSignedPct(0.02)).toBe('0.0%');
  });

  it('produces a well-balanced digest for Everyday Saver demo wallet', () => {
    const saver = DEMO_WALLETS.find((w) => w.id === 'everyday-saver')!;
    const digest = buildWeeklyWalletDigest({
      walletLabel: saver.label,
      walletAddress: saver.address,
      holdingsInput: saver.holdings,
      snapshot: baseSnapshot,
      currency: 'USD',
    });

    expect(digest.holdings.length).toBe(6);
    expect(digest.totalValueUsd).toBeGreaterThan(5000);
    expect(digest.health.band).toBe('strong');
    expect(digest.health.score).toBeGreaterThanOrEqual(75);
    expect(digest.health.steadySharePct).toBeGreaterThan(50);
    expect(digest.storyParagraphs.length).toBeGreaterThanOrEqual(3);
  });

  it('flags concentration warning for Meme-Heavy Trader demo wallet', () => {
    const meme = DEMO_WALLETS.find((w) => w.id === 'meme-trader')!;
    const digest = buildWeeklyWalletDigest({
      walletLabel: meme.label,
      walletAddress: meme.address,
      holdingsInput: meme.holdings,
      snapshot: baseSnapshot,
      currency: 'USD',
    });

    expect(digest.health.band).toBe('caution');
    expect(digest.health.score).toBeLessThan(48);
    expect(digest.health.largestHoldingSymbol).toBe('BONK');
    expect(digest.health.largestHoldingSharePct).toBeGreaterThan(55);
    expect(digest.health.headlineTip.toLowerCase()).toContain('volatile token');
    expect(digest.health.headlineTip.toLowerCase()).toContain('target cap');
  });

  it('converts total value and weekly delta using live FX rates for EUR and JPY', () => {
    const saver = DEMO_WALLETS[0];
    const usdDigest = buildWeeklyWalletDigest({
      walletLabel: saver.label,
      walletAddress: saver.address,
      holdingsInput: saver.holdings,
      snapshot: baseSnapshot,
      currency: 'USD',
    });
    const eurDigest = buildWeeklyWalletDigest({
      walletLabel: saver.label,
      walletAddress: saver.address,
      holdingsInput: saver.holdings,
      snapshot: baseSnapshot,
      currency: 'EUR',
    });
    const jpyDigest = buildWeeklyWalletDigest({
      walletLabel: saver.label,
      walletAddress: saver.address,
      holdingsInput: saver.holdings,
      snapshot: baseSnapshot,
      currency: 'JPY',
    });

    expect(eurDigest.totalValueDisplay).toBeCloseTo(
      usdDigest.totalValueUsd * baseSnapshot.fxRates.EUR,
      2,
    );
    expect(jpyDigest.totalValueDisplay).toBeCloseTo(
      usdDigest.totalValueUsd * baseSnapshot.fxRates.JPY,
      1,
    );
    expect(eurDigest.weeklyDeltaPct).toBeCloseTo(usdDigest.weeklyDeltaPct, 5);
  });

  it('generates an upbeat headline when weekly portfolio gain exceeds 0.35%', () => {
    const snapshot = createFallbackMarketSnapshot();
    snapshot.spotById.solana.change7dPct = 12.5;
    snapshot.spotById['pax-gold'].change7dPct = 4.2;

    const digest = buildWeeklyWalletDigest({
      walletLabel: 'Gainer Test',
      walletAddress: 'test',
      holdingsInput: [
        { mint: SOL_NATIVE_MINT, symbol: 'SOL', amount: 20 },
        { mint: USDC_MAINNET_MINT, symbol: 'USDC', amount: 500 },
      ],
      snapshot,
      currency: 'USD',
    });

    expect(digest.weeklyDeltaUsd).toBeGreaterThan(0);
    expect(digest.headline).toMatch(/^Up \$/);
    expect(digest.biggestWinner?.symbol).toBe('SOL');
    expect(digest.biggestLoser).toBeNull();
  });

  it('generates a calm steady headline when weekly change is under 0.35%', () => {
    const digest = buildWeeklyWalletDigest({
      walletLabel: 'Steady Cash',
      walletAddress: 'test',
      holdingsInput: [{ mint: USDC_MAINNET_MINT, symbol: 'USDC', amount: 1500 }],
      snapshot: baseSnapshot,
      currency: 'USD',
    });

    expect(digest.headline).toContain('Calm week');
    expect(digest.health.steadySharePct).toBeCloseTo(100, 1);
  });

  it('never labels a losing asset as biggestWinner', () => {
    const snapshot = createFallbackMarketSnapshot();
    snapshot.spotById.solana.change7dPct = -10;
    snapshot.spotById.bonk.change7dPct = -25;

    const digest = buildWeeklyWalletDigest({
      walletLabel: 'All Down',
      walletAddress: 'test',
      holdingsInput: [
        { mint: SOL_NATIVE_MINT, symbol: 'SOL', amount: 5 },
        { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', amount: 100_000_000 },
      ],
      snapshot,
      currency: 'USD',
    });

    expect(digest.biggestWinner).toBeNull();
    expect(digest.biggestLoser).not.toBeNull();
  });

  it('consolidates duplicate mints and skips zero or negative amounts', () => {
    const digest = buildWeeklyWalletDigest({
      walletLabel: 'Dup Test',
      walletAddress: 'test',
      holdingsInput: [
        { mint: USDC_MAINNET_MINT, symbol: 'USDC', amount: 100 },
        { mint: USDC_MAINNET_MINT, symbol: 'USDC', amount: 250 },
        { mint: SOL_NATIVE_MINT, symbol: 'SOL', amount: 0 },
        { mint: SOL_NATIVE_MINT, symbol: 'SOL', amount: -5 },
      ],
      snapshot: baseSnapshot,
      currency: 'USD',
    });

    expect(digest.holdings).toHaveLength(1);
    expect(digest.holdings[0].amount).toBe(350);
  });

  it('handles empty wallets gracefully without NaN values', () => {
    const digest = buildWeeklyWalletDigest({
      walletLabel: 'Fresh Wallet',
      walletAddress: 'test',
      holdingsInput: [],
      snapshot: baseSnapshot,
      currency: 'USD',
    });

    expect(digest.totalValueUsd).toBe(0);
    expect(digest.weeklyDeltaPct).toBe(0);
    expect(digest.holdings).toHaveLength(0);
    expect(digest.headline).toContain('No tracked tokens found');
    expect(evaluateWalletHealth([]).score).toBe(100);
  });

  it('clamps extreme -99.9% weekly drop safely without Infinity or NaN', () => {
    const snapshot = createFallbackMarketSnapshot();
    snapshot.spotById.bonk.change7dPct = -100;

    const digest = buildWeeklyWalletDigest({
      walletLabel: 'Extreme Move',
      walletAddress: 'test',
      holdingsInput: [
        { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', amount: 1_000_000 },
      ],
      snapshot,
      currency: 'USD',
    });

    expect(Number.isFinite(digest.weeklyDeltaUsd)).toBe(true);
    expect(Number.isFinite(digest.weeklyDeltaPct)).toBe(true);
  });

  it('embeds CoinGecko attribution inside the shareable plain-text summary', () => {
    const saver = DEMO_WALLETS[0];
    const digest = buildWeeklyWalletDigest({
      walletLabel: saver.label,
      walletAddress: saver.address,
      holdingsInput: saver.holdings,
      snapshot: baseSnapshot,
      currency: 'USD',
    });

    expect(digest.plainTextSummary).toContain('PocketPulse Weekly Wallet Digest');
    expect(digest.plainTextSummary).toContain('Data provided by CoinGecko');
    expect(digest.plainTextSummary).toContain('https://www.coingecko.com/');
  });

  it('sorts holdings descending by USD value and shares sum to 100%', () => {
    const defi = DEMO_WALLETS.find((w) => w.id === 'active-defi')!;
    const digest = buildWeeklyWalletDigest({
      walletLabel: defi.label,
      walletAddress: defi.address,
      holdingsInput: defi.holdings,
      snapshot: baseSnapshot,
      currency: 'USD',
    });

    for (let i = 1; i < digest.holdings.length; i += 1) {
      expect(digest.holdings[i - 1].valueUsd).toBeGreaterThanOrEqual(digest.holdings[i].valueUsd);
    }
    const shareSum = digest.holdings.reduce((acc, row) => acc + row.sharePct, 0);
    expect(shareSum).toBeCloseTo(100, 4);
  });

  it('ignores stablecoin micro-ticks under 0.25% when selecting biggest winner and loser', () => {
    const snapshot = createFallbackMarketSnapshot();
    snapshot.spotById['usd-coin'].change7dPct = -0.05;
    snapshot.spotById['paypal-usd'].change7dPct = 0.04;

    const digest = buildWeeklyWalletDigest({
      walletLabel: 'Digital Dollars Only',
      walletAddress: 'test',
      holdingsInput: [
        { mint: USDC_MAINNET_MINT, symbol: 'USDC', amount: 3000 },
        { mint: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', symbol: 'PYUSD', amount: 2000 },
      ],
      snapshot,
      currency: 'USD',
    });

    expect(digest.biggestWinner).toBeNull();
    expect(digest.biggestLoser).toBeNull();
    expect(digest.headline).toContain('Calm week');
  });

  it('flags moderate concentration when non-steady single coin exceeds 55% of wallet', () => {
    const digest = buildWeeklyWalletDigest({
      walletLabel: 'Heavy SOL Holder',
      walletAddress: 'test',
      holdingsInput: [
        { mint: SOL_NATIVE_MINT, symbol: 'SOL', amount: 40 },
        { mint: USDC_MAINNET_MINT, symbol: 'USDC', amount: 500 },
      ],
      snapshot: baseSnapshot,
      currency: 'USD',
    });

    expect(digest.health.largestHoldingSymbol).toBe('SOL');
    expect(digest.health.largestHoldingSharePct).toBeGreaterThan(75);
    expect(digest.health.headlineTip).toContain('SOL');
    expect(digest.health.score).toBeLessThan(75);
  });
});
