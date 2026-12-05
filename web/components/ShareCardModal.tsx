import { useState } from 'react';
import { Check, Copy, Printer, X } from 'lucide-react';
import { formatFiat, formatSignedFiat, formatSignedPct } from '../../src/digest-engine';
import type { WeeklyWalletDigest } from '../../src/types';

interface ShareCardModalProps {
  digest: WeeklyWalletDigest;
  onClose: () => void;
}

export function ShareCardModal({ digest, onClose }: ShareCardModalProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(digest.plainTextSummary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="modal-backdrop no-print" role="dialog" aria-modal="true" aria-label="Share weekly summary">
      <div className="modal-card">
        <div className="modal-header">
          <h3 className="modal-title">Weekly Summary Card</h3>
          <button type="button" className="secondary-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="share-preview-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span className="kicker">PocketPulse Weekly Story</span>
            <span className={`health-badge ${digest.health.band}`}>
              Health {digest.health.score}/100 · {digest.health.label}
            </span>
          </div>

          <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginBottom: 4 }}>
            {digest.walletLabel}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 32, fontWeight: 800 }}>
              {formatFiat(digest.totalValueDisplay, digest.currency)}
            </span>
            <span
              className={
                digest.weeklyDeltaUsd > 0.01
                  ? 'text-up'
                  : digest.weeklyDeltaUsd < -0.01
                    ? 'text-down'
                    : 'text-flat'
              }
            >
              {formatSignedFiat(digest.weeklyDeltaDisplay, digest.currency)} ({formatSignedPct(digest.weeklyDeltaPct)})
            </span>
          </div>

          <p
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: 22,
              lineHeight: 1.25,
              margin: '12px 0 10px',
              color: 'var(--ink)',
            }}
          >
            {digest.headline}
          </p>

          {digest.storyParagraphs.slice(0, 2).map((line, i) => (
            <p key={i} style={{ margin: '0 0 8px', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              {line}
            </p>
          ))}

          <div
            style={{
              marginTop: 14,
              paddingTop: 10,
              borderTop: '1px solid #cbd5e1',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 11.5,
              color: 'var(--ink-muted)',
            }}
          >
            <span>Top holding: {digest.holdings[0]?.symbol ?? 'None'}</span>
            <span>Data provided by CoinGecko</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" className="secondary-btn" onClick={handleCopy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied Plain Text' : 'Copy Plain-Text Summary'}
          </button>
          <button type="button" className="primary-btn" onClick={() => window.print()}>
            <Printer size={15} />
            Print / Save PDF
          </button>
        </div>
      </div>
    </div>
  );
}
