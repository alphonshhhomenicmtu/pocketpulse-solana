import { useState, type FormEvent } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { formatFiat, formatSignedFiat, formatSignedPct } from '../../src/digest-engine';
import { DEMO_WALLETS } from '../../src/token-registry';
import { isValidSolanaAddress, shortenAddress } from '../../src/solana-client';
import type { DataSourceMode, DemoWalletProfile, WeeklyWalletDigest } from '../../src/types';
import { formatAvatarSymbol, formatTokenQty, formatUnitPriceUsd } from '../format';
import { ShareCardModal } from './ShareCardModal';
import { Sparkline } from './Sparkline';

interface DigestViewProps {
  digest: WeeklyWalletDigest;
  sourceMode: DataSourceMode;
  activePersonaId: DemoWalletProfile['id'] | 'custom' | 'connected';
  onSelectDemoPersona: (id: DemoWalletProfile['id']) => void;
  onLookupAddress: (address: string) => Promise<void>;
  onConnectWallet: (kind: 'phantom' | 'solflare') => void;
  isLookingUpWallet: boolean;
  walletLookupError: string | null;
  walletSlot: number | null;
  onRefreshPrices: () => void;
  isRefreshing: boolean;
}

export function DigestView({
  digest,
  sourceMode,
  activePersonaId,
  onSelectDemoPersona,
  onLookupAddress,
  onConnectWallet,
  isLookingUpWallet,
  walletLookupError,
  walletSlot,
  onRefreshPrices,
  isRefreshing,
}: DigestViewProps) {
  const [addressInput, setAddressInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);

  const handleSubmitAddress = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = addressInput.trim();
    if (!isValidSolanaAddress(cleaned)) {
      setInputError('That does not look like a Solana address. Paste a 32-44 character Base58 address.');
      return;
    }
    setInputError(null);
    await onLookupAddress(cleaned);
  };

  const deltaTone =
    Math.abs(digest.weeklyDeltaPct) < 0.35 ? 'flat' : digest.weeklyDeltaUsd > 0 ? 'up' : 'down';

  const ringRadius = 35;
  const circumference = 2 * Math.PI * ringRadius;
  const ringOffset = circumference * (1 - digest.health.score / 100);
  const ringColor =
    digest.health.band === 'strong'
      ? '#059669'
      : digest.health.band === 'moderate'
        ? '#d97706'
        : '#dc2626';

  const moderateShare = Math.max(
    0,
    100 - digest.health.steadySharePct - digest.health.volatileSharePct,
  );

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">Your Weekly Wallet Story</h1>
          <p className="section-subtitle">
            Plain-English Solana balance recap with live 7-day CoinGecko trends: zero charts you need a degree to read.
          </p>
        </div>
        <div className="story-actions no-print">
          <button type="button" className="secondary-btn" onClick={onRefreshPrices} disabled={isRefreshing}>
            <RefreshCw size={14} className={isRefreshing ? 'spin' : ''} />
            {isRefreshing ? 'Updating...' : 'Refresh Prices'}
          </button>
          <button type="button" className="primary-btn" onClick={() => setShowShareModal(true)}>
            <Share2 size={14} />
            Share / Print Card
          </button>
        </div>
      </div>

      <div className="wallet-bar no-print">
        <div className="persona-pills" role="group" aria-label="Try live sample wallets">
          {DEMO_WALLETS.map((profile) => (
            <button
              key={profile.id}
              type="button"
              className={`persona-pill ${activePersonaId === profile.id ? 'active' : ''}`}
              onClick={() => {
                setInputError(null);
                onSelectDemoPersona(profile.id);
              }}
            >
              <Sparkles size={13} />
              {profile.label}
            </button>
          ))}
          <button
            type="button"
            className="persona-pill"
            onClick={() => onConnectWallet('solflare')}
            title="Connect Solflare browser wallet"
          >
            <Wallet size={13} />
            Solflare
          </button>
        </div>

        <form className="address-lookup-form" onSubmit={handleSubmitAddress}>
          <input
            type="text"
            className="text-input mono"
            placeholder="Paste any Solana mainnet address..."
            value={addressInput}
            onChange={(e) => {
              setAddressInput(e.target.value);
              if (inputError) setInputError(null);
            }}
            aria-label="Solana wallet address"
          />
          <button type="submit" className="primary-btn" disabled={isLookingUpWallet}>
            <Search size={14} />
            {isLookingUpWallet ? 'Reading...' : 'Check'}
          </button>
        </form>
      </div>

      {(inputError || walletLookupError) && (
        <div className="notice-banner error" role="alert">
          <span>{inputError ?? walletLookupError}</span>
        </div>
      )}

      <div className="digest-hero-grid">
        <div className="card">
          <div className="story-card-top">
            <div>
              <span className="kicker">
                {digest.walletLabel} ·{' '}
                {activePersonaId === 'custom' || activePersonaId === 'connected'
                  ? `Mainnet ${shortenAddress(digest.walletAddress)}${walletSlot ? ` (slot ${walletSlot.toLocaleString('en-US')})` : ''}`
                  : sourceMode === 'live'
                    ? 'Live CoinGecko Pricing'
                    : sourceMode === 'partial-live'
                      ? 'Partial Live + Cached Reference'
                      : 'Cached Reference Pricing'}
              </span>
              <div className="balance-row">
                <span className="balance-big">
                  {formatFiat(digest.totalValueDisplay, digest.currency)}
                </span>
                <span className={`delta-pill ${deltaTone}`}>
                  {deltaTone === 'up' && <ArrowUpRight size={15} />}
                  {deltaTone === 'down' && <ArrowDownRight size={15} />}
                  {formatSignedFiat(digest.weeklyDeltaDisplay, digest.currency)} ({formatSignedPct(digest.weeklyDeltaPct)}) this week
                </span>
              </div>
            </div>
          </div>

          <h2 className="story-headline">{digest.headline}</h2>

          <div className="story-body">
            {digest.storyParagraphs.map((paragraph, idx) => (
              <p key={idx}>{paragraph}</p>
            ))}
          </div>
        </div>

        <div className="card health-card">
          <div>
            <span className="kicker">Wallet Concentration &amp; Balance</span>
            <div className="health-top" style={{ marginTop: 12 }}>
              <div className="health-ring-wrap">
                <svg width={86} height={86} viewBox="0 0 86 86" aria-label={`Health score ${digest.health.score} out of 100`}>
                  <circle cx={43} cy={43} r={ringRadius} fill="none" stroke="#e2e8f0" strokeWidth={8} />
                  <circle
                    cx={43}
                    cy={43}
                    r={ringRadius}
                    fill="none"
                    stroke={ringColor}
                    strokeWidth={8}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={ringOffset}
                    transform="rotate(-90 43 43)"
                  />
                </svg>
                <div className="health-ring-center">
                  <span className="health-score-num">{digest.health.score}</span>
                  <span className="health-score-max">/100</span>
                </div>
              </div>

              <div>
                <div className={`health-badge ${digest.health.band}`}>
                  <ShieldCheck size={13} />
                  {digest.health.label}
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                  Largest position:{' '}
                  <strong style={{ color: 'var(--ink)' }}>
                    {digest.health.largestHoldingSymbol
                      ? `${digest.health.largestHoldingSymbol} (${Math.round(digest.health.largestHoldingSharePct)}%)`
                      : 'None'}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          <div className="health-tip-box">{digest.health.headlineTip}</div>

          <div className="mix-bars">
            <div className="mix-track" aria-label="Wallet stability mix">
              <div
                style={{ width: `${Math.min(100, digest.health.steadySharePct)}%`, background: '#059669' }}
                title="Steady digital dollars & Treasuries"
              />
              <div
                style={{ width: `${Math.min(100, moderateShare)}%`, background: '#0284c7' }}
                title="Staked SOL, stocks & gold"
              />
              <div
                style={{ width: `${Math.min(100, digest.health.volatileSharePct)}%`, background: '#ea580c' }}
                title="High-swing tokens"
              />
            </div>
            <div className="mix-legend">
              <span style={{ color: '#059669' }}>Steady {Math.round(digest.health.steadySharePct)}%</span>
              <span style={{ color: '#0284c7' }}>Core &amp; RWA {Math.round(moderateShare)}%</span>
              <span style={{ color: '#ea580c' }}>High-Swing {Math.round(digest.health.volatileSharePct)}%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="movers-grid">
        <div className="mover-card">
          <div>
            <div className="mover-label">Brightest Spot This Week</div>
            {digest.biggestWinner ? (
              <>
                <div className="mover-title">
                  {digest.biggestWinner.name} ({digest.biggestWinner.symbol})
                </div>
                <div className="mover-desc">
                  Added{' '}
                  <span className="text-up">
                    {formatFiat(digest.biggestWinner.weeklyDeltaDisplay, digest.currency)} (
                    {formatSignedPct(digest.biggestWinner.change7dPct)})
                  </span>{' '}
                  to your balance over 7 days.
                </div>
              </>
            ) : (
              <>
                <div className="mover-title">Steady Dollars Held Firm</div>
                <div className="mover-desc">
                  No major gainers this week; steady digital dollars cushioned market swings.
                </div>
              </>
            )}
          </div>
          <TrendingUp size={26} color="#059669" />
        </div>

        <div className="mover-card">
          <div>
            <div className="mover-label">Biggest Pullback This Week</div>
            {digest.biggestLoser ? (
              <>
                <div className="mover-title">
                  {digest.biggestLoser.name} ({digest.biggestLoser.symbol})
                </div>
                <div className="mover-desc">
                  Dipped{' '}
                  <span className="text-down">
                    {formatFiat(Math.abs(digest.biggestLoser.weeklyDeltaDisplay), digest.currency)} (
                    {formatSignedPct(digest.biggestLoser.change7dPct)})
                  </span>{' '}
                  over the past 7 days.
                </div>
              </>
            ) : (
              <>
                <div className="mover-title">Zero Notable Drops</div>
                <div className="mover-desc">Nothing in this wallet slipped meaningfully this week.</div>
              </>
            )}
          </div>
          <TrendingDown size={26} color={digest.biggestLoser ? '#dc2626' : '#64748b'} />
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>What You Hold</h3>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-muted)' }}>
              Every token translated into everyday categories with live 7-day CoinGecko price sparklines.
            </p>
          </div>
          <span style={{ fontSize: 12.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
            {digest.holdings.length} tracked {digest.holdings.length === 1 ? 'asset' : 'assets'}
          </span>
        </div>

        {digest.holdings.length === 0 ? (
          <div style={{ padding: '26px 12px', textAlign: 'center', color: 'var(--ink-muted)' }}>
            No tracked balances found for this wallet. Pick a sample wallet above to preview a full weekly digest.
          </div>
        ) : (
          <div className="holdings-table-wrap">
            <table className="holdings-table">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Type</th>
                  <th className="num">Amount</th>
                  <th className="num">Value ({digest.currency})</th>
                  <th>Wallet Share</th>
                  <th>7-Day Trend</th>
                  <th className="num">7-Day Change</th>
                </tr>
              </thead>
              <tbody>
                {digest.holdings.map((row) => {
                  const isUp = row.change7dPct >= 0;
                  return (
                    <tr key={row.mint}>
                      <td>
                        <div className="asset-cell">
                          <div
                            className="asset-avatar"
                            style={{
                              background: row.accentColor,
                              fontSize: formatAvatarSymbol(row.symbol).length >= 5 ? 9.5 : 11.5,
                            }}
                          >
                            {formatAvatarSymbol(row.symbol)}
                          </div>
                          <div>
                            <div className="asset-name">{row.name}</div>
                            <div className="asset-sub">
                              {row.symbol} · {formatUnitPriceUsd(row.priceUsd)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="category-chip">{row.plainLabel}</span>
                      </td>
                      <td className="num mono-num">{formatTokenQty(row.amount, row.symbol)}</td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {formatFiat(row.valueDisplay, digest.currency)}
                      </td>
                      <td>
                        <div className="share-bar-bg">
                          <div
                            className="share-bar-fill"
                            style={{ width: `${Math.max(4, Math.min(100, row.sharePct))}%`, background: row.accentColor }}
                          />
                        </div>
                        <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)', fontWeight: 600 }}>
                          {row.sharePct.toFixed(1)}%
                        </span>
                      </td>
                      <td>
                        <Sparkline
                          points={row.sparkline7d}
                          positive={isUp}
                          label={`${row.symbol} 7-day price sparkline`}
                        />
                      </td>
                      <td className="num">
                        <div className={row.weeklyDeltaUsd > 0.05 ? 'text-up' : row.weeklyDeltaUsd < -0.05 ? 'text-down' : 'text-flat'}>
                          {formatSignedFiat(row.weeklyDeltaDisplay, digest.currency)}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                          {formatSignedPct(row.change7dPct)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showShareModal && (
        <ShareCardModal digest={digest} onClose={() => setShowShareModal(false)} />
      )}
    </section>
  );
}
