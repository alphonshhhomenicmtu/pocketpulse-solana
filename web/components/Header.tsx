import { Activity, BookOpen, CreditCard, Scale, Settings2, Wallet } from 'lucide-react';
import { shortenAddress } from '../../src/solana-client';
import type { DataSourceMode, DisplayCurrency } from '../../src/types';

export type ActiveTab = 'digest' | 'rwa' | 'checkout';

interface HeaderProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  currency: DisplayCurrency;
  onSelectCurrency: (currency: DisplayCurrency) => void;
  sourceMode: DataSourceMode;
  coingeckoTier: 'public' | 'demo' | 'pro';
  onOpenSettings: () => void;
  connectedAddress: string | null;
  connectedWalletKind: 'phantom' | 'solflare' | null;
  onConnectWallet: (kind: 'phantom' | 'solflare') => void;
  onDisconnectWallet: () => void;
}

export function Header({
  activeTab,
  onSelectTab,
  currency,
  onSelectCurrency,
  sourceMode,
  coingeckoTier,
  onOpenSettings,
  connectedAddress,
  connectedWalletKind,
  onConnectWallet,
  onDisconnectWallet,
}: HeaderProps) {
  const statusDotClass =
    sourceMode === 'live' ? 'live' : sourceMode === 'partial-live' ? 'partial' : 'fallback';
  const statusLabel =
    sourceMode === 'live'
      ? coingeckoTier === 'pro'
        ? 'Analyst Live'
        : 'Live Data'
      : sourceMode === 'partial-live'
        ? 'Partial Live'
        : 'Cached View';

  return (
    <header className="top-header">
      <div className="header-inner">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            <Activity size={20} strokeWidth={2.5} />
          </div>
          <div>
            <div className="brand-title-row">
              <span className="brand-name">PocketPulse</span>
              <span className="brand-chain-pill">Solana</span>
            </div>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Main sections">
          <button
            type="button"
            className={`nav-tab ${activeTab === 'digest' ? 'active' : ''}`}
            onClick={() => onSelectTab('digest')}
          >
            <BookOpen size={15} />
            Weekly Digest
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'rwa' ? 'active' : ''}`}
            onClick={() => onSelectTab('rwa')}
          >
            <Scale size={15} />
            Fair-Value Checker
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'checkout' ? 'active' : ''}`}
            onClick={() => onSelectTab('checkout')}
          >
            <CreditCard size={15} />
            Pay &amp; Checkout
          </button>
        </nav>

        <div className="header-controls">
          <div className="currency-switch" role="group" aria-label="Display currency">
            {(['USD', 'EUR', 'JPY'] as const).map((code) => (
              <button
                key={code}
                type="button"
                className={`currency-btn ${currency === code ? 'active' : ''}`}
                onClick={() => onSelectCurrency(code)}
              >
                {code}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="icon-pill-btn"
            onClick={onOpenSettings}
            title="Inspect live data source or add optional CoinGecko API key"
          >
            <span className={`live-dot ${statusDotClass}`} />
            <span>{statusLabel}</span>
            <Settings2 size={14} />
          </button>

          {connectedAddress ? (
            <button
              type="button"
              className="wallet-connect-btn connected"
              onClick={onDisconnectWallet}
              title={`Connected via ${connectedWalletKind ?? 'wallet'} (click to disconnect)`}
            >
              <Wallet size={14} />
              <span>{shortenAddress(connectedAddress)}</span>
            </button>
          ) : (
            <button
              type="button"
              className="wallet-connect-btn"
              onClick={() => onConnectWallet('phantom')}
              title="Connect Phantom wallet (read-only balance view + optional Devnet receipt)"
            >
              <Wallet size={14} />
              <span>Connect Wallet</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
