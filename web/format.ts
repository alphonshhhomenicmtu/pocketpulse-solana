import type { DisplayCurrency } from '../src/types';

export function formatTokenQty(amount: number, symbol: string): string {
  if (!Number.isFinite(amount) || amount === 0) return '0';
  const upper = symbol.toUpperCase();
  if (upper === 'BONK') {
    if (amount >= 1_000_000_000) {
      return `${(amount / 1_000_000_000).toFixed(2)}B`;
    }
    if (amount >= 1_000_000) {
      return `${(amount / 1_000_000).toFixed(1)}M`;
    }
    return Math.round(amount).toLocaleString('en-US');
  }
  if (amount >= 1000) {
    return amount.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  if (amount >= 1) {
    return amount.toLocaleString('en-US', { maximumFractionDigits: 3 });
  }
  return amount.toLocaleString('en-US', { maximumFractionDigits: 5 });
}

export function formatUnitPriceUsd(priceUsd: number): string {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) return '$0.00';
  if (priceUsd < 0.001) {
    return `$${priceUsd.toFixed(7)}`;
  }
  if (priceUsd < 10) {
    return `$${priceUsd.toFixed(4)}`;
  }
  return `$${priceUsd.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCompactUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount.toFixed(0)}`;
}

export function formatCurrencySymbol(currency: DisplayCurrency): string {
  if (currency === 'EUR') return '€';
  if (currency === 'JPY') return '¥';
  return '$';
}

export function formatAvatarSymbol(symbol: string): string {
  const map: Record<string, string> = {
    jitoSOL: 'JITO',
    XAUt0: 'XAUT',
    PYUSD: 'PYUSD',
    NVDAx: 'NVDA',
    GLDx: 'GLDx',
  };
  return map[symbol] ?? symbol.slice(0, 5);
}

export function formatRelativeTime(isoTimestamp: string): string {
  const ts = Date.parse(isoTimestamp);
  if (!Number.isFinite(ts)) return 'just now';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.round(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return `${hrs}h ago`;
}
