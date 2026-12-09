import {
  TOKEN_BY_COINGECKO_ID,
  TOKEN_BY_MINT,
  TRACKED_TOKENS,
  createFallbackMarketSnapshot,
} from './token-registry';
import type {
  CoinGeckoMarketQuote,
  DataSourceMode,
  FxRates,
  GeckoTerminalTokenQuote,
  MarketSnapshot,
} from './types';

export interface CoinGeckoClientConfig {
  apiKey?: string;
  tier?: 'public' | 'demo' | 'pro';
  coingeckoBaseUrl?: string;
  geckoTerminalBaseUrl?: string;
  fetchImpl?: typeof fetch;
  cacheTtlMs?: number;
}

const PUBLIC_CG_BASE = 'https://api.coingecko.com/api/v3';
const PRO_CG_BASE = 'https://pro-api.coingecko.com/api/v3';
const GECKOTERMINAL_BASE = 'https://api.geckoterminal.com/api/v2';

/**
 * Redacts API keys from any log, status, or error string so secrets never leak to UI or logs.
 */
export function redactApiKey(text: string, apiKey?: string): string {
  let sanitized = text
    .replace(/CG-[A-Za-z0-9_-]{8,}/g, '[REDACTED_COINGECKO_KEY]')
    .replace(/(x_cg_(?:pro|demo)_api_key=)[^&\s]+/gi, '$1[REDACTED]');

  const trimmed = apiKey?.trim();
  if (trimmed && trimmed.length >= 6) {
    sanitized = sanitized.split(trimmed).join('[REDACTED_COINGECKO_KEY]');
  }
  return sanitized;
}

export function resolveCoinGeckoEndpoint(config: CoinGeckoClientConfig): {
  baseUrl: string;
  headers: Record<string, string>;
  tier: 'public' | 'demo' | 'pro';
} {
  const apiKey = config.apiKey?.trim();
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (!apiKey) {
    return {
      baseUrl: config.coingeckoBaseUrl ?? PUBLIC_CG_BASE,
      headers,
      tier: 'public',
    };
  }

  const tier: 'demo' | 'pro' = config.tier === 'demo' ? 'demo' : 'pro';
  if (tier === 'pro') {
    headers['x-cg-pro-api-key'] = apiKey;
    return {
      baseUrl: config.coingeckoBaseUrl ?? PRO_CG_BASE,
      headers,
      tier: 'pro',
    };
  }

  headers['x-cg-demo-api-key'] = apiKey;
  return {
    baseUrl: config.coingeckoBaseUrl ?? PUBLIC_CG_BASE,
    headers,
    tier: 'demo',
  };
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/**
 * Parses a CoinGecko `/coins/markets?sparkline=true&price_change_percentage=24h,7d` payload.
 */
export function parseCoinGeckoMarketsResponse(
  payload: unknown,
): Record<string, CoinGeckoMarketQuote> {
  if (!Array.isArray(payload)) {
    return {};
  }

  const out: Record<string, CoinGeckoMarketQuote> = {};
  for (const item of payload) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const priceUsd = toFiniteNumber(row.current_price, NaN);
    if (!id || !Number.isFinite(priceUsd) || priceUsd <= 0) continue;

    const sparkContainer =
      row.sparkline_in_7d && typeof row.sparkline_in_7d === 'object'
        ? (row.sparkline_in_7d as Record<string, unknown>)
        : null;
    const rawSpark = Array.isArray(sparkContainer?.price) ? sparkContainer.price : [];
    const sparkline7d = rawSpark
      .map((p) => toFiniteNumber(p, NaN))
      .filter((p) => Number.isFinite(p) && p > 0);

    const tracked = TOKEN_BY_COINGECKO_ID[id];
    const symbol = tracked?.symbol ?? (typeof row.symbol === 'string' ? row.symbol.toUpperCase() : id.toUpperCase());

    const change24hPct = toFiniteNumber(
      row.price_change_percentage_24h_in_currency ?? row.price_change_percentage_24h,
      0,
    );
    const change7dPct = toFiniteNumber(
      row.price_change_percentage_7d_in_currency ?? row.price_change_percentage_7d,
      0,
    );

    const marketCapRaw = toFiniteNumber(row.market_cap, NaN);
    const volumeRaw = toFiniteNumber(row.total_volume, NaN);

    out[id] = {
      coingeckoId: id,
      symbol,
      priceUsd,
      change24hPct,
      change7dPct,
      marketCapUsd: Number.isFinite(marketCapRaw) ? marketCapRaw : null,
      volume24hUsd: Number.isFinite(volumeRaw) ? volumeRaw : null,
      sparkline7d,
    };
  }

  return out;
}

/**
 * Parses CoinGecko `/simple/price?ids=usd-coin&vs_currencies=usd,eur,jpy` into USD-normalized FX multipliers.
 */
