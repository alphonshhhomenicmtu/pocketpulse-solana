import { describe, expect, it, vi } from 'vitest';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import {
  BASE_TX_FEE_LAMPORTS,
  buildDevnetMemoTransaction,
  deriveAssociatedTokenAddress,
  fetchWalletHoldings,
  isValidSolanaAddress,
  preflightDevnetMemoReceipt,
  shortenAddress,
} from '../src/solana-client';
import {
  DEFAULT_MERCHANT_ADDRESS,
  MEMO_PROGRAM_ID_STR,
  SOL_NATIVE_MINT,
  USDC_MAINNET_MINT,
} from '../src/token-registry';

describe('solana-client', () => {
  const validOwner = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg';
  const pyusdMint = '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo';

  it('validates real Base58 Solana addresses and rejects malformed strings', () => {
    expect(isValidSolanaAddress(validOwner)).toBe(true);
    expect(isValidSolanaAddress(DEFAULT_MERCHANT_ADDRESS)).toBe(true);
    expect(isValidSolanaAddress(`  ${validOwner}  `)).toBe(true);

    expect(isValidSolanaAddress('')).toBe(false);
    expect(isValidSolanaAddress('0x1234567890abcdef1234567890abcdef12345678')).toBe(false);
    expect(isValidSolanaAddress('too-short')).toBe(false);
    expect(isValidSolanaAddress('0OIlInvalidBase58Chars11111111111111111111')).toBe(false);
  });

  it('shortens long addresses while preserving short labels', () => {
    expect(shortenAddress(validOwner)).toBe('vine...KPTg');
    expect(shortenAddress('short')).toBe('short');
  });

  it('derives deterministic ATAs and distinguishes SPL Token vs Token-2022 programs', () => {
    const ataClassic1 = deriveAssociatedTokenAddress(validOwner, USDC_MAINNET_MINT, 'spl-token');
    const ataClassic2 = deriveAssociatedTokenAddress(validOwner, USDC_MAINNET_MINT, 'spl-token');
    expect(ataClassic1.toBase58()).toBe(ataClassic2.toBase58());
    expect(isValidSolanaAddress(ataClassic1.toBase58())).toBe(true);

    const pyusdClassic = deriveAssociatedTokenAddress(validOwner, pyusdMint, 'spl-token');
    const pyusdToken2022 = deriveAssociatedTokenAddress(validOwner, pyusdMint, 'spl-token-2022');
    expect(pyusdToken2022.toBase58()).not.toBe(pyusdClassic.toBase58());
  });

  it('fetches native SOL + SPL balances in chunked getMultipleAccounts batches', async () => {
    const calls: string[][] = [];
    const mockFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body)) as { params: [string[], unknown] };
      const batch = parsed.params[0];
      calls.push(batch);

      const values = batch.map((pubkey) => {
        if (pubkey === validOwner) {
          return { lamports: 2.5 * LAMPORTS_PER_SOL, data: ['', 'base64'] };
        }
        // Return a mock USDC balance on the second entry of the first batch.
        if (calls.length === 1 && pubkey === batch[1]) {
          return {
            lamports: 2_039_280,
            data: {
              parsed: {
                info: {
                  tokenAmount: { uiAmount: 420.5, uiAmountString: '420.50' },
                },
              },
            },
          };
        }
        return null;
      });

      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: { context: { slot: 477755500 }, value: values },
        }),
        { status: 200 },
      );
    });

    const result = await fetchWalletHoldings(validOwner, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      chunkSize: 6,
    });

    expect(calls.length).toBe(3); // 13 accounts (SOL + 12 SPL) chunked into 6 + 6 + 1
    expect(calls.every((batch) => batch.length <= 6)).toBe(true);
    expect(result.slot).toBe(477755500);
    expect(result.holdings).toEqual([
      { mint: SOL_NATIVE_MINT, symbol: 'SOL', amount: 2.5 },
      { mint: USDC_MAINNET_MINT, symbol: 'USDC', amount: 420.5 },
    ]);
  });

  it('rejects invalid addresses before hitting network', async () => {
    const mockFetch = vi.fn();
    await expect(
      fetchWalletHoldings('bad-address', { fetchImpl: mockFetch as unknown as typeof fetch }),
    ).rejects.toThrow(/valid Solana wallet address/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('surfaces RPC error responses cleanly', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ jsonrpc: '2.0', error: { code: -32005, message: 'Rate limited' } }), {
        status: 200,
      }),
    );

    await expect(
      fetchWalletHoldings(validOwner, { fetchImpl: mockFetch as unknown as typeof fetch }),
    ).rejects.toThrow(/Rate limited/);
  });

  it('builds a valid Solana Devnet Memo Program transaction', () => {
    const blockhash = '8yAni6AcqtXYadeb6PyRHWi25BKm2GzBVf9EZZtYENiZ';
    const memo = 'pocketpulse:v1|item=Coffee|usdc=6.75|pay=0.12 SOL|fee_cents=1';
    const tx = buildDevnetMemoTransaction(validOwner, memo, blockhash);

    expect(tx.feePayer?.toBase58()).toBe(validOwner);
    expect(tx.recentBlockhash).toBe(blockhash);
    expect(tx.instructions).toHaveLength(1);
    expect(tx.instructions[0].programId.toBase58()).toBe(MEMO_PROGRAM_ID_STR);
    expect(tx.instructions[0].data.toString('utf8')).toBe(memo);
    expect(tx.serializeMessage().toString('base64').length).toBeGreaterThan(20);
  });

  it('preflights live Devnet blockhash and serializes receipt message cleanly', async () => {
    const blockhash = '8yAni6AcqtXYadeb6PyRHWi25BKm2GzBVf9EZZtYENiZ';
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: {
            context: { slot: 529723633 },
            value: { blockhash, lastValidBlockHeight: 516779845 },
          },
        }),
        { status: 200 },
      ),
    );

    const preview = await preflightDevnetMemoReceipt(
      'pocketpulse:v1|item=Dinner|usdc=48.50|pay=0.86 SOL|fee_cents=7',
      60,
      {
        payerAddress: validOwner,
        fetchImpl: mockFetch as unknown as typeof fetch,
      },
    );

    expect(preview.status).toBe('preflight-verified');
    expect(preview.blockhash).toBe(blockhash);
    expect(preview.slot).toBe(529723633);
    expect(preview.estimatedFeeLamports).toBe(BASE_TX_FEE_LAMPORTS);
    expect(preview.serializedBase64).toBeTruthy();
  });

  it('handles Devnet RPC errors cleanly during receipt preflight', async () => {
    const mockFetch = vi.fn(async () => new Response('Unavailable', { status: 503 }));
    const preview = await preflightDevnetMemoReceipt('pocketpulse:v1|item=Test', 60, {
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(preview.status).toBe('error');
    expect(preview.blockhash).toBeNull();
    expect(preview.message).toContain('HTTP 503');
  });

  it('rejects empty or oversized (>566 UTF-8 byte) memos in buildDevnetMemoTransaction', () => {
    const blockhash = '8yAni6AcqtXYadeb6PyRHWi25BKm2GzBVf9EZZtYENiZ';
    expect(() => buildDevnetMemoTransaction(validOwner, '', blockhash)).toThrow(/566 UTF-8 bytes/);
    expect(() => buildDevnetMemoTransaction(validOwner, 'x'.repeat(567), blockhash)).toThrow(/566 UTF-8 bytes/);
  });
});
