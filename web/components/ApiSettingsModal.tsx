import { useState, type FormEvent } from 'react';
import { KeyRound, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { MarketSnapshot } from '../../src/types';
import { formatRelativeTime } from '../format';

interface ApiSettingsModalProps {
  snapshot: MarketSnapshot;
  apiKey: string;
  apiTier: 'pro' | 'demo';
  mainnetRpc: string;
  devnetRpc: string;
  onSave: (settings: {
    apiKey: string;
    apiTier: 'pro' | 'demo';
    mainnetRpc: string;
    devnetRpc: string;
  }) => void;
  onClose: () => void;
}

export function ApiSettingsModal({
  snapshot,
  apiKey,
  apiTier,
  mainnetRpc,
  devnetRpc,
  onSave,
  onClose,
}: ApiSettingsModalProps) {
  const [draftKey, setDraftKey] = useState(apiKey);
  const [draftTier, setDraftTier] = useState<'pro' | 'demo'>(apiTier);
  const [draftMainnetRpc, setDraftMainnetRpc] = useState(mainnetRpc);
  const [draftDevnetRpc, setDraftDevnetRpc] = useState(devnetRpc);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave({
      apiKey: draftKey.trim(),
      apiTier: draftTier,
      mainnetRpc: draftMainnetRpc.trim(),
      devnetRpc: draftDevnetRpc.trim(),
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="API and data source settings">
      <div className="modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Data Sources &amp; Optional API Key</h3>
          <button type="button" className="secondary-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            background: 'var(--surface-tint)',
            border: '1px solid #99f6e4',
            borderRadius: 12,
            padding: '12px 14px',
            fontSize: 13,
            marginBottom: 16,
            display: 'flex',
            gap: 10,
            alignItems: 'flex-start',
          }}
        >
          <ShieldCheck size={18} color="#0d9488" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Works live with zero API keys.</strong> PocketPulse fetches batched CoinGecko spot prices, 7-day sparklines, EUR/JPY rates, and GeckoTerminal Solana DEX pool reserves automatically. Optional keys stay in browser memory only and are never saved to any server.
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginBottom: 16 }}>
          Status: <strong>{snapshot.sourceMode}</strong> ({snapshot.coingeckoTier} tier) · Updated{' '}
          <strong>{formatRelativeTime(snapshot.fetchedAt)}</strong>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-field">
            <label className="field-label" htmlFor="cg-key-input">
              Optional CoinGecko API Key (Analyst / Pro / Demo)
            </label>
            <input
              id="cg-key-input"
              type="password"
              autoComplete="off"
              className="text-input mono"
              placeholder="Leave blank for free public endpoints"
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="cg-tier-select">
              Key Tier
            </label>
            <select
              id="cg-tier-select"
              className="text-input"
              value={draftTier}
              onChange={(e) => setDraftTier(e.target.value === 'demo' ? 'demo' : 'pro')}
            >
              <option value="pro">Analyst / Pro (pro-api.coingecko.com)</option>
              <option value="demo">Demo (api.coingecko.com)</option>
            </select>
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="mainnet-rpc-input">
              Solana Mainnet Read-Only RPC
            </label>
            <input
              id="mainnet-rpc-input"
              type="url"
              className="text-input mono"
              value={draftMainnetRpc}
              onChange={(e) => setDraftMainnetRpc(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="devnet-rpc-input">
              Solana Devnet RPC (Test Memo Receipts)
            </label>
            <input
              id="devnet-rpc-input"
              type="url"
              className="text-input mono"
              value={draftDevnetRpc}
              onChange={(e) => setDraftDevnetRpc(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 18 }}>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                setDraftKey('');
              }}
            >
              <KeyRound size={14} />
              Clear Key
            </button>
            <button type="submit" className="primary-btn">
              <RefreshCw size={14} />
              Save &amp; Refresh Live Data
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
