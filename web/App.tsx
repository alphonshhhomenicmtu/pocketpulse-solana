import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { clearMarketCache, fetchMarketSnapshot } from '../src/coingecko-client';
import { buildWeeklyWalletDigest } from '../src/digest-engine';
import {
  DEFAULT_DEVNET_RPC,
  DEFAULT_MAINNET_RPC,
  connectBrowserWallet,
  fetchWalletHoldings,
  getBrowserWalletProvider,
  shortenAddress,
  type BrowserWalletKind,
} from '../src/solana-client';
import { DEMO_WALLETS, createFallbackMarketSnapshot } from '../src/token-registry';
import type {
  DemoWalletProfile,
  DisplayCurrency,
  MarketSnapshot,
  WalletHoldingInput,
} from '../src/types';
import { ApiSettingsModal } from './components/ApiSettingsModal';
import { CheckoutView } from './components/CheckoutView';
import { DigestView } from './components/DigestView';
import { Header, type ActiveTab } from './components/Header';
import { RwaExplorerView } from './components/RwaExplorerView';

const ENV_CG_KEY = (import.meta.env.VITE_COINGECKO_API_KEY as string | undefined)?.trim() || '';
const ENV_CG_TIER: 'pro' | 'demo' =
  (import.meta.env.VITE_COINGECKO_API_TIER as string | undefined) === 'demo' ? 'demo' : 'pro';
const ENV_MAINNET_RPC =
  (import.meta.env.VITE_SOLANA_MAINNET_RPC as string | undefined)?.trim() || DEFAULT_MAINNET_RPC;