export function parseCoinGeckoFxResponse(payload: unknown, fallback: FxRates): FxRates {
  if (!payload || typeof payload !== 'object') {
    return { ...fallback };
  }

  const root = payload as Record<string, unknown>;
  const anchor = root['usd-coin'] ?? root.tether ?? root.usds;
  if (!anchor || typeof anchor !== 'object') {
    return { ...fallback };
  }

  const map = anchor as Record<string, unknown>;
  const usd = toFiniteNumber(map.usd, 1);
  const eur = toFiniteNumber(map.eur, NaN);
  const jpy = toFiniteNumber(map.jpy, NaN);
  const norm = usd > 0 ? usd : 1;

  return {
    USD: 1,
    EUR: Number.isFinite(eur) && eur > 0 ? eur / norm : fallback.EUR,
    JPY: Number.isFinite(jpy) && jpy > 0 ? jpy / norm : fallback.JPY,
  };
}

/**
 * Parses GeckoTerminal `/networks/solana/tokens/multi/{addresses}` response.
 */
export function parseGeckoTerminalMultiResponse(
  payload: unknown,
): Record<string, GeckoTerminalTokenQuote> {
  if (!payload || typeof payload !== 'object') {
    return {};
  }

  const data = (payload as Record<string, unknown>).data;
  if (!Array.isArray(data)) {
    return {};
  }

  const out: Record<string, GeckoTerminalTokenQuote> = {};
  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue;
    const attrs = (entry as Record<string, unknown>).attributes;
    if (!attrs || typeof attrs !== 'object') continue;
    const a = attrs as Record<string, unknown>;

    const mint = typeof a.address === 'string' ? a.address.trim() : '';
    const dexPriceUsd = toFiniteNumber(a.price_usd, NaN);
    if (!mint || !Number.isFinite(dexPriceUsd) || dexPriceUsd <= 0) continue;

    const totalReserveUsd = Math.max(0, toFiniteNumber(a.total_reserve_in_usd, 0));
    const volObj =
      a.volume_usd && typeof a.volume_usd === 'object'
        ? (a.volume_usd as Record<string, unknown>)
        : null;
    const vol24 = toFiniteNumber(volObj?.h24, NaN);
    const tracked = TOKEN_BY_MINT[mint];

    out[mint] = {
      mint,
      symbol: tracked?.symbol ?? (typeof a.symbol === 'string' ? a.symbol : mint.slice(0, 6)),
      dexPriceUsd,
      totalReserveUsd,
      volume24hUsd: Number.isFinite(vol24) ? vol24 : null,
    };
  }

  return out;
}

interface CacheEntry {
  key: string;
  expiresAt: number;
  snapshot: MarketSnapshot;
}

const STORAGE_CACHE_KEY = 'pocketpulse:market-snapshot:v1';
let cachedSnapshot: CacheEntry | null = null;

function readBrowserCache(key: string): MarketSnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (parsed && parsed.key === key && typeof parsed.expiresAt === 'number' && Date.now() < parsed.expiresAt && parsed.snapshot?.sourceMode === 'live') {
      return parsed.snapshot;
    }
    return null;
  } catch {
    return null;
  }
}

function writeBrowserCache(entry: CacheEntry): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (entry.snapshot.sourceMode !== 'live') return;
    window.localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota / private mode restrictions.
  }
}

export function clearMarketCache(): void {
  cachedSnapshot = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_CACHE_KEY);
    }
  } catch {
    // Ignore storage restrictions.
  }
}

/**
 * Fetches a unified MarketSnapshot using 3 compact, rate-limit-friendly batched requests:
 * 1) CoinGecko `/coins/markets` (all 13 tracked assets + 7d sparklines)
 * 2) CoinGecko `/simple/price` (USD/EUR/JPY FX multipliers)
 * 3) GeckoTerminal `/networks/solana/tokens/multi/...` (onchain Solana DEX prices & liquidity reserves)
 *
 * Gracefully merges any partial failure with the verified fallback snapshot so consumers never see broken screens.
 */
