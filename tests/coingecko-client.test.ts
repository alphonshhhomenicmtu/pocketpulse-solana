import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearMarketCache,
  fetchMarketSnapshot,
  parseCoinGeckoFxResponse,
  parseCoinGeckoMarketsResponse,
  parseGeckoTerminalMultiResponse,
  redactApiKey,
  resolveCoinGeckoEndpoint,
} from '../src/coingecko-client';
import { SOL_NATIVE_MINT, USDC_MAINNET_MINT } from '../src/token-registry';

describe('coingecko-client', () => {
  beforeEach(() => {
    clearMarketCache();
  });

  it('redacts CoinGecko key patterns and custom secrets from error strings', () => {
    const raw = 'Request failed with key CG-AbCdEf1234567890 and x_cg_pro_api_key=secret_token_xyz';
    const redacted = redactApiKey(raw, 'my-custom-key-999');
    expect(redacted).not.toContain('CG-AbCdEf1234567890');
    expect(redacted).not.toContain('secret_token_xyz');
    expect(redacted).toContain('[REDACTED_COINGECKO_KEY]');

    const customRedacted = redactApiKey('Auth error for my-custom-key-999', 'my-custom-key-999');
    expect(customRedacted).not.toContain('my-custom-key-999');
    expect(customRedacted).toContain('[REDACTED_COINGECKO_KEY]');
  });

  it('routes public, demo, and pro/analyst tiers to the right endpoints and headers', () => {
    const pub = resolveCoinGeckoEndpoint({});
    expect(pub.tier).toBe('public');
    expect(pub.baseUrl).toBe('https://api.coingecko.com/api/v3');
    expect(pub.headers['x-cg-pro-api-key']).toBeUndefined();

    const pro = resolveCoinGeckoEndpoint({ apiKey: 'test-analyst-key', tier: 'pro' });
    expect(pro.tier).toBe('pro');
    expect(pro.baseUrl).toBe('https://pro-api.coingecko.com/api/v3');
    expect(pro.headers['x-cg-pro-api-key']).toBe('test-analyst-key');

    const demo = resolveCoinGeckoEndpoint({ apiKey: 'test-demo-key', tier: 'demo' });
    expect(demo.tier).toBe('demo');
    expect(demo.baseUrl).toBe('https://api.coingecko.com/api/v3');
    expect(demo.headers['x-cg-demo-api-key']).toBe('test-demo-key');
  });

  it('parses valid CoinGecko /coins/markets payloads and skips malformed rows', () => {
    const parsed = parseCoinGeckoMarketsResponse([
      {
        id: 'solana',
        symbol: 'sol',
        current_price: 60.25,
        price_change_percentage_24h_in_currency: 3.1,
        price_change_percentage_7d_in_currency: -5.4,
        market_cap: 30_000_000_000,
        total_volume: 2_500_000_000,
        sparkline_in_7d: { price: [64, 62, 'bad', 60.25] },
      },
      { id: 'broken-zero', symbol: 'zero', current_price: 0 },
      null,
      { id: '', current_price: 10 },
    ]);

    expect(Object.keys(parsed)).toEqual(['solana']);
    expect(parsed.solana.symbol).toBe('SOL');
    expect(parsed.solana.priceUsd).toBe(60.25);
    expect(parsed.solana.change7dPct).toBe(-5.4);
    expect(parsed.solana.sparkline7d).toEqual([64, 62, 60.25]);
  });

  it('returns empty map for non-array market responses', () => {
    expect(parseCoinGeckoMarketsResponse({ status: { error_code: 429 } })).toEqual({});
    expect(parseCoinGeckoMarketsResponse(null)).toEqual({});
  });

  it('normalizes FX rates cleanly and falls back when fields are missing', () => {
    const fallback = { USD: 1, EUR: 0.92, JPY: 155 };
    const normalized = parseCoinGeckoFxResponse(
      { 'usd-coin': { usd: 0.999, eur: 0.92907, jpy: 159.84 } },
      fallback,
    );
    expect(normalized.USD).toBe(1);
    expect(normalized.EUR).toBeCloseTo(0.93, 3);
    expect(normalized.JPY).toBeCloseTo(160, 1);

    expect(parseCoinGeckoFxResponse({}, fallback)).toEqual(fallback);
    expect(parseCoinGeckoFxResponse(null, fallback)).toEqual(fallback);
  });

  it('parses GeckoTerminal Solana /tokens/multi responses including high-precision string reserves', () => {
    const parsed = parseGeckoTerminalMultiResponse({
      data: [
        {
          attributes: {
            address: USDC_MAINNET_MINT,
            symbol: 'USDC',
            price_usd: '0.9998',
            total_reserve_in_usd: '291090247.8079017388993876',
            volume_usd: { h24: '450000000.5' },
          },
        },
        {
          attributes: {
            address: 'invalid-zero',
            symbol: 'BAD',
            price_usd: '0',
          },
        },
      ],
    });

    expect(Object.keys(parsed)).toEqual([USDC_MAINNET_MINT]);
    expect(parsed[USDC_MAINNET_MINT].dexPriceUsd).toBeCloseTo(0.9998, 5);
    expect(parsed[USDC_MAINNET_MINT].totalReserveUsd).toBeGreaterThan(290_000_000);
    expect(parsed[USDC_MAINNET_MINT].volume24hUsd).toBeCloseTo(450_000_000.5, 1);
  });

  it('returns live sourceMode when both CoinGecko and GeckoTerminal succeed and caches results', async () => {
    const cgMarkets = [
      'usd-coin',
      'paypal-usd',
      'usds',
      'ondo-us-dollar-yield',
      'nvidia-xstock',
      'solana',
    ].map((id) => ({
      id,
      symbol: id,
      current_price: id === 'solana' ? 70 : 1,
      price_change_percentage_24h_in_currency: 1.2,
      price_change_percentage_7d_in_currency: 2.5,
      sparkline_in_7d: { price: [1, 1.05, 1.1] },
    }));

    const gtMulti = {
      data: [
        SOL_NATIVE_MINT,
        USDC_MAINNET_MINT,
        '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
        'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
      ].map((mint) => ({
        attributes: {
          address: mint,
          symbol: 'TOK',
          price_usd: mint === SOL_NATIVE_MINT ? '70.1' : '1.001',
          total_reserve_in_usd: '5000000',
        },
      })),
    };

    const mockFetch = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('/coins/markets')) {
        return new Response(JSON.stringify(cgMarkets), { status: 200 });
      }
      if (s.includes('/simple/price')) {
        return new Response(JSON.stringify({ 'usd-coin': { usd: 1, eur: 0.91, jpy: 158 } }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify(gtMulti), { status: 200 });
    });

    const first = await fetchMarketSnapshot({ fetchImpl: mockFetch as unknown as typeof fetch });
    expect(first.sourceMode).toBe('live');
    expect(first.spotById.solana.priceUsd).toBe(70);
    expect(first.fxRates.EUR).toBeCloseTo(0.91, 3);
    expect(mockFetch).toHaveBeenCalledTimes(3);

    // Second call uses cache.
    const second = await fetchMarketSnapshot({ fetchImpl: mockFetch as unknown as typeof fetch });
    expect(second.fetchedAt).toBe(first.fetchedAt);
    expect(mockFetch).toHaveBeenCalledTimes(3);

    // Force refresh refetches.
    await fetchMarketSnapshot({ fetchImpl: mockFetch as unknown as typeof fetch }, { forceRefresh: true });
    expect(mockFetch).toHaveBeenCalledTimes(6);
  });

  it('degrades gracefully to partial-live and snapshot-fallback without leaking API keys', async () => {
    const failingFetch = vi.fn(async () => {
      throw new Error('Upstream rejected CG-SuperSecretKey999999');
    });

    const fallbackSnap = await fetchMarketSnapshot({
      apiKey: 'CG-SuperSecretKey999999',
      tier: 'pro',
      fetchImpl: failingFetch as unknown as typeof fetch,
    });

    expect(fallbackSnap.sourceMode).toBe('snapshot-fallback');
    expect(fallbackSnap.warnings.length).toBeGreaterThan(0);
    expect(fallbackSnap.warnings.join(' ')).not.toContain('CG-SuperSecretKey999999');
    expect(fallbackSnap.spotById.solana.priceUsd).toBeGreaterThan(0);
  });

  it('reports partial-live when CoinGecko succeeds but GeckoTerminal returns HTTP 429', async () => {
    const cgMarkets = [
      'usd-coin',
      'paypal-usd',
      'usds',
      'ondo-us-dollar-yield',
      'nvidia-xstock',
      'solana',
    ].map((id) => ({
      id,
      symbol: id,
      current_price: id === 'solana' ? 62 : 1,
      price_change_percentage_24h_in_currency: 0.5,
      price_change_percentage_7d_in_currency: 1.5,
      sparkline_in_7d: { price: [1, 1.02] },
    }));

    const mockFetch = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('/coins/markets')) {
        return new Response(JSON.stringify(cgMarkets), { status: 200 });
      }
      if (s.includes('/simple/price')) {
        return new Response(JSON.stringify({ 'usd-coin': { usd: 1, eur: 0.92, jpy: 159 } }), {
          status: 200,
        });
      }
      return new Response('Rate limited', { status: 429 });
    });

    const partial = await fetchMarketSnapshot({ fetchImpl: mockFetch as unknown as typeof fetch });
    expect(partial.sourceMode).toBe('partial-live');
    expect(partial.spotById.solana.priceUsd).toBe(62);
    expect(partial.onchainByMint[USDC_MAINNET_MINT].dexPriceUsd).toBeGreaterThan(0);
    expect(partial.warnings.some((w) => w.includes('HTTP 429'))).toBe(true);
  });

  it('falls back to legacy sparkline when CoinGecko returns an empty sparkline array', async () => {
    const mockFetch = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('/coins/markets')) {
        return new Response(
          JSON.stringify([
            {
              id: 'solana',
              symbol: 'sol',
              current_price: 68,
              price_change_percentage_7d_in_currency: 4,
              sparkline_in_7d: { price: [] },
            },
          ]),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 200 });
    });

    const snap = await fetchMarketSnapshot({ fetchImpl: mockFetch as unknown as typeof fetch });
    expect(snap.spotById.solana.priceUsd).toBe(68);
    expect(snap.spotById.solana.sparkline7d.length).toBeGreaterThan(5);
  });
});
