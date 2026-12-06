import {
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import {
  ASSOCIATED_TOKEN_PROGRAM_ID_STR,
  MEMO_PROGRAM_ID_STR,
  SOL_NATIVE_MINT,
  TOKEN_2022_PROGRAM_ID_STR,
  TOKEN_PROGRAM_ID_STR,
  TRACKED_TOKENS,
} from './token-registry';
import type {
  DevnetMemoReceiptPreview,
  TokenProgramKind,
  TrackedToken,
  WalletHoldingInput,
} from './types';

export const DEFAULT_MAINNET_RPC = 'https://solana-rpc.publicnode.com';
export const DEFAULT_DEVNET_RPC = 'https://api.devnet.solana.com';
export const BASE_TX_FEE_LAMPORTS = 5_000;
export const MAX_MEMO_UTF8_BYTES = 566;

const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Validates that a string is a properly formatted 32-byte Base58 Solana public key.
 */
export function isValidSolanaAddress(address: string): boolean {
  const trimmed = address.trim();
  if (!BASE58_REGEX.test(trimmed)) {
    return false;
  }
  try {
    const key = new PublicKey(trimmed);
    return key.toBytes().length === 32 && key.toBase58() === trimmed;
  } catch {
    return false;
  }
}

export function shortenAddress(address: string, head = 4, tail = 4): string {
  const trimmed = address.trim();
  if (trimmed.length <= head + tail + 3) return trimmed;
  return `${trimmed.slice(0, head)}...${trimmed.slice(-tail)}`;
}

/**
 * Deterministically derives a Solana Associated Token Account (ATA) PDA for either
 * classic SPL Token or SPL Token-2022 mints.
 */
export function deriveAssociatedTokenAddress(
  ownerAddress: string,
  mintAddress: string,
  program: Exclude<TokenProgramKind, 'native'> = 'spl-token',
): PublicKey {
  const owner = new PublicKey(ownerAddress);
  const mint = new PublicKey(mintAddress);
  const tokenProgram = new PublicKey(
    program === 'spl-token-2022' ? TOKEN_2022_PROGRAM_ID_STR : TOKEN_PROGRAM_ID_STR,
  );
  const ataProgram = new PublicKey(ASSOCIATED_TOKEN_PROGRAM_ID_STR);

  const [ata] = PublicKey.findProgramAddressSync(
    [owner.toBytes(), tokenProgram.toBytes(), mint.toBytes()],
    ataProgram,
  );
  return ata;
}

interface RpcAccountValue {
  lamports?: number;
  data?:
    | [string, string]
    | {
        parsed?: {
          info?: {
            tokenAmount?: {
              uiAmount?: number | null;
              uiAmountString?: string;
            };
          };
        };
      };
}

interface RpcMultipleAccountsResponse {
  result?: {
    context?: { slot?: number };
    value?: (RpcAccountValue | null)[];
  };
  error?: { code?: number; message?: string };
}

function parseTokenUiAmount(account: RpcAccountValue | null): number {
  if (!account || !account.data || Array.isArray(account.data)) {
    return 0;
  }
  const tokenAmount = account.data.parsed?.info?.tokenAmount;
  if (!tokenAmount) return 0;
  if (typeof tokenAmount.uiAmountString === 'string') {
    const parsed = Number(tokenAmount.uiAmountString);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (typeof tokenAmount.uiAmount === 'number' && Number.isFinite(tokenAmount.uiAmount) && tokenAmount.uiAmount > 0) {
    return tokenAmount.uiAmount;
  }
  return 0;
}

export interface WalletFetchResult {
  address: string;
  slot: number | null;
  holdings: WalletHoldingInput[];
  rpcEndpoint: string;
}

/**
 * Fetches live native SOL and all tracked SPL / Token-2022 balances for any Solana wallet
 * using chunked non-indexed `getMultipleAccounts` RPC calls (browser CORS-safe, zero API keys).
 */
export async function fetchWalletHoldings(
  ownerAddress: string,
  options: {
    rpcEndpoint?: string;
    fetchImpl?: typeof fetch;
    tokens?: readonly TrackedToken[];
    chunkSize?: number;
  } = {},
): Promise<WalletFetchResult> {
  const trimmed = ownerAddress.trim();
  if (!isValidSolanaAddress(trimmed)) {
    throw new Error('Please enter a valid Solana wallet address (32-44 Base58 characters).');
  }

  const rpcEndpoint = options.rpcEndpoint?.trim() || DEFAULT_MAINNET_RPC;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const tracked = options.tokens ?? TRACKED_TOKENS;
  const chunkSize = Math.max(1, Math.min(options.chunkSize ?? 6, 10));

  const splTokens = tracked.filter(
    (t): t is TrackedToken & { program: Exclude<TokenProgramKind, 'native'> } =>
      t.program !== 'native',
  );

  const targets: Array<{ kind: 'sol' } | { kind: 'spl'; token: TrackedToken; ata: string }> = [
    { kind: 'sol' },
    ...splTokens.map((token) => ({
      kind: 'spl' as const,
      token,
      ata: deriveAssociatedTokenAddress(trimmed, token.mint, token.program).toBase58(),
    })),
  ];

  const pubkeys = targets.map((entry) => (entry.kind === 'sol' ? trimmed : entry.ata));
  const accountValues: (RpcAccountValue | null)[] = [];
  let latestSlot: number | null = null;

  for (let i = 0; i < pubkeys.length; i += chunkSize) {
    const batch = pubkeys.slice(i, i + chunkSize);
    const res = await fetchFn(rpcEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: i + 1,
        method: 'getMultipleAccounts',
        params: [batch, { encoding: 'jsonParsed', commitment: 'confirmed' }],
      }),
    });

    if (!res.ok) {
      throw new Error(`Solana RPC returned HTTP ${res.status}.`);
    }

    const body = (await res.json()) as RpcMultipleAccountsResponse;
    if (body.error) {
      throw new Error(body.error.message || 'Solana RPC rejected the request.');
    }

    if (typeof body.result?.context?.slot === 'number') {
      latestSlot = body.result.context.slot;
    }

    const values = body.result?.value ?? [];
    for (let j = 0; j < batch.length; j += 1) {
      accountValues.push(values[j] ?? null);
    }
  }

  const holdings: WalletHoldingInput[] = [];
  targets.forEach((target, idx) => {
    const account = accountValues[idx] ?? null;
    if (target.kind === 'sol') {
      const lamports = account?.lamports ?? 0;
      const solAmount = lamports / LAMPORTS_PER_SOL;
      if (solAmount > 0) {
        holdings.push({
          mint: SOL_NATIVE_MINT,
          symbol: 'SOL',
          amount: solAmount,
        });
      }
      return;
    }

    const uiAmount = parseTokenUiAmount(account);
    if (uiAmount > 0) {
      holdings.push({
        mint: target.token.mint,
        symbol: target.token.symbol,
        amount: uiAmount,
      });
    }
  });

  return {
    address: trimmed,
    slot: latestSlot,
    holdings,
    rpcEndpoint,
  };
}