const ENV_DEVNET_RPC =
  (import.meta.env.VITE_SOLANA_DEVNET_RPC as string | undefined)?.trim() || DEFAULT_DEVNET_RPC;

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('digest');
  const [currency, setCurrency] = useState<DisplayCurrency>('USD');
  const [snapshot, setSnapshot] = useState<MarketSnapshot>(() => createFallbackMarketSnapshot());
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const [apiKey, setApiKey] = useState<string>(ENV_CG_KEY);
  const [apiTier, setApiTier] = useState<'pro' | 'demo'>(ENV_CG_TIER);
  const [mainnetRpc, setMainnetRpc] = useState<string>(ENV_MAINNET_RPC);
  const [devnetRpc, setDevnetRpc] = useState<string>(ENV_DEVNET_RPC);
  const [showSettings, setShowSettings] = useState<boolean>(false);

  const [activePersonaId, setActivePersonaId] = useState<
    DemoWalletProfile['id'] | 'custom' | 'connected'
  >('everyday-saver');
  const [customWallet, setCustomWallet] = useState<{
    label: string;
    address: string;
    holdings: WalletHoldingInput[];
    slot: number | null;
  } | null>(null);
  const [isLookingUpWallet, setIsLookingUpWallet] = useState<boolean>(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  const [connectedAddress, setConnectedAddress] = useState<string | null>(null);
  const [connectedWalletKind, setConnectedWalletKind] = useState<BrowserWalletKind | null>(null);

  const loadMarketData = useCallback(
    async (forceRefresh = false, overrideKey?: string, overrideTier?: 'pro' | 'demo') => {
      setIsRefreshing(true);
      try {
        const keyToUse = overrideKey !== undefined ? overrideKey : apiKey;
        const tierToUse = overrideTier !== undefined ? overrideTier : apiTier;
        if (forceRefresh) {
          clearMarketCache();
        }
        const live = await fetchMarketSnapshot(
          {
            apiKey: keyToUse || undefined,
            tier: keyToUse ? tierToUse : 'public',
          },
          { forceRefresh },
        );
        setSnapshot(live);
      } finally {
        setIsRefreshing(false);
      }
    },
    [apiKey, apiTier],
  );

  useEffect(() => {
    void loadMarketData(false);
  }, [loadMarketData]);

  const handleLookupAddress = useCallback(
    async (address: string, mode: 'custom' | 'connected' = 'custom', labelOverride?: string) => {
      setIsLookingUpWallet(true);
      setWalletError(null);
      try {
        const res = await fetchWalletHoldings(address, { rpcEndpoint: mainnetRpc });
        setCustomWallet({
          label: labelOverride ?? `Wallet ${shortenAddress(res.address)}`,
          address: res.address,
          holdings: res.holdings,
          slot: res.slot,
        });
        setActivePersonaId(mode);
      } catch (err) {
        setWalletError(err instanceof Error ? err.message : 'Unable to read wallet balances.');
      } finally {
        setIsLookingUpWallet(false);
      }
    },
    [mainnetRpc],
  );

  const handleConnectWallet = async (kind: BrowserWalletKind) => {
    setWalletError(null);
    try {
      const address = await connectBrowserWallet(kind);
      setConnectedAddress(address);
      setConnectedWalletKind(kind);
      const label = kind === 'phantom' ? 'Connected Phantom Wallet' : 'Connected Solflare Wallet';
      await handleLookupAddress(address, 'connected', label);
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Wallet connection failed.');
    }
  };

  const handleDisconnectWallet = async () => {
    if (connectedWalletKind) {
      const provider = getBrowserWalletProvider(connectedWalletKind);
      try {
        await provider?.disconnect();
      } catch {
        // Ignore provider disconnect errors.
      }
    }
    setConnectedAddress(null);
    setConnectedWalletKind(null);
    if (activePersonaId === 'connected') {
      setActivePersonaId('everyday-saver');
      setCustomWallet(null);
    }
  };

  const selectedProfile = useMemo(() => {
    if ((activePersonaId === 'custom' || activePersonaId === 'connected') && customWallet) {
      return {
        label: customWallet.label,
        address: customWallet.address,
        holdings: customWallet.holdings,
      };
    }
    const demo =
      DEMO_WALLETS.find((w) => w.id === activePersonaId) ?? DEMO_WALLETS[0];
    return {
      label: demo.label,
      address: demo.address,
      holdings: demo.holdings,
    };
  }, [activePersonaId, customWallet]);

  const digest = useMemo(
    () =>
      buildWeeklyWalletDigest({
        walletLabel: selectedProfile.label,
        walletAddress: selectedProfile.address,
        holdingsInput: selectedProfile.holdings,
        snapshot,
        currency,
      }),
    [selectedProfile, snapshot, currency],
  );

  return (
    <div className="app-shell">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        currency={currency}
        onSelectCurrency={setCurrency}
        sourceMode={snapshot.sourceMode}
        coingeckoTier={snapshot.coingeckoTier}
        onOpenSettings={() => setShowSettings(true)}
        connectedAddress={connectedAddress}
        connectedWalletKind={connectedWalletKind}
        onConnectWallet={(kind) => {
          void handleConnectWallet(kind);
        }}
        onDisconnectWallet={() => {
          void handleDisconnectWallet();
        }}
      />

      <main className="main-content">
        {snapshot.warnings.length > 0 && snapshot.sourceMode !== 'live' && (
          <div className="notice-banner no-print" role="status">
            <span>{snapshot.warnings[0]}</span>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => void loadMarketData(true)}
            >
              Retry Live Feed
            </button>
          </div>
        )}

        {activeTab === 'digest' && (
          <DigestView
            digest={digest}
            sourceMode={snapshot.sourceMode}
            activePersonaId={activePersonaId}
            onSelectDemoPersona={(id) => {
              setWalletError(null);
              setActivePersonaId(id);
            }}
            onLookupAddress={(addr) => handleLookupAddress(addr, 'custom')}
            onConnectWallet={(kind) => {
              void handleConnectWallet(kind);
            }}
            isLookingUpWallet={isLookingUpWallet}
            walletLookupError={walletError}
            walletSlot={customWallet?.slot ?? null}
            onRefreshPrices={() => void loadMarketData(true)}
            isRefreshing={isRefreshing}
          />
        )}

        {activeTab === 'rwa' && <RwaExplorerView snapshot={snapshot} currency={currency} />}

        {activeTab === 'checkout' && (
          <CheckoutView
            snapshot={snapshot}
            currency={currency}
            connectedAddress={connectedAddress}
            connectedWalletKind={connectedWalletKind}
            devnetRpc={devnetRpc}
          />
        )}
      </main>

      <footer className="app-footer">
        <div className="footer-inner">
          <div>
            <a
              href="https://www.coingecko.com/"
              target="_blank"
              rel="noreferrer"
              className="cg-attribution"
            >
              Data provided by CoinGecko
              <ExternalLink size={13} />
            </a>
            <span style={{ marginLeft: 10 }}>
              · Solana DEX pool depths via GeckoTerminal · Read-only Solana RPC (never asks for seed phrases)
            </span>
          </div>
          <div>PocketPulse Solana · Built for everyday people</div>
        </div>
      </footer>

      {showSettings && (
        <ApiSettingsModal
          snapshot={snapshot}
          apiKey={apiKey}
          apiTier={apiTier}
          mainnetRpc={mainnetRpc}
          devnetRpc={devnetRpc}
          onSave={(next) => {
            setApiKey(next.apiKey);
            setApiTier(next.apiTier);
            setMainnetRpc(next.mainnetRpc || DEFAULT_MAINNET_RPC);
            setDevnetRpc(next.devnetRpc || DEFAULT_DEVNET_RPC);
            void loadMarketData(true, next.apiKey, next.apiTier);
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
