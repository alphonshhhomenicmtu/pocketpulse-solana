import { useMemo, useState } from 'react';
import { CheckCircle2, Info, Sparkles } from 'lucide-react';
import {
  buildRwaFairValueList,
  filterRwaItems,
  summarizeRwaMarket,
  type RwaFilterTab,
} from '../../src/rwa-explorer';
import { formatFiat } from '../../src/digest-engine';
import type { DisplayCurrency, MarketSnapshot } from '../../src/types';
import { formatAvatarSymbol, formatCompactUsd, formatUnitPriceUsd } from '../format';
import { Sparkline } from './Sparkline';

interface RwaExplorerViewProps {
  snapshot: MarketSnapshot;
  currency: DisplayCurrency;
}

const ORDER_PRESETS = [100, 500, 1000, 5000] as const;

const FILTER_TABS: Array<{ id: RwaFilterTab; label: string }> = [
  { id: 'all', label: 'All Assets' },
  { id: 'digital-dollar', label: 'Digital Dollars' },
  { id: 'tokenized-stock', label: 'Tokenized Stocks' },
  { id: 'gold-treasury', label: 'Gold & Treasuries' },
  { id: 'staked-sol', label: 'Staked SOL' },
];

export function RwaExplorerView({ snapshot, currency }: RwaExplorerViewProps) {
  const [filter, setFilter] = useState<RwaFilterTab>('all');
  const [orderSizeUsd, setOrderSizeUsd] = useState<number>(1000);

  const allItems = useMemo(
    () => buildRwaFairValueList(snapshot, orderSizeUsd),
    [snapshot, orderSizeUsd],
  );

  const visibleItems = useMemo(() => filterRwaItems(allItems, filter), [allItems, filter]);
  const summary = useMemo(() => summarizeRwaMarket(allItems), [allItems]);
  const fxRate = snapshot.fxRates[currency] ?? 1;

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">Tokenized Asset &amp; Dollar Fair-Value Checker</h1>
          <p className="section-subtitle">
            Before you buy tokenized stocks, gold, Treasury savings, or digital dollars on Solana, check whether the onchain pool price matches global CoinGecko spot.
          </p>
        </div>
      </div>

      <div className="kpi-strip">
        <div className="kpi-mini-card">
          <div className="kpi-mini-label">Fair Price Right Now</div>
          <div className="kpi-mini-value" style={{ color: 'var(--emerald)' }}>
            {summary.fairCount} / {allItems.length}
          </div>
          <div className="kpi-mini-sub">Within ±0.25% of CoinGecko global spot</div>
        </div>

        <div className="kpi-mini-card">
          <div className="kpi-mini-label">Paying Extra on Solana</div>
          <div className="kpi-mini-value" style={{ color: 'var(--amber)' }}>
            {summary.premiumCount}
          </div>
          <div className="kpi-mini-sub">
            {summary.widestPremium
              ? `Highest markup: ${summary.widestPremium.symbol} (+${summary.widestPremium.spreadPct.toFixed(2)}%)`
              : 'No markups above +0.25% right now'}
          </div>
        </div>

        <div className="kpi-mini-card">
          <div className="kpi-mini-label">Trading at a Discount</div>
          <div className="kpi-mini-value" style={{ color: 'var(--blue)' }}>
            {summary.discountCount}
          </div>
          <div className="kpi-mini-sub">
            {summary.bestDiscount
              ? `Best discount: ${summary.bestDiscount.symbol} (${summary.bestDiscount.spreadPct.toFixed(2)}%)`
              : 'No discounts below -0.25% right now'}
          </div>
        </div>
      </div>

      <div className="rwa-toolbar">
        <div className="persona-pills" role="tablist" aria-label="Filter tokenized asset categories">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              className={`persona-pill ${filter === tab.id ? 'active' : ''}`}
              onClick={() => setFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="order-sim-box">
          <span className="order-sim-label">Check buy size:</span>
          {ORDER_PRESETS.map((size) => (
            <button
              key={size}
              type="button"
              className={`order-preset-btn ${orderSizeUsd === size ? 'active' : ''}`}
              onClick={() => setOrderSizeUsd(size)}
            >
              ${size.toLocaleString('en-US')}
            </button>
          ))}
        </div>
      </div>

      <div className="rwa-grid">
        {visibleItems.map((item) => {
          const orderDeltaDisplay = item.orderCostDeltaUsd * fxRate;
          const absDeltaDisplay = formatFiat(Math.abs(orderDeltaDisplay), currency);
          const orderSizeDisplay = formatFiat(orderSizeUsd * fxRate, currency);

          return (
            <article key={item.mint} className="rwa-card">
              <div className="rwa-card-head">
                <div className="asset-cell">
                  <div
                    className="asset-avatar"
                    style={{
                      background: item.accentColor,
                      fontSize: formatAvatarSymbol(item.symbol).length >= 5 ? 9.5 : 11.5,
                    }}
                  >
                    {formatAvatarSymbol(item.symbol)}
                  </div>
                  <div>
                    <div className="asset-name">
                      {item.name} <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>({item.symbol})</span>
                    </div>
                    <div className="asset-sub">{item.plainLabel}</div>
                  </div>
                </div>
                <span className={`fv-badge ${item.badgeKind}`}>{item.badgeText}</span>
              </div>

              <div className="rwa-price-compare">
                <div>
                  <div className="price-col-label">Global Reference (CoinGecko)</div>
                  <div className="price-col-val">{formatUnitPriceUsd(item.referencePriceUsd)}</div>
                </div>
                <div>
                  <div className="price-col-label">Solana DEX Pool (GeckoTerminal)</div>
                  <div className="price-col-val">{formatUnitPriceUsd(item.onchainPriceUsd)}</div>
                </div>
                <div>
                  <Sparkline
                    points={item.sparkline7d}
                    width={86}
                    height={28}
                    positive={item.change7dPct >= 0}
                    label={`${item.symbol} 7-day trend`}
                  />
                </div>
              </div>

              <div
                style={{
                  background:
                    item.badgeKind === 'fair'
                      ? 'var(--emerald-bg)'
                      : item.badgeKind === 'premium'
                        ? 'var(--amber-bg)'
                        : 'var(--blue-bg)',
                  borderRadius: 12,
                  padding: '10px 13px',
                  fontSize: 13.5,
                  color: 'var(--ink)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                {item.badgeKind === 'fair' ? (
                  <CheckCircle2 size={16} color="#059669" style={{ flexShrink: 0 }} />
                ) : item.badgeKind === 'discount' ? (
                  <Sparkles size={16} color="#0284c7" style={{ flexShrink: 0 }} />
                ) : (
                  <Info size={16} color="#b45309" style={{ flexShrink: 0 }} />
                )}
                <span>
                  {item.badgeKind === 'fair'
                    ? `On a ${orderSizeDisplay} buy, price difference is tiny (${absDeltaDisplay}).`
                    : item.badgeKind === 'premium'
                      ? `On a ${orderSizeDisplay} buy, you would pay about ${absDeltaDisplay} extra on Solana pools.`
                      : `On a ${orderSizeDisplay} buy, Solana pools are about ${absDeltaDisplay} cheaper than global spot.`}
                </span>
              </div>

              <p className="rwa-explanation">{item.plainExplanation}</p>

              {item.cautionNote && (
                <div
                  style={{
                    background: 'var(--amber-bg)',
                    borderRadius: 10,
                    padding: '8px 11px',
                    fontSize: 12,
                    color: '#92400e',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 6,
                    marginBottom: 10,
                  }}
                >
                  <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{item.cautionNote}</span>
                </div>
              )}

              <div className="rwa-card-foot">
                <span className={`liq-pill ${item.liquidityRating}`}>{item.liquidityLabel}</span>
                <span>Solana pool depth: {formatCompactUsd(item.poolReserveUsd)}</span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
