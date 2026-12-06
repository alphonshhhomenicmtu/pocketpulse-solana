import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  QrCode,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  BILL_PRESETS,
  CHECKOUT_TOKENS,
  buildCheckoutQuote,
} from '../../src/checkout-preview';
import { formatFiat } from '../../src/digest-engine';
import {
  DEFAULT_DEVNET_RPC,
  isValidSolanaAddress,
  preflightDevnetMemoReceipt,
  sendDevnetMemoWithBrowserWallet,
  type BrowserWalletKind,
} from '../../src/solana-client';
import { DEFAULT_MERCHANT_ADDRESS, MEMO_PROGRAM_ID_STR } from '../../src/token-registry';
import type {
  DevnetMemoReceiptPreview,
  DisplayCurrency,
  MarketSnapshot,
} from '../../src/types';
import { formatCurrencySymbol, formatUnitPriceUsd } from '../format';

interface CheckoutViewProps {
  snapshot: MarketSnapshot;
  currency: DisplayCurrency;
  connectedAddress: string | null;
  connectedWalletKind: BrowserWalletKind | null;
  devnetRpc: string;
}

export function CheckoutView({
  snapshot,
  currency,
  connectedAddress,
  connectedWalletKind,
  devnetRpc,
}: CheckoutViewProps) {
  const [billLabel, setBillLabel] = useState<string>('Coffee & Dinner');
  const [billAmountText, setBillAmountText] = useState<string>('48.50');
  const [paySymbol, setPaySymbol] = useState<string>('SOL');
  const [merchantName, setMerchantName] = useState<string>('Harbor Cafe & Bistro');
  const [merchantAddress, setMerchantAddress] = useState<string>(DEFAULT_MERCHANT_ADDRESS);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUri, setCopiedUri] = useState<boolean>(false);
  const [devnetPreview, setDevnetPreview] = useState<DevnetMemoReceiptPreview | null>(null);
  const [isVerifyingDevnet, setIsVerifyingDevnet] = useState<boolean>(false);

  const fxRate = snapshot.fxRates[currency] ?? 1;
  const parsedAmount = Number(billAmountText);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const isMerchantValid = isValidSolanaAddress(merchantAddress);

  const quote = useMemo(
    () =>
      buildCheckoutQuote(
        {
          billLabel,
          billAmount: validAmount,
          currency,
          payTokenSymbol: paySymbol,
          merchantAddress: isMerchantValid ? merchantAddress : DEFAULT_MERCHANT_ADDRESS,
          merchantName,
        },
        snapshot,
      ),
    [billLabel, validAmount, currency, paySymbol, merchantAddress, isMerchantValid, merchantName, snapshot],
  );

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(quote.solanaPayUri, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [quote.solanaPayUri]);

  const handleApplyPreset = (label: string, amountUsd: number) => {
    setBillLabel(label);
    const converted = amountUsd * fxRate;
    setBillAmountText(currency === 'JPY' ? String(Math.round(converted)) : converted.toFixed(2));
    setDevnetPreview(null);
  };

  const handleCopyUri = async () => {
    try {
      await navigator.clipboard.writeText(quote.solanaPayUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2000);
    } catch {
      setCopiedUri(false);
    }
  };

  const handleVerifyDevnet = async () => {
    setIsVerifyingDevnet(true);
    const solPrice = snapshot.spotById.solana?.priceUsd ?? 56.45;
    const preview = await preflightDevnetMemoReceipt(quote.devnetMemoText, solPrice, {
      devnetRpcEndpoint: devnetRpc || DEFAULT_DEVNET_RPC,
      payerAddress: connectedAddress ?? undefined,
    });
    setDevnetPreview(preview);
    setIsVerifyingDevnet(false);
  };

  const handleSendDevnet = async () => {
    if (!connectedAddress || !connectedWalletKind) return;
    setIsVerifyingDevnet(true);
    const solPrice = snapshot.spotById.solana?.priceUsd ?? 56.45;
    const result = await sendDevnetMemoWithBrowserWallet(
      connectedWalletKind,
      connectedAddress,
      quote.devnetMemoText,
      solPrice,
      devnetRpc || DEFAULT_DEVNET_RPC,
    );
    setDevnetPreview(result);
    setIsVerifyingDevnet(false);
  };

  const currencySymbol = formatCurrencySymbol(currency);

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">Multi-Token to USDC Checkout Preview</h1>
          <p className="section-subtitle">
            Enter any everyday bill, choose which Solana token to pay with, see exact live conversion fees in cents, and generate a scannable Solana Pay QR + Devnet test receipt.
          </p>
        </div>
      </div>

      <div className="checkout-grid">
        <div className="card">
          <div className="kicker" style={{ marginBottom: 10 }}>
            1. Everyday Bill Details
          </div>

          <div className="preset-chips" role="group" aria-label="Sample bills">
            {BILL_PRESETS.map((preset) => {
              const displayAmt = formatFiat(preset.amountUsd * fxRate, currency);
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-chip ${billLabel === preset.label ? 'active' : ''}`}
                  onClick={() => handleApplyPreset(preset.label, preset.amountUsd)}
                >
                  {displayAmt} · {preset.label}
                </button>
              );
            })}
          </div>

          <div className="checkout-two-col">
            <div className="form-field">
              <label className="field-label" htmlFor="bill-label">
                What are you paying for?
              </label>
              <input
                id="bill-label"
                type="text"
                className="text-input"
                value={billLabel}
                onChange={(e) => {
                  setBillLabel(e.target.value);
                  setDevnetPreview(null);
                }}
                placeholder="Coffee & Dinner"
              />
            </div>

            <div className="form-field">
              <label className="field-label" htmlFor="bill-amount">
                Bill amount ({currency})
              </label>
              <div style={{ position: 'relative' }}>
                <span
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-muted)',
                    fontWeight: 700,
                  }}
                >
                  {currencySymbol}
                </span>
                <input
                  id="bill-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="text-input mono"
                  style={{ paddingLeft: 26 }}
                  value={billAmountText}
                  onChange={(e) => {
                    setBillAmountText(e.target.value);
                    setDevnetPreview(null);
                  }}
                />
              </div>
            </div>
          </div>

          <div className="form-field">
            <span className="field-label">2. Pick which token to pay with</span>
            <div className="token-tile-grid">
              {CHECKOUT_TOKENS.map((token) => {
                const spot = snapshot.spotById[token.coingeckoId];
                const previewQuote = buildCheckoutQuote(
                  {
                    billLabel,
                    billAmount: validAmount,
                    currency,
                    payTokenSymbol: token.symbol,
                    merchantAddress: isMerchantValid ? merchantAddress : DEFAULT_MERCHANT_ADDRESS,
                    merchantName,
                  },
                  snapshot,
                );

                return (
                  <button
                    key={token.symbol}
                    type="button"
                    className={`token-tile ${paySymbol === token.symbol ? 'active' : ''}`}
                    onClick={() => {
                      setPaySymbol(token.symbol);
                      setDevnetPreview(null);
                    }}
                  >
                    <div className="token-tile-top">
                      <span>{token.symbol}</span>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: token.accentColor,
                        }}
                      />
                    </div>
                    <div className="token-tile-price">
                      {formatUnitPriceUsd(spot?.priceUsd ?? 0)}
                    </div>
                    <div className="token-tile-tag">
                      {token.symbol === 'USDC'
                        ? '$0.00 fee'
                        : previewQuote.conversionCostCents < 1
                          ? '<1¢ swap'
                          : previewQuote.conversionCostCents < 100
                            ? `~${previewQuote.conversionCostCents}¢ swap`
                            : `~$${previewQuote.conversionCostUsd.toFixed(2)} swap`}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="checkout-two-col">
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="field-label" htmlFor="merchant-name">
                Merchant label
              </label>
              <input
                id="merchant-name"
                type="text"
                className="text-input"
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
              />
            </div>

            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="field-label" htmlFor="merchant-address">
                Merchant Solana address
              </label>
              <input
                id="merchant-address"
                type="text"
                className="text-input mono"
                value={merchantAddress}
                onChange={(e) => setMerchantAddress(e.target.value)}
              />
              {!isMerchantValid && (
                <div style={{ fontSize: 11.5, color: 'var(--coral)', marginTop: 4 }}>
                  Invalid Solana address — using demo merchant fallback for QR.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="kicker" style={{ marginBottom: 10 }}>
            Live Checkout Summary
          </div>

          <div className="checkout-summary-box">
            <div className="summary-line hero">
              <span style={{ fontWeight: 700, color: 'var(--ink-secondary)' }}>You pay</span>
              <span className="pay-amount-big">
                {quote.formattedTokenAmount} {quote.payToken.symbol}
              </span>
            </div>
            <div className="summary-line">
              <span style={{ color: 'var(--ink-secondary)' }}>Merchant receives</span>
              <strong>{quote.merchantUsdcReceived.toFixed(2)} USDC</strong>
            </div>
            <div className="summary-line">
              <span style={{ color: 'var(--ink-secondary)' }}>Estimated DEX swap fee</span>
              <span className={quote.isDirectUsdc ? 'text-up' : ''}>
                {quote.isDirectUsdc
                  ? '$0.00 (Direct USDC)'
                  : quote.conversionCostCents < 1
                    ? '< 1¢'
                    : quote.conversionCostCents < 100
                      ? `${quote.conversionCostCents}¢ (${(quote.dexFeePct + quote.priceImpactPct).toFixed(2)}%)`
                      : `$${quote.conversionCostUsd.toFixed(2)} (${(quote.dexFeePct + quote.priceImpactPct).toFixed(2)}%)`}
              </span>
            </div>
            <div className="summary-line">
              <span style={{ color: 'var(--ink-secondary)' }}>Solana network fee</span>
              <span>&lt; $0.001 (0.000005 SOL)</span>
            </div>
          </div>

          <div
            style={{
              background: quote.isDirectUsdc ? 'var(--emerald-bg)' : 'var(--surface-tint)',
              border: '1px solid #99f6e4',
              borderRadius: 12,
              padding: '10px 13px',
              fontSize: 13,
              color: 'var(--ink)',
              marginBottom: 16,
            }}
          >
            <strong>{quote.plainFeeSummary}</strong> {quote.plainRecommendation}
          </div>

          <div className="qr-panel">
            <div className="qr-svg-box">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Solana Pay QR code for ${quote.formattedTokenAmount} ${quote.payToken.symbol}`}
                  style={{ width: '100%', height: '100%', borderRadius: 6 }}
                />
              ) : (
                <QrCode size={42} color="#64748b" />
              )}
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)' }}>
                Solana Pay Transfer Request
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                Scan in Phantom, Solflare, or any Solana Pay wallet.
              </div>
              <div className="uri-code">{quote.solanaPayUri}</div>
              <button type="button" className="secondary-btn" onClick={handleCopyUri}>
                {copiedUri ? <Check size={14} /> : <Copy size={14} />}
                {copiedUri ? 'Copied Solana Pay URI' : 'Copy Solana Pay URI'}
              </button>
            </div>
          </div>

          <div className="devnet-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={15} color="#0d9488" />
                  Practice Mode On-Chain Receipt (Solana Devnet)
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                  Zero real money spent — compiles a verifiable{' '}
                  {new TextEncoder().encode(quote.devnetMemoText).length} / 566-byte note via{' '}
                  <a
                    href={`https://explorer.solana.com/address/${MEMO_PROGRAM_ID_STR}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontWeight: 600 }}
                  >
                    Solana Memo v2
                  </a>
                  .
                </div>
              </div>
            </div>

            <div className="uri-code" style={{ marginTop: 10 }}>
              {quote.devnetMemoText}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              <button
                type="button"
                className="primary-btn"
                onClick={handleVerifyDevnet}
                disabled={isVerifyingDevnet}
              >
                <CheckCircle2 size={14} />
                {isVerifyingDevnet ? 'Checking Devnet...' : 'Verify Live Devnet Receipt'}
              </button>

              {connectedAddress && connectedWalletKind && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleSendDevnet}
                  disabled={isVerifyingDevnet}
                >
                  <Send size={14} />
                  Sign &amp; Send on Devnet
                </button>
              )}
            </div>

            {devnetPreview && (
              <div className={`devnet-status ${devnetPreview.status === 'error' ? 'error' : ''}`}>
                <div style={{ fontWeight: 700 }}>{devnetPreview.message}</div>
                {devnetPreview.blockhash && (
                  <div className="mono-num" style={{ fontSize: 11.5, marginTop: 5 }}>
                    Blockhash: {devnetPreview.blockhash} · Slot: {devnetPreview.slot?.toLocaleString('en-US')} · Fee: {devnetPreview.estimatedFeeLamports} lamports
                  </div>
                )}
                {devnetPreview.explorerUrl && (
                  <div style={{ marginTop: 6 }}>
                    <a href={devnetPreview.explorerUrl} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
                      View Devnet Receipt on Solana Explorer <ExternalLink size={12} />
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
