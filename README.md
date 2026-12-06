# PocketPulse Solana

**Plain-English weekly wallet stories, tokenized-asset fair-value checks, and multi-token USDC checkout previews on Solana.**

- **Live Web App:** [https://alphonshhhomenicmtu.github.io/pocketpulse-solana/](https://alphonshhhomenicmtu.github.io/pocketpulse-solana/)
- **Demo Video (1080p):** [https://www.youtube.com/watch?v=BOLiCNTx9MI](https://www.youtube.com/watch?v=BOLiCNTx9MI)
- **Source Code:** [https://github.com/alphonshhhomenicmtu/pocketpulse-solana](https://github.com/alphonshhhomenicmtu/pocketpulse-solana)
- **Data Attribution:** [Data provided by CoinGecko](https://www.coingecko.com/)
- **Zero Setup Friction:** Works live in the browser with **no API key required** and **no wallet connection required** (try three live sample wallets, paste any Solana mainnet address, or connect Phantom/Solflare).

---

## Why PocketPulse?

Most crypto dashboards assume you already know how to read candlestick charts, basis-point spreads, and pool liquidity depth. PocketPulse is built for everyday Solana users who just want straightforward answers to three practical questions:

1. **"How did my wallet actually do this week?"** — Translates raw SOL and SPL token balances plus 7-day CoinGecko price data into a plain-English weekly story in USD, EUR, or JPY, complete with a concentration health score (`0–100`), biggest winner/pullback callouts, live 7-day sparklines, and a printable/copyable summary card.
2. **"Am I overpaying on Solana for digital dollars, tokenized stocks, or gold?"** — Compares live Solana DEX pool prices (`USDC`, `PYUSD`, `USDS`, `USDY`, `NVDAx`, `GLDx`, `PAXG`, `XAUt0`, `jitoSOL`, `mSOL`) against CoinGecko global reference prices, showing clear **Fair Price**, **Paying +X.XX% Extra**, or **Discount (-X.XX%)** badges and exact dollar impact for your order size.
3. **"If I pay a $48.50 bill with SOL, JUP, or BONK, what does it really cost?"** — Converts any real-world bill into exact live token amounts, estimates the DEX conversion fee in plain cents from live pool liquidity, generates a scannable **Solana Pay** QR code and transfer URI, and builds a verifiable **Solana Devnet Memo** test receipt.

---

## Screenshots

### 1. Plain-English Weekly Wallet Digest
![Weekly Wallet Digest](docs/screenshots/01-weekly-wallet-digest.png)

### 2. Tokenized-Stock, Gold & Digital-Dollar Fair-Value Checker
![Fair-Value Checker](docs/screenshots/02-rwa-fair-value-explorer.png)

### 3. Multi-Token-to-USDC Checkout Preview & Live Devnet Memo Receipt
![Multi-Token Checkout](docs/screenshots/03-multi-token-checkout.png)

---

## How CoinGecko API is used

PocketPulse loads all live pricing, sparklines, FX rates, and Solana pool depth in **three batched requests** (staying well inside free public rate limits while automatically supporting CoinGecko Analyst/Pro keys):

| Endpoint | Purpose in PocketPulse |
|---|---|
| `GET /api/v3/coins/markets?vs_currency=usd&ids=...&sparkline=true&price_change_percentage=24h,7d` | Fetches live global USD spot prices, 24h and 7-day percentage changes, and 168-hour sparklines for all 13 tracked consumer assets (`USDC`, `PYUSD`, `USDS`, `USDY`, `NVDAx`, `GLDx`, `PAXG`, `XAUt0`, `jitoSOL`, `mSOL`, `SOL`, `JUP`, `BONK`). |
| `GET /api/v3/simple/price?ids=usd-coin&vs_currencies=usd,eur,jpy` | Powers real-time USD, EUR, and JPY balance and checkout bill conversions. |
| `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/multi/{mints}` | Reads live Solana DEX token prices and aggregate USD pool reserves from CoinGecko's GeckoTerminal API to compute consumer Fair-Value badges, pool depth ratings, and realistic checkout conversion fees in cents. |

- **Zero-Key Default & Optional Analyst Tier:** Out of the box, PocketPulse calls public CoinGecko and GeckoTerminal endpoints with zero configuration. Supplying `VITE_COINGECKO_API_KEY` in `.env` (or pasting a key in the in-app **Live Data** settings modal, stored in memory only) automatically routes requests to `https://pro-api.coingecko.com/api/v3` with `x-cg-pro-api-key` (or `x-cg-demo-api-key` when `demo` tier is selected).
- **Resilience & Secret Safety:** A 60-second in-memory TTL cache prevents duplicate requests, `redactApiKey()` strips any key pattern from warnings or errors, and partial-live / cached fallback handling ensures the UI stays responsive if a public endpoint throttles.

---

## How Solana is used

1. **Client-Side Mainnet Balance Reader (SPL Token + Token-2022):**
   - When a user connects **Phantom** or **Solflare** or pastes any Base58 mainnet address, PocketPulse validates the 32-byte public key (`src/solana-client.ts`) and deterministically derives each Associated Token Account (ATA) PDA client-side across **both** classic SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) and **SPL Token-2022** (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb` — required for `PYUSD`, `NVDAx`, `GLDx`, and `PAXG`).
   - All accounts are fetched in chunked, non-indexed `getMultipleAccounts` JSON-RPC calls against CORS-friendly public Solana mainnet RPC (`https://solana-rpc.publicnode.com`), requiring zero backend proxy and zero RPC API key.
2. **Spec-Compliant Solana Pay Checkout URIs & QR Codes:**
   - `src/checkout-preview.ts` formats exact decimal amounts clamped to each mint's onchain decimals (never scientific notation), omits `spl-token` for native `SOL`, includes `spl-token=<mint>` for SPL / Token-2022 tokens, and renders a local QR code ready for Phantom or Solflare.
3. **Live Solana Devnet Memo Test Receipts:**
   - In the **Pay & Checkout** tab, users can click **Verify Live Devnet Receipt** to fetch a live blockhash and slot from `https://api.devnet.solana.com`, construct a real `TransactionInstruction` targeting the Solana Memo Program (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`), serialize the transaction message, inspect the exact `5,000 lamport` network fee, and optionally sign and send it on Devnet with a connected browser wallet.

---

## Local Setup

### Prerequisites
- Node.js `>= 20` and npm

### Run Locally
```bash
git clone https://github.com/alphonshhhomenicmtu/pocketpulse-solana.git
cd pocketpulse-solana
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

### Optional Environment Variables
Copy `.env.example` to `.env` if you want to use a CoinGecko Analyst/Pro API key or custom Solana RPC endpoints:

```bash
cp .env.example .env
```

```env
# Optional: leave empty to use free public CoinGecko and GeckoTerminal endpoints
VITE_COINGECKO_API_KEY=""

# Set to "pro" (Analyst/Pro) or "demo" when a key is supplied above
VITE_COINGECKO_API_TIER=pro
VITE_SOLANA_MAINNET_RPC=https://solana-rpc.publicnode.com
VITE_SOLANA_DEVNET_RPC=https://api.devnet.solana.com
```

### Build & Test
```bash
# Run all 73 unit & edge-case tests
npm test

# Typecheck and create production static build in dist/
npm run build

# Preview production build locally
npm run preview
```

### 60-Second Judge Verification

1. **Zero-Friction Plain-English Digest:** Open the [Live Web App](https://alphonshhhomenicmtu.github.io/pocketpulse-solana/) (no API key or wallet needed), switch between **Everyday Saver**, **Active DeFi User**, and **Meme-Heavy Trader**, and toggle `USD / EUR / JPY` to see instant plain-English weekly recaps and `0–100` balance scores.
2. **Tokenized-Asset Fair-Value Checker:** Open **Fair-Value Checker**, toggle order sizes (`$100`–`$5,000`), and inspect live Solana DEX vs CoinGecko global spot spreads plus weekend/thin-pool consumer cautions.
3. **Multi-Token Checkout & Practice Mode Devnet Receipt:** Open **Pay & Checkout**, compare `USDC` (`$0.00` fee) vs `SOL` / `JUP` / `BONK`, inspect the RFC-3986 Solana Pay QR URI, and click **Verify Live Devnet Receipt** to preflight a real `<= 566`-byte SPL Memo v2 transaction against [`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`](https://explorer.solana.com/address/MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr?cluster=devnet).

---

## Project Structure

```text
├── src/
│   ├── types.ts              # Shared TypeScript interfaces
│   ├── token-registry.ts     # Verified Solana mainnet mints (SPL & Token-2022), CoinGecko IDs & demo personas
│   ├── coingecko-client.ts   # Batched CoinGecko + GeckoTerminal client, Analyst/Demo headers, key redaction & cache
│   ├── solana-client.ts      # Base58 validation, ATA PDA derivation, chunked mainnet RPC reader & Devnet Memo builder
│   ├── digest-engine.ts      # Plain-English weekly story engine, concentration health score & printable summary
│   ├── rwa-explorer.ts       # Tokenized-asset & digital-dollar fair-value classifier & liquidity depth ratings
│   └── checkout-preview.ts   # Multi-token-to-USDC bill converter, cents fee model & Solana Pay URI generator
├── web/
│   ├── App.tsx               # Main React app shell
│   ├── styles.css            # Light, mobile-responsive consumer fintech design system + print stylesheet
│   └── components/           # DigestView, RwaExplorerView, CheckoutView, Sparkline, ShareCardModal, ApiSettingsModal
├── tests/                    # 73 Vitest unit & edge-case tests across 6 suites
└── docs/screenshots/         # Desktop QA screenshots captured in headless Chrome (1440x900)
```

---

## Attribution & License

[Data provided by CoinGecko](https://www.coingecko.com/) · Onchain Solana pool reserves via GeckoTerminal.

Released under the [MIT License](LICENSE).