/**
 * Builds an unsigned Solana Transaction containing a single UTF-8 Memo instruction
 * suitable for Devnet receipt testing with Phantom or Solflare.
 */
export function buildDevnetMemoTransaction(
  payerAddress: string,
  memoText: string,
  recentBlockhash: string,
): Transaction {
  if (!isValidSolanaAddress(payerAddress)) {
    throw new Error('Payer address must be a valid Solana public key.');
  }

  const payer = new PublicKey(payerAddress);
  const memoProgramId = new PublicKey(MEMO_PROGRAM_ID_STR);
  const data = Buffer.from(memoText, 'utf8');
  if (data.length === 0 || data.length > MAX_MEMO_UTF8_BYTES) {
    throw new Error(
      `Solana Memo receipt must be between 1 and ${MAX_MEMO_UTF8_BYTES} UTF-8 bytes (got ${data.length}).`,
    );
  }

  const instruction = new TransactionInstruction({
    keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
    programId: memoProgramId,
    data,
  });

  const tx = new Transaction({
    feePayer: payer,
    recentBlockhash,
  });
  tx.add(instruction);
  return tx;
}

interface DevnetBlockhashRpcResponse {
  result?: {
    context?: { slot?: number };
    value?: {
      blockhash?: string;
      lastValidBlockHeight?: number;
    };
  };
  error?: { message?: string };
}

/**
 * Fetches a live Solana Devnet blockhash and compiles a verifiable Memo test receipt payload.
 */
