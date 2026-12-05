import { describe, expect, it } from 'vitest';
import {
  DEMO_WALLETS,
  TRACKED_TOKENS,
  createFallbackMarketSnapshot,
  getTokenByMint,
  getTokenBySymbol,
} from '../src/token-registry';
import { isValidSolanaAddress } from '../src/solana-client';
import {
  formatCompactUsd,
  formatCurrencySymbol,
  formatRelativeTime,
  formatTokenQty,
  formatUnitPriceUsd,
} from '../web/format';

describe('token-registry and format helpers', () => {
  it('verifies every tracked token has a valid Solana mainnet mint and unique CoinGecko ID', () => {
    const seenMints = new Set<string>();
    const seenCgIds = new Set<string>();
    const seenSymbols = new Set<string>();

    for (const token of TRACKED_TOKENS) {
      expect(isValidSolanaAddress(token.mint)).toBe(true);
      expect(seenMints.has(token.mint)).toBe(false);
      expect(seenCgIds.has(token.coingeckoId)).toBe(false);
      expect(seenSymbols.has(token.symbol.toUpperCase())).toBe(false);
      expect(token.decimals).toBeGreaterThanOrEqual(5);
      expect(token.decimals).toBeLessThanOrEqual(9);
      seenMints.add(token.mint);
      seenCgIds.add(token.coingeckoId);
      seenSymbols.add(token.symbol.toUpperCase());
    }
  });

  it('marks PYUSD, NVDAx, GLDx, and PAXG as spl-token-2022 mints matching Solana mainnet', () => {
    for (const sym of ['PYUSD', 'NVDAx', 'GLDx', 'PAXG']) {
      expect(getTokenBySymbol(sym)?.program).toBe('spl-token-2022');
    }
    for (const sym of ['USDC', 'USDS', 'USDY', 'jitoSOL', 'mSOL', 'JUP', 'BONK', 'XAUt0']) {
      expect(getTokenBySymbol(sym)?.program).toBe('spl-token');
    }
    expect(getTokenBySymbol('SOL')?.program).toBe('native');
  });

  it('resolves tokens case-insensitively by symbol and exact mint', () => {
    expect(getTokenBySymbol('jitosol')?.symbol).toBe('jitoSOL');
    expect(getTokenBySymbol('  bonk ')?.symbol).toBe('BONK');
    expect(getTokenBySymbol('UNKNOWN')).toBeUndefined();
    expect(getTokenByMint('Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh')?.symbol).toBe('NVDAx');
  });

  it('provides fallback spot and onchain quotes for all 13 tracked tokens', () => {
    const snap = createFallbackMarketSnapshot();
    for (const token of TRACKED_TOKENS) {
      expect(snap.spotById[token.coingeckoId]?.priceUsd).toBeGreaterThan(0);
      expect(snap.spotById[token.coingeckoId]?.sparkline7d.length).toBeGreaterThanOrEqual(12);
      expect(snap.onchainByMint[token.mint]?.dexPriceUsd).toBeGreaterThan(0);
      expect(snap.onchainByMint[token.mint]?.totalReserveUsd).toBeGreaterThan(0);
    }
  });

  it('ensures every demo wallet holding maps to a tracked token with positive quantity', () => {
    expect(DEMO_WALLETS).toHaveLength(3);
    for (const wallet of DEMO_WALLETS) {
      expect(wallet.holdings.length).toBeGreaterThanOrEqual(4);
      for (const h of wallet.holdings) {
        expect(getTokenByMint(h.mint)?.symbol).toBe(h.symbol);
        expect(h.amount).toBeGreaterThan(0);
      }
    }
  });

  it('formats token quantities for large meme balances and fractional blue chips', () => {
    expect(formatTokenQty(1_950_000_000, 'BONK')).toBe('1.95B');
    expect(formatTokenQty(4_500_000, 'BONK')).toBe('4.5M');
    expect(formatTokenQty(42_500, 'BONK')).toBe('42,500');
    expect(formatTokenQty(2450.123, 'USDC')).toBe('2,450.12');
    expect(formatTokenQty(0.281234, 'PAXG')).toBe('0.28123');
    expect(formatTokenQty(0, 'SOL')).toBe('0');
  });

  it('formats unit prices across micro-cap meme tokens, stablecoins, and gold', () => {
    expect(formatUnitPriceUsd(0.0000017)).toBe('$0.0000017');
    expect(formatUnitPriceUsd(1.0032)).toBe('$1.0032');
    expect(formatUnitPriceUsd(3754.18)).toBe('$3,754.18');
    expect(formatUnitPriceUsd(0)).toBe('$0.00');
  });

  it('formats compact USD pool reserves cleanly', () => {
    expect(formatCompactUsd(2_400_000_000)).toBe('$2.4B');
    expect(formatCompactUsd(2_961_245)).toBe('$3.0M');
    expect(formatCompactUsd(103_046)).toBe('$103K');
    expect(formatCompactUsd(500)).toBe('$500');
    expect(formatCompactUsd(0)).toBe('$0');
  });

  it('maps display currencies to symbols and formats relative timestamps', () => {
    expect(formatCurrencySymbol('USD')).toBe('$');
    expect(formatCurrencySymbol('EUR')).toBe('€');
    expect(formatCurrencySymbol('JPY')).toBe('¥');
    expect(formatRelativeTime(new Date().toISOString())).toBe('just now');
    expect(formatRelativeTime('not-a-date')).toBe('just now');
  });
});