export async function fetchMarketSnapshot(
  config: CoinGeckoClientConfig = {},
  options: { forceRefresh?: boolean } = {},
): Promise<MarketSnapshot> {
  const fetchFn = config.fetchImpl ?? globalThis.fetch;
  const endpoint = resolveCoinGeckoEndpoint(config);
  const gtBase = config.geckoTerminalBaseUrl ?? GECKOTERMINAL_BASE;
  const ttlMs = config.cacheTtlMs ?? 120_000;
  const cacheKey = `${endpoint.tier}:${endpoint.baseUrl}:${gtBase}`;

  if (!options.forceRefresh) {
    if (cachedSnapshot && cachedSnapshot.key === cacheKey && Date.now() < cachedSnapshot.expiresAt) {
      return cachedSnapshot.snapshot;
    }
    const persisted = readBrowserCache(cacheKey);
    if (persisted) {
      cachedSnapshot = { key: cacheKey, expiresAt: Date.now() + ttlMs, snapshot: persisted };
      return persisted;
    }
  }

  const fallback = createFallbackMarketSnapshot();
  const warnings: string[] = [];

  const cgIds = TRACKED_TOKENS.map((t) => t.coingeckoId).join(',');
  const solanaMints = TRACKED_TOKENS.map((t) => t.mint).join(',');

  const marketsUrl =
    `${endpoint.baseUrl}/coins/markets?vs_currency=usd&ids=${cgIds}` +
    `&sparkline=true&price_change_percentage=24h,7d`;
  const fxUrl = `${endpoint.baseUrl}/simple/price?ids=usd-coin&vs_currencies=usd,eur,jpy`;
  const gtUrl = `${gtBase}/networks/solana/tokens/multi/${solanaMints}`;

  const fetchJson = async (url: string, headers: Record<string, string>): Promise<unknown> => {
    const res = await fetchFn(url, { headers });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return res.json();
  };

  // On public tier in browsers, stagger the two same-host CoinGecko calls slightly
  // to avoid burst 429s while keeping GeckoTerminal running concurrently.
  const staggerMs = endpoint.tier === 'public' && !config.fetchImpl ? 300 : 0;
  const fetchFxStaggered = async (): Promise<unknown> => {
    if (staggerMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, staggerMs));
    }
    return fetchJson(fxUrl, endpoint.headers);
  };

  const [marketsResult, fxResult, gtResult] = await Promise.allSettled([
    fetchJson(marketsUrl, endpoint.headers),
    fetchFxStaggered(),
    fetchJson(gtUrl, { Accept: 'application/json' }),
  ]);

  let liveSpotCount = 0;
  const spotById: Record<string, CoinGeckoMarketQuote> = { ...fallback.spotById };
  if (marketsResult.status === 'fulfilled') {
    const parsed = parseCoinGeckoMarketsResponse(marketsResult.value);
    const keys = Object.keys(parsed);
    liveSpotCount = keys.length;
    for (const key of keys) {
      const incoming = parsed[key];
      spotById[key] = {
        ...incoming,
        sparkline7d:
          incoming.sparkline7d.length >= 2
            ? incoming.sparkline7d
            : fallback.spotById[key]?.sparkline7d ?? [],
      };
    }
    if (liveSpotCount === 0) {
      warnings.push('CoinGecko market feed returned an empty payload; using reference prices.');
    }
  } else {
    warnings.push(
      `CoinGecko spot prices temporarily unavailable (${redactApiKey(String(marketsResult.reason), config.apiKey)}); showing cached reference prices.`,
    );
  }

  let fxRates: FxRates = { ...fallback.fxRates };
  if (fxResult.status === 'fulfilled') {
    fxRates = parseCoinGeckoFxResponse(fxResult.value, fallback.fxRates);
  } else {
    warnings.push(
      `Live EUR/JPY conversion rates unavailable (${redactApiKey(String(fxResult.reason), config.apiKey)}); using recent FX rates.`,
    );
  }

  let liveOnchainCount = 0;
  const onchainByMint: Record<string, GeckoTerminalTokenQuote> = { ...fallback.onchainByMint };
  if (gtResult.status === 'fulfilled') {
    const parsed = parseGeckoTerminalMultiResponse(gtResult.value);
    const keys = Object.keys(parsed);
    liveOnchainCount = keys.length;
    for (const key of keys) {
      onchainByMint[key] = parsed[key];
    }
    if (liveOnchainCount === 0) {
      warnings.push('GeckoTerminal Solana DEX feed returned no tokens; showing reference pool rates.');
    }
  } else {
    warnings.push(
      `Solana onchain pool rates temporarily unavailable (${redactApiKey(String(gtResult.reason), config.apiKey)}); showing cached DEX rates.`,
    );
  }

  let sourceMode: DataSourceMode = 'snapshot-fallback';
  if (liveSpotCount >= 6 && liveOnchainCount >= 4) {
    sourceMode = 'live';
  } else if (liveSpotCount > 0 || liveOnchainCount > 0) {
    sourceMode = 'partial-live';
  }

  const snapshot: MarketSnapshot = {
    fetchedAt: new Date().toISOString(),
    sourceMode,
    coingeckoTier: endpoint.tier,
    fxRates,
    spotById,
    onchainByMint,
    warnings,
  };

  cachedSnapshot = {
    key: cacheKey,
    expiresAt: Date.now() + ttlMs,
    snapshot,
  };
  writeBrowserCache(cachedSnapshot);

  return snapshot;
}