export async function preflightDevnetMemoReceipt(
  memoText: string,
  solPriceUsd: number,
  options: {
    devnetRpcEndpoint?: string;
    payerAddress?: string;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<DevnetMemoReceiptPreview> {
  const rpcEndpoint = options.devnetRpcEndpoint?.trim() || DEFAULT_DEVNET_RPC;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const memoBytes = Buffer.from(memoText, 'utf8');
  const estimatedFeeUsd = (BASE_TX_FEE_LAMPORTS / LAMPORTS_PER_SOL) * Math.max(solPriceUsd, 0);

  try {
    const res = await fetchFn(rpcEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getLatestBlockhash',
        params: [{ commitment: 'confirmed' }],
      }),
    });

    if (!res.ok) {
      throw new Error(`Devnet RPC returned HTTP ${res.status}`);
    }

    const body = (await res.json()) as DevnetBlockhashRpcResponse;
    const blockhash = body.result?.value?.blockhash ?? null;
    const lastValidBlockHeight = body.result?.value?.lastValidBlockHeight ?? null;
    const slot = body.result?.context?.slot ?? null;

    if (!blockhash) {
      throw new Error(body.error?.message || 'Could not retrieve a live Devnet blockhash.');
    }

    const payer =
      options.payerAddress && isValidSolanaAddress(options.payerAddress)
        ? options.payerAddress
        : '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T';

    const tx = buildDevnetMemoTransaction(payer, memoText, blockhash);
    const serializedBase64 = tx.serializeMessage().toString('base64');

    return {
      memoText,
      memoByteLength: memoBytes.length,
      rpcEndpoint,
      blockhash,
      lastValidBlockHeight,
      slot,
      estimatedFeeLamports: BASE_TX_FEE_LAMPORTS,
      estimatedFeeUsd,
      serializedBase64,
      signature: null,
      explorerUrl: null,
      status: 'preflight-verified',
      message: `Live Devnet blockhash fetched at slot ${slot ?? 'latest'}. Ready to sign in a Devnet wallet.`,
    };
  } catch (err) {
    return {
      memoText,
      memoByteLength: memoBytes.length,
      rpcEndpoint,
      blockhash: null,
      lastValidBlockHeight: null,
      slot: null,
      estimatedFeeLamports: BASE_TX_FEE_LAMPORTS,
      estimatedFeeUsd,
      serializedBase64: null,
      signature: null,
      explorerUrl: null,
      status: 'error',
      message: `Devnet RPC preflight failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export interface BrowserSolanaProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  publicKey?: { toBase58(): string };
  connect: () => Promise<{ publicKey?: { toBase58(): string } } | void>;
  disconnect: () => Promise<void>;
  signAndSendTransaction?: (
    transaction: Transaction,
  ) => Promise<{ signature: string } | string>;
}

export type BrowserWalletKind = 'phantom' | 'solflare';

export function getBrowserWalletProvider(kind: BrowserWalletKind): BrowserSolanaProvider | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    phantom?: { solana?: BrowserSolanaProvider };
    solana?: BrowserSolanaProvider;
    solflare?: BrowserSolanaProvider;
  };

  if (kind === 'phantom') {
    if (win.phantom?.solana?.isPhantom) return win.phantom.solana;
    if (win.solana?.isPhantom) return win.solana;
    return null;
  }

  if (kind === 'solflare') {
    if (win.solflare?.isSolflare) return win.solflare;
    return null;
  }

  return null;
}

export async function connectBrowserWallet(kind: BrowserWalletKind): Promise<string> {
  const provider = getBrowserWalletProvider(kind);
  if (!provider) {
    throw new Error(
      kind === 'phantom'
        ? 'Phantom browser extension not detected. Install Phantom or paste any Solana address below.'
        : 'Solflare browser extension not detected. Install Solflare or paste any Solana address below.',
    );
  }
  const result = await provider.connect();
  const address = result && 'publicKey' in result && result.publicKey
    ? result.publicKey.toBase58()
    : provider.publicKey?.toBase58();
  if (!address || !isValidSolanaAddress(address)) {
    throw new Error('Wallet connected but did not return a valid public key.');
  }
  return address;
}

export async function sendDevnetMemoWithBrowserWallet(
  kind: BrowserWalletKind,
  payerAddress: string,
  memoText: string,
  solPriceUsd: number,
  devnetRpcEndpoint = DEFAULT_DEVNET_RPC,
): Promise<DevnetMemoReceiptPreview> {
  const provider = getBrowserWalletProvider(kind);
  const preflight = await preflightDevnetMemoReceipt(memoText, solPriceUsd, {
    devnetRpcEndpoint,
    payerAddress,
  });

  if (preflight.status !== 'preflight-verified' || !preflight.blockhash) {
    return preflight;
  }

  if (!provider || typeof provider.signAndSendTransaction !== 'function') {
    return {
      ...preflight,
      status: 'error',
      message: 'Connected wallet does not expose signAndSendTransaction. Switch your wallet to Devnet and try again.',
    };
  }

  try {
    const tx = buildDevnetMemoTransaction(payerAddress, memoText, preflight.blockhash);
    const result = await provider.signAndSendTransaction(tx);
    const signature = typeof result === 'string' ? result : result.signature;
    return {
      ...preflight,
      signature,
      explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
      status: 'sent',
      message: 'Devnet test receipt sent onchain. Verify it on Solana Explorer.',
    };
  } catch (err) {
    return {
      ...preflight,
      status: 'error',
      message: `Wallet cancelled or rejected Devnet memo: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
