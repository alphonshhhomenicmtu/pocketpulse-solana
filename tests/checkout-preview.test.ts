import { describe, expect, it } from 'vitest';
import {
  CHECKOUT_TOKENS,
  buildCheckoutQuote,
  buildDevnetMemoPayload,
  buildSolanaPayUri,
  estimateLiquidityPriceImpactPct,
  formatSolanaPayAmount,
} from '../src/checkout-preview';
import {
  DEFAULT_MERCHANT_ADDRESS,
  SOL_NATIVE_MINT,
  USDC_MAINNET_MINT,
  createFallbackMarketSnapshot,
} from '../src/token-registry';

describe('checkout-preview', () => {
  const snapshot = createFallbackMarketSnapshot();

  it('exposes the six consumer checkout tokens', () => {
    const symbols = CHECKOUT_TOKENS.map((t) => t.symbol);
    expect(symbols).toEqual(expect.arrayContaining(['USDC', 'PYUSD', 'jitoSOL', 'SOL', 'JUP', 'BONK']));
  });

  it('formats Solana Pay amounts cleanly with zero scientific notation', () => {
    expect(formatSolanaPayAmount(0.0000004, 9)).toBe('0.0000004');
    expect(formatSolanaPayAmount(48.5, 6)).toBe('48.5');
    expect(formatSolanaPayAmount(12.34000, 4)).toBe('12.34');
    expect(formatSolanaPayAmount(100, 2)).toBe('100');
    expect(formatSolanaPayAmount(0, 6)).toBe('0');
    expect(formatSolanaPayAmount(NaN, 6)).toBe('0');
  });

  it('charges zero swap fee when paying directly in USDC and includes spl-token in URI', () => {
    const quote = buildCheckoutQuote(
      {
        billLabel: 'Coffee & Dinner',
        billAmount: 48.5,
        currency: 'USD',
        payTokenSymbol: 'USDC',
        merchantAddress: DEFAULT_MERCHANT_ADDRESS,
        merchantName: 'Harbor Cafe',
      },
      snapshot,
    );

    expect(quote.isDirectUsdc).toBe(true);
    expect(quote.conversionCostUsd).toBe(0);
    expect(quote.conversionCostCents).toBe(0);
    expect(quote.priceImpactPct).toBe(0);
    expect(quote.merchantUsdcReceived).toBeCloseTo(48.5, 4);
    expect(quote.solanaPayUri).toContain(`solana:${DEFAULT_MERCHANT_ADDRESS}?`);
    expect(quote.solanaPayUri).toContain(`spl-token=${USDC_MAINNET_MINT}`);
    expect(quote.plainFeeSummary).toContain('$0.00');
  });

  it('omits spl-token parameter for native SOL Solana Pay URIs', () => {
    const quote = buildCheckoutQuote(
      {
        billLabel: 'Coffee & Dinner',
        billAmount: 48.5,
        currency: 'USD',
        payTokenSymbol: 'SOL',
        merchantAddress: DEFAULT_MERCHANT_ADDRESS,
        merchantName: 'Harbor Cafe',
      },
      snapshot,
    );

    expect(quote.isDirectUsdc).toBe(false);
    expect(quote.solanaPayUri.startsWith(`solana:${DEFAULT_MERCHANT_ADDRESS}?`)).toBe(true);
    expect(quote.solanaPayUri).not.toContain('spl-token=');
    expect(quote.conversionCostUsd).toBeGreaterThan(0);
    expect(quote.totalTokenAmount).toBeGreaterThan(quote.baseTokenAmount);
  });

  it('includes spl-token mint for SPL and Token-2022 tokens like JUP, BONK, jitoSOL, and PYUSD', () => {
    for (const sym of ['JUP', 'BONK', 'jitoSOL', 'PYUSD']) {
      const quote = buildCheckoutQuote(
        {
          billLabel: 'Lunch',
          billAmount: 25,
          currency: 'USD',
          payTokenSymbol: sym,
          merchantAddress: DEFAULT_MERCHANT_ADDRESS,
          merchantName: 'Corner Deli',
        },
        snapshot,
      );
      expect(quote.solanaPayUri).toContain(`spl-token=${quote.payToken.mint}`);
      expect(quote.formattedTokenAmount).not.toContain('e');
    }
  });

  it('computes lower base DEX fee for PYUSD than for volatile BONK', () => {
    const pyusd = buildCheckoutQuote(
      {
        billLabel: 'Hotel',
        billAmount: 200,
        currency: 'USD',
        payTokenSymbol: 'PYUSD',
        merchantAddress: DEFAULT_MERCHANT_ADDRESS,
        merchantName: 'Inn',
      },
      snapshot,
    );
    const bonk = buildCheckoutQuote(
      {
        billLabel: 'Hotel',
        billAmount: 200,
        currency: 'USD',
        payTokenSymbol: 'BONK',
        merchantAddress: DEFAULT_MERCHANT_ADDRESS,
        merchantName: 'Inn',
      },
      snapshot,
    );

    expect(pyusd.dexFeePct).toBeLessThan(bonk.dexFeePct);
    expect(pyusd.conversionCostUsd).toBeLessThan(bonk.conversionCostUsd);
  });

  it('converts EUR and JPY bills accurately to merchant USDC settlement amount', () => {
    const eurQuote = buildCheckoutQuote(
      {
        billLabel: 'Train Ticket',
        billAmount: 92.3,
        currency: 'EUR',
        payTokenSymbol: 'SOL',
        merchantAddress: DEFAULT_MERCHANT_ADDRESS,
        merchantName: 'Rail Co',
      },
      snapshot,
    );

    expect(eurQuote.billAmountUsd).toBeCloseTo(92.3 / snapshot.fxRates.EUR, 4);
    expect(eurQuote.merchantUsdcReceived).toBeCloseTo(eurQuote.billAmountUsd, 4);

    const jpyQuote = buildCheckoutQuote(
      {
        billLabel: 'Ramen',
        billAmount: 1606,
        currency: 'JPY',
        payTokenSymbol: 'USDC',
        merchantAddress: DEFAULT_MERCHANT_ADDRESS,
        merchantName: 'Noodle Shop',
      },
      snapshot,
    );
    expect(jpyQuote.billAmountUsd).toBeCloseTo(1606 / snapshot.fxRates.JPY, 4);
  });

  it('scales liquidity price impact inversely with pool reserve and caps at 15%', () => {
    const shallow = estimateLiquidityPriceImpactPct(5_000, 100_000);
    const deep = estimateLiquidityPriceImpactPct(5_000, 50_000_000);
    const massive = estimateLiquidityPriceImpactPct(500_000, 20_000);

    expect(shallow).toBeGreaterThan(deep);
    expect(massive).toBe(15);
    expect(estimateLiquidityPriceImpactPct(0, 1_000_000)).toBe(0);
  });

  it('falls back to default merchant address when recipient address is malformed', () => {
    const uri = buildSolanaPayUri({
      recipient: 'not-a-valid-solana-address!!',
      amountFormatted: '1.25',
      mint: SOL_NATIVE_MINT,
      label: 'Shop',
      message: 'Coffee',
      memo: 'memo-1',
    });

    expect(uri.startsWith(`solana:${DEFAULT_MERCHANT_ADDRESS}?`)).toBe(true);
    expect(uri).not.toContain('spl-token=');
  });

  it('sanitizes pipe and newline characters in Devnet memo receipts and keeps payload compact', () => {
    const memo = buildDevnetMemoPayload({
      billLabel: 'Coffee | Dinner\nExtra Long Description That Keeps Going Forever And Ever',
      billAmountUsd: 48.5,
      paySymbol: 'SOL',
      formattedTokenAmount: '0.8605',
      conversionCostCents: 7,
    });

    expect(memo.startsWith('pocketpulse:v1|item=')).toBe(true);
    expect(memo).not.toContain('\n');
    expect(memo.split('|')).toHaveLength(5);
    expect(Buffer.byteLength(memo, 'utf8')).toBeLessThan(180);
  });

  it('warns consumer when large order hits noticeable swap spread on thinner pool', () => {
    const quote = buildCheckoutQuote(
      {
        billLabel: 'Large Purchase',
        billAmount: 8_000,
        currency: 'USD',
        payTokenSymbol: 'BONK',
        merchantAddress: DEFAULT_MERCHANT_ADDRESS,
        merchantName: 'Store',
      },
      snapshot,
    );

    expect(quote.priceImpactPct).toBeGreaterThan(0.3);
    expect(quote.plainRecommendation.toLowerCase()).toContain('switching to usdc or sol saves');
  });

  it('handles zero or negative bill amounts safely without NaN', () => {
    const quote = buildCheckoutQuote(
      {
        billLabel: '',
        billAmount: -10,
        currency: 'USD',
        payTokenSymbol: 'SOL',
        merchantAddress: DEFAULT_MERCHANT_ADDRESS,
        merchantName: '',
      },
      snapshot,
    );

    expect(quote.billAmountUsd).toBe(0);
    expect(quote.formattedTokenAmount).toBe('0');
    expect(quote.billLabel).toBe('Everyday Checkout');
  });

  it('round-trips Solana Pay query parameters cleanly via URLSearchParams', () => {
    const quote = buildCheckoutQuote(
      {
        billLabel: 'Coffee & Dinner',
        billAmount: 48.5,
        currency: 'USD',
        payTokenSymbol: 'jitoSOL',
        merchantAddress: DEFAULT_MERCHANT_ADDRESS,
        merchantName: 'Harbor Cafe & Bistro',
      },
      snapshot,
    );

    const [schemeAndAddr, queryStr] = quote.solanaPayUri.split('?');
    expect(schemeAndAddr).toBe(`solana:${DEFAULT_MERCHANT_ADDRESS}`);
    const params = new URLSearchParams(queryStr);
    expect(Number(params.get('amount'))).toBeGreaterThan(0);
    expect(params.get('spl-token')).toBe(quote.payToken.mint);
    expect(params.get('label')).toBe('Harbor Cafe & Bistro');
    expect(params.get('message')).toContain('Coffee & Dinner');
    expect(params.get('memo')).toBe(quote.devnetMemoText);
  });

  it('computes realistic sub-cent Solana network fee from live SOL price', () => {
    const quote = buildCheckoutQuote(
      {
        billLabel: 'Latte',
        billAmount: 6.75,
        currency: 'USD',
        payTokenSymbol: 'USDC',
        merchantAddress: DEFAULT_MERCHANT_ADDRESS,
        merchantName: 'Roastery',
      },
      snapshot,
    );

    expect(quote.networkFeeUsd).toBeGreaterThan(0);
    expect(quote.networkFeeUsd).toBeLessThan(0.01);
  });

  it('uses RFC-3986 %20 encoding and strips control characters / scientific notation in Solana Pay URIs', () => {
    expect(formatSolanaPayAmount(1e25, 6)).toBe('0');
    const uri = buildSolanaPayUri({
      recipient: DEFAULT_MERCHANT_ADDRESS,
      amountFormatted: '1e-5',
      mint: SOL_NATIVE_MINT,
      label: 'Harbor\r\n Cafe',
      message: 'Lunch\tSpecial',
      memo: 'memo\x00test',
    });
    expect(uri).toContain('amount=0');
    expect(uri).not.toContain('+');
    expect(uri).toContain('%20');
    expect(uri).not.toMatch(/%0D|%0A|%00/i);
  });

  it('strips ASCII control characters and enforces <= 566 UTF-8 bytes in buildDevnetMemoPayload', () => {
    const memo = buildDevnetMemoPayload({
      billLabel: 'Coffee\x00\x07\r\n|Extra',
      billAmountUsd: 12.5,
      paySymbol: 'SOL',
      formattedTokenAmount: '0.22',
      conversionCostCents: 2,
    });
    expect(memo).not.toMatch(/[\x00-\x1f\x7f]/);
    expect(new TextEncoder().encode(memo).length).toBeLessThanOrEqual(566);
  });
});
