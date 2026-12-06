export type DisplayCurrency = 'USD' | 'EUR' | 'JPY';

export type AssetCategory =
  | 'digital-dollar'
  | 'treasury-yield'
  | 'tokenized-stock'
  | 'tokenized-gold'
  | 'staked-sol'
  | 'core-solana'
  | 'ecosystem'
  | 'community';

export type TokenProgramKind = 'native' | 'spl-token' | 'spl-token-2022';

export interface TrackedToken {
  symbol: string;
  name: string;
  plainLabel: string;
  plainDescription: string;
  coingeckoId: string;
  mint: string;
  decimals: number;
  program: TokenProgramKind;
  category: AssetCategory;
  riskTier: 'steady' | 'moderate' | 'volatile';
  includeInRwaExplorer: boolean;
  includeInCheckout: boolean;
  rwaReferenceNote?: string;
  accentColor: string;
}

export interface FxRates {
  USD: number;
  EUR: number;
  JPY: number;
}

export interface CoinGeckoMarketQuote {
  coingeckoId: string;
  symbol: string;
  priceUsd: number;
  change24hPct: number;
  change7dPct: number;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  sparkline7d: number[];
}

export interface GeckoTerminalTokenQuote {
  mint: string;
  symbol: string;
  dexPriceUsd: number;
  totalReserveUsd: number;
  volume24hUsd: number | null;
}

export type DataSourceMode = 'live' | 'partial-live' | 'snapshot-fallback';

export interface MarketSnapshot {
  fetchedAt: string;
  sourceMode: DataSourceMode;
  coingeckoTier: 'public' | 'demo' | 'pro';
  fxRates: FxRates;
  spotById: Record<string, CoinGeckoMarketQuote>;
  onchainByMint: Record<string, GeckoTerminalTokenQuote>;
  warnings: string[];
}

export interface WalletHoldingInput {
  mint: string;
  symbol: string;
  amount: number;
}

export interface DemoWalletProfile {
  id: 'everyday-saver' | 'active-defi' | 'meme-trader';
  label: string;
  tagline: string;
  address: string;
  holdings: WalletHoldingInput[];
}

export interface DigestHoldingRow {
  symbol: string;
  name: string;
  plainLabel: string;
  mint: string;
  category: AssetCategory;
  riskTier: 'steady' | 'moderate' | 'volatile';
  accentColor: string;
  amount: number;
  priceUsd: number;
  valueUsd: number;
  valueDisplay: number;
  sharePct: number;
  change24hPct: number;
  change7dPct: number;
  weeklyDeltaUsd: number;
  weeklyDeltaDisplay: number;
  sparkline7d: number[];
}

export type HealthBand = 'strong' | 'moderate' | 'caution';

export interface WalletHealthReport {
  score: number;
  band: HealthBand;
  label: string;
  largestHoldingSymbol: string | null;
  largestHoldingSharePct: number;
  steadySharePct: number;
  volatileSharePct: number;
  headlineTip: string;
  tips: string[];
}

export interface WeeklyWalletDigest {
  walletLabel: string;
  walletAddress: string;
  currency: DisplayCurrency;
  fxRate: number;
  generatedAt: string;
  totalValueUsd: number;
  totalValueDisplay: number;
  priorWeekValueUsd: number;
  weeklyDeltaUsd: number;
  weeklyDeltaDisplay: number;
  weeklyDeltaPct: number;
  headline: string;
  storyParagraphs: string[];
  biggestWinner: DigestHoldingRow | null;
  biggestLoser: DigestHoldingRow | null;
  health: WalletHealthReport;
  holdings: DigestHoldingRow[];
  plainTextSummary: string;
}

export type FairValueBadgeKind = 'fair' | 'premium' | 'discount';
export type LiquidityRating = 'deep' | 'moderate' | 'thin';

export interface RwaFairValueItem {
  symbol: string;
  name: string;
  plainLabel: string;
  plainDescription: string;
  category: AssetCategory;
  mint: string;
  coingeckoId: string;
  accentColor: string;
  referencePriceUsd: number;
  onchainPriceUsd: number;
  spreadPct: number;
  diffPerThousandUsd: number;
  orderCostDeltaUsd: number;
  badgeKind: FairValueBadgeKind;
  badgeText: string;
  plainExplanation: string;
  poolReserveUsd: number;
  liquidityRating: LiquidityRating;
  liquidityLabel: string;
  change7dPct: number;
  sparkline7d: number[];
  rwaReferenceNote: string;
  hasLivePoolQuote: boolean;
  cautionNote: string | null;
}

export interface CheckoutQuoteInput {
  billLabel: string;
  billAmount: number;
  currency: DisplayCurrency;
  payTokenSymbol: string;
  merchantAddress: string;
  merchantName: string;
}

export interface CheckoutQuoteResult {
  billLabel: string;
  billAmountInput: number;
  currency: DisplayCurrency;
  billAmountUsd: number;
  merchantUsdcReceived: number;
  payToken: TrackedToken;
  tokenPriceUsd: number;
  baseTokenAmount: number;
  totalTokenAmount: number;
  formattedTokenAmount: string;
  dexReserveUsd: number;
  dexFeePct: number;
  priceImpactPct: number;
  conversionCostUsd: number;
  conversionCostCents: number;
  networkFeeUsd: number;
  totalExtraCostUsd: number;
  isDirectUsdc: boolean;
  plainFeeSummary: string;
  plainRecommendation: string;
  solanaPayUri: string;
  devnetMemoText: string;
}

export interface DevnetMemoReceiptPreview {
  memoText: string;
  memoByteLength: number;
  rpcEndpoint: string;
  blockhash: string | null;
  lastValidBlockHeight: number | null;
  slot: number | null;
  estimatedFeeLamports: number;
  estimatedFeeUsd: number;
  serializedBase64: string | null;
  signature: string | null;
  explorerUrl: string | null;
  status: 'ready' | 'preflight-verified' | 'sent' | 'error';
  message: string;
}
