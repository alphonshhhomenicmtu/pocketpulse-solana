import { getTokenByMint, getTokenBySymbol } from './token-registry';
import type {
  DigestHoldingRow,
  DisplayCurrency,
  HealthBand,
  MarketSnapshot,
  WalletHealthReport,
  WalletHoldingInput,
  WeeklyWalletDigest,
} from './types';

export function formatFiat(amount: number, currency: DisplayCurrency): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  if (currency === 'JPY') {
    const rounded = Math.round(abs);
    return `${sign}¥${rounded.toLocaleString('en-US')}`;
  }

  const symbol = currency === 'EUR' ? '€' : '$';
  const decimals = abs > 0 && abs < 1 ? 2 : 2;
  return `${sign}${symbol}${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatSignedFiat(amount: number, currency: DisplayCurrency): string {
  if (Math.abs(amount) < (currency === 'JPY' ? 0.5 : 0.005)) {
    return formatFiat(0, currency);
  }
  return amount > 0 ? `+${formatFiat(amount, currency)}` : formatFiat(amount, currency);
}

export function formatSignedPct(pct: number): string {
  if (!Number.isFinite(pct) || Math.abs(pct) < 0.05) {
    return '0.0%';
  }
  const prefix = pct > 0 ? '+' : '';
  return `${prefix}${pct.toFixed(1)}%`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function evaluateWalletHealth(holdings: DigestHoldingRow[]): WalletHealthReport {
  if (holdings.length === 0) {
    return {
      score: 100,
      band: 'strong',
      label: 'Ready to Start',
      largestHoldingSymbol: null,
      largestHoldingSharePct: 0,
      steadySharePct: 0,
      volatileSharePct: 0,
      headlineTip: 'No tracked balances found yet. Try a sample wallet or load another address.',
      tips: ['Start with a digital dollar cushion like USDC or USDY before adding higher-swing tokens.'],
    };
  }

  const sorted = [...holdings].sort((a, b) => b.valueUsd - a.valueUsd);
  const largest = sorted[0];
  const largestShare = largest.sharePct;

  const steadyShare = holdings
    .filter((h) => h.riskTier === 'steady')
    .reduce((acc, h) => acc + h.sharePct, 0);

  const volatileShare = holdings
    .filter((h) => h.riskTier === 'volatile')
    .reduce((acc, h) => acc + h.sharePct, 0);

  const largestVolatile = sorted.find((h) => h.riskTier === 'volatile') ?? null;
  const largestNonSteady = sorted.find((h) => h.riskTier !== 'steady') ?? null;

  let score = 92;

  // Penalize high single-asset concentration when that asset is not a steady digital dollar.
  if (largestNonSteady && largestNonSteady.sharePct > 35) {
    const excess = largestNonSteady.sharePct - 35;
    const multiplier = largestNonSteady.riskTier === 'volatile' ? 0.95 : 0.55;
    score -= excess * multiplier;
  }

  // Penalize heavy volatile-token exposure.
  if (volatileShare > 25) {
    score -= (volatileShare - 25) * 0.5;
  }

  // Reward having a sensible steady cushion; nudge if almost zero cushion when holding risky assets.
  if (steadyShare >= 20 && steadyShare <= 80) {
    score += 6;
  } else if (steadyShare < 10 && volatileShare + (largestNonSteady?.sharePct ?? 0) > 50) {
    score -= 14;
  }

  // Mild bonus for holding at least 3 distinct meaningful assets (>3% each).
  const meaningfulCount = holdings.filter((h) => h.sharePct >= 3).length;
  if (meaningfulCount >= 4) {
    score += 4;
  } else if (meaningfulCount === 1 && largest.riskTier !== 'steady') {
    score -= 12;
  }

  const finalScore = Math.round(clamp(score, 12, 98));
  let band: HealthBand = 'strong';
  let label = 'Well Balanced';
  if (finalScore < 48) {
    band = 'caution';
    label = 'High Swing Risk';
  } else if (finalScore < 75) {
    band = 'moderate';
    label = 'Moderate Concentration';
  }

  const tips: string[] = [];
  let headlineTip = '';

  if (largestVolatile && largestVolatile.sharePct >= 50) {
    headlineTip = `${Math.round(largestVolatile.sharePct)}% in one volatile token (${largestVolatile.symbol}); consider setting a target cap.`;
    tips.push(headlineTip);
  } else if (largestNonSteady && largestNonSteady.sharePct >= 55) {
    headlineTip = `${Math.round(largestNonSteady.sharePct)}% of your wallet sits in ${largestNonSteady.symbol}; spreading across steady digital dollars softens weekly swings.`;
    tips.push(headlineTip);
  } else if (volatileShare >= 55) {
    headlineTip = `${Math.round(volatileShare)}% of your money is in fast-moving tokens; keep a steady dollar buffer for everyday bills.`;
    tips.push(headlineTip);
  } else if (steadyShare >= 85) {
    headlineTip = `${Math.round(steadyShare)}% is parked in steady digital dollars and Treasuries, keeping things calm week-to-week.`;
    tips.push(headlineTip);
  } else {
    headlineTip = `Steady cushion of ${Math.round(steadyShare)}% helps smooth out weekly price swings.`;
    tips.push(headlineTip);
  }

  if (steadyShare < 15 && holdings.length > 0) {
    tips.push(
      `Only ${Math.round(steadyShare)}% is in steady digital dollars (like USDC or USDY). Keeping 20–30% steady makes everyday spending easier.`,
    );
  }

  if (meaningfulCount >= 4 && band === 'strong') {
    tips.push(`Spread across ${meaningfulCount} distinct holdings so no single price drop dominates your week.`);
  } else if (largest.sharePct >= 60 && largest.riskTier !== 'steady') {
    tips.push(`Trimming ${largest.symbol} closer to 40% would cut single-coin risk right away.`);
  }

  return {
    score: finalScore,
    band,
    label,
    largestHoldingSymbol: largest.symbol,
    largestHoldingSharePct: largestShare,
    steadySharePct: steadyShare,
    volatileSharePct: volatileShare,
    headlineTip,
    tips,
  };
}

export function buildWeeklyWalletDigest(params: {
  walletLabel: string;
  walletAddress: string;
  holdingsInput: readonly WalletHoldingInput[];
  snapshot: MarketSnapshot;
  currency: DisplayCurrency;
}): WeeklyWalletDigest {
  const { walletLabel, walletAddress, holdingsInput, snapshot, currency } = params;
  const fxRate = snapshot.fxRates[currency] ?? 1;

  // Consolidate duplicate mints cleanly and skip zero/negative inputs.
  const mergedAmounts = new Map<string, { amount: number; symbolHint: string }>();
  for (const h of holdingsInput) {
    if (!Number.isFinite(h.amount) || h.amount <= 0) continue;
    const key = h.mint.trim();
    const prev = mergedAmounts.get(key);
    mergedAmounts.set(key, {
      amount: (prev?.amount ?? 0) + h.amount,
      symbolHint: h.symbol,
    });
  }

  const rawRows: Omit<DigestHoldingRow, 'sharePct'>[] = [];

  for (const [mint, entry] of mergedAmounts.entries()) {
    const token = getTokenByMint(mint) ?? getTokenBySymbol(entry.symbolHint);
    if (!token) continue;

    const spot = snapshot.spotById[token.coingeckoId];
    const onchain = snapshot.onchainByMint[token.mint];
    const priceUsd = spot?.priceUsd ?? onchain?.dexPriceUsd ?? 0;
    if (priceUsd <= 0) continue;

    const change24hPct = spot?.change24hPct ?? 0;
    const change7dPct = spot?.change7dPct ?? 0;
    const valueUsd = entry.amount * priceUsd;
    const denom = Math.max(0.01, 1 + change7dPct / 100);
    const priorValueUsd = valueUsd / denom;
    const weeklyDeltaUsd = valueUsd - priorValueUsd;

    rawRows.push({
      symbol: token.symbol,
      name: token.name,
      plainLabel: token.plainLabel,
      mint: token.mint,
      category: token.category,
      riskTier: token.riskTier,
      accentColor: token.accentColor,
      amount: entry.amount,
      priceUsd,
      valueUsd,
      valueDisplay: valueUsd * fxRate,
      change24hPct,
      change7dPct,
      weeklyDeltaUsd,
      weeklyDeltaDisplay: weeklyDeltaUsd * fxRate,
      sparkline7d: spot?.sparkline7d ?? [],
    });
  }

  const totalValueUsd = rawRows.reduce((sum, r) => sum + r.valueUsd, 0);
  const weeklyDeltaUsd = rawRows.reduce((sum, r) => sum + r.weeklyDeltaUsd, 0);
  const priorWeekValueUsd = Math.max(0, totalValueUsd - weeklyDeltaUsd);
  const weeklyDeltaPct = priorWeekValueUsd > 0 ? (weeklyDeltaUsd / priorWeekValueUsd) * 100 : 0;

  const holdings: DigestHoldingRow[] = rawRows
    .map((r) => ({
      ...r,
      sharePct: totalValueUsd > 0 ? (r.valueUsd / totalValueUsd) * 100 : 0,
    }))
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const totalValueDisplay = totalValueUsd * fxRate;
  const weeklyDeltaDisplay = weeklyDeltaUsd * fxRate;

  // Only call out meaningful price movers (>= 0.25% move) so stablecoin micro-ticks never show up as "winners" or "losers".
  const gainers = holdings
    .filter((h) => h.change7dPct >= 0.25 && h.weeklyDeltaUsd > 0.1)
    .sort((a, b) => b.weeklyDeltaUsd - a.weeklyDeltaUsd);
  const losers = holdings
    .filter((h) => h.change7dPct <= -0.25 && h.weeklyDeltaUsd < -0.1)
    .sort((a, b) => a.weeklyDeltaUsd - b.weeklyDeltaUsd);

  const biggestWinner = gainers[0] ?? null;
  const biggestLoser = losers[0] ?? null;

  const health = evaluateWalletHealth(holdings);

  let headline = '';
  const storyParagraphs: string[] = [];

  if (holdings.length === 0) {
    headline = `No tracked tokens found in ${walletLabel} right now.`;
    storyParagraphs.push(
      'This address currently holds zero balance across the 13 consumer tokens PocketPulse tracks (SOL, USDC, PYUSD, USDS, USDY, staked SOL, tokenized stocks, gold, JUP, and BONK).',
    );
    storyParagraphs.push(
      'Try switching to one of the three live sample wallets above to see how your weekly financial story reads.',
    );
  } else {
    const absPct = Math.abs(weeklyDeltaPct);
    const totalFmt = formatFiat(totalValueDisplay, currency);
    const deltaAbsFmt = formatFiat(Math.abs(weeklyDeltaDisplay), currency);

    if (absPct < 0.35) {
      headline = `Calm week: your wallet held steady around ${totalFmt}.`;
    } else if (weeklyDeltaUsd > 0) {
      headline = `Up ${deltaAbsFmt} (${formatSignedPct(weeklyDeltaPct)}) this week, now at ${totalFmt}.`;
    } else {
      headline = `Down ${deltaAbsFmt} (${formatSignedPct(weeklyDeltaPct)}) this week, now at ${totalFmt}.`;
    }

    // Sentence 1: movers in plain English.
    if (biggestWinner && biggestLoser) {
      storyParagraphs.push(
        `${biggestWinner.name} (${biggestWinner.symbol}) was your brightest spot, adding ${formatFiat(
          biggestWinner.weeklyDeltaDisplay,
          currency,
        )} (${formatSignedPct(biggestWinner.change7dPct)}), while ${biggestLoser.name} (${biggestLoser.symbol}) pulled back ${formatFiat(
          Math.abs(biggestLoser.weeklyDeltaDisplay),
          currency,
        )} (${formatSignedPct(biggestLoser.change7dPct)}).`,
      );
    } else if (biggestWinner) {
      storyParagraphs.push(
        `${biggestWinner.name} (${biggestWinner.symbol}) led your week, adding ${formatFiat(
          biggestWinner.weeklyDeltaDisplay,
          currency,
        )} (${formatSignedPct(biggestWinner.change7dPct)}) with no major drags across the rest of your wallet.`,
      );
    } else if (biggestLoser) {
      storyParagraphs.push(
        `${biggestLoser.name} (${biggestLoser.symbol}) drove most of the dip, sliding ${formatFiat(
          Math.abs(biggestLoser.weeklyDeltaDisplay),
          currency,
        )} (${formatSignedPct(biggestLoser.change7dPct)}) over the past seven days.`,
      );
    } else {
      storyParagraphs.push(
        'Every holding stayed close to last week’s value, keeping your day-to-day purchasing power predictable.',
      );
    }

    // Sentence 2: steady vs swing balance in plain language.
    if (health.steadySharePct >= 45) {
      storyParagraphs.push(
        `About ${Math.round(health.steadySharePct)}% of your balance sits in steady digital dollars and U.S. Treasury tokens, which kept your overall week much calmer than the wider market.`,
      );
    } else if (health.volatileSharePct >= 50) {
      storyParagraphs.push(
        `Roughly ${Math.round(health.volatileSharePct)}% of your wallet rides on high-swing coins, so weekly moves feel sharper than a balanced savings mix.`,
      );
    } else {
      storyParagraphs.push(
        `Your biggest position is ${holdings[0].name} (${Math.round(holdings[0].sharePct)}% of total), paired with a ${Math.round(
          health.steadySharePct,
        )}% steady-dollar cushion.`,
      );
    }

    // Sentence 3: practical everyday spending/saving note (distinct from Health Card headlineTip).
    const steadyUsd = holdings
      .filter((h) => h.riskTier === 'steady')
      .reduce((acc, h) => acc + h.valueUsd, 0);
    if (steadyUsd >= 100) {
      storyParagraphs.push(
        `You have ${formatFiat(steadyUsd * fxRate, currency)} sitting in ready digital dollars and Treasuries, so everyday bills do not require selling volatile coins on a down week.`,
      );
    } else {
      storyParagraphs.push(
        'If you plan to pay everyday bills from this wallet soon, parking a modest slice in USDC keeps checkout amounts predictable.',
      );
    }
  }

  const summaryLines = [
    `PocketPulse Weekly Wallet Digest: ${walletLabel}`,
    `Total Balance: ${formatFiat(totalValueDisplay, currency)} (${formatSignedFiat(weeklyDeltaDisplay, currency)} / ${formatSignedPct(weeklyDeltaPct)} over 7 days)`,
    `Health Score: ${health.score}/100 (${health.label})`,
    '',
    headline,
    ...storyParagraphs,
    '',
    'Top Holdings:',
    ...holdings.slice(0, 5).map(
      (h) =>
        `- ${h.symbol} (${h.plainLabel}): ${formatFiat(h.valueDisplay, currency)} (${Math.round(h.sharePct)}%) | 7d ${formatSignedPct(h.change7dPct)}`,
    ),
    '',
    'Data provided by CoinGecko (https://www.coingecko.com/)',
  ];

  return {
    walletLabel,
    walletAddress,
    currency,
    fxRate,
    generatedAt: snapshot.fetchedAt,
    totalValueUsd,
    totalValueDisplay,
    priorWeekValueUsd,
    weeklyDeltaUsd,
    weeklyDeltaDisplay,
    weeklyDeltaPct,
    headline,
    storyParagraphs,
    biggestWinner,
    biggestLoser,
    health,
    holdings,
    plainTextSummary: summaryLines.join('\n'),
  };
}
