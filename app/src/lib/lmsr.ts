// LMSR (Logarithmic Market Scoring Rule) pricing, matching the on-chain
// CrowdMarkets program. All quantities in lamports.
//   b (liquidity parameter) = 100,000,000 lamports (0.1 SOL)
//   YES price = exp(q_yes/b) / (exp(q_yes/b) + exp(q_no/b))
//   Cost function C = b * ln(exp(q_yes/b) + exp(q_no/b))
// 1 share = 1 lamport of payout if its outcome wins.

export const LMSR_B = 100_000_000; // lamports
export const LAMPORTS_PER_SOL = 1_000_000_000;

/** Numerically stable log(exp(a) + exp(b)). */
function logSumExp(a: number, b: number): number {
  const m = Math.max(a, b);
  return m + Math.log(Math.exp(a - m) + Math.exp(b - m));
}

/** LMSR cost function C(q_yes, q_no). */
export function lmsrCost(qYes: number, qNo: number, b = LMSR_B): number {
  return b * logSumExp(qYes / b, qNo / b);
}

/** YES price in [0, 1]. */
export function yesPrice(qYes: number, qNo: number, b = LMSR_B): number {
  const a = qYes / b;
  const c = qNo / b;
  const m = Math.max(a, c);
  const ey = Math.exp(a - m);
  const en = Math.exp(c - m);
  return ey / (ey + en);
}

/** NO price in [0, 1]. */
export function noPrice(qYes: number, qNo: number, b = LMSR_B): number {
  return 1 - yesPrice(qYes, qNo, b);
}

/** Cost in lamports to BUY `shares` of `outcome` (1 = YES, 2 = NO). */
export function buyCost(
  qYes: number,
  qNo: number,
  outcome: 1 | 2,
  shares: number,
  b = LMSR_B,
): number {
  const before = lmsrCost(qYes, qNo, b);
  const after =
    outcome === 1
      ? lmsrCost(qYes + shares, qNo, b)
      : lmsrCost(qYes, qNo + shares, b);
  return Math.max(0, Math.round(after - before));
}

/** Proceeds in lamports from SELLING `shares` of `outcome`. */
export function sellProceeds(
  qYes: number,
  qNo: number,
  outcome: 1 | 2,
  shares: number,
  b = LMSR_B,
): number {
  const before = lmsrCost(qYes, qNo, b);
  const after =
    outcome === 1
      ? lmsrCost(qYes - shares, qNo, b)
      : lmsrCost(qYes, qNo - shares, b);
  return Math.max(0, Math.round(before - after));
}

/** Average price per share paid for a buy (lamports per share, 0..1 SOL). */
export function avgBuyPrice(
  qYes: number,
  qNo: number,
  outcome: 1 | 2,
  shares: number,
  b = LMSR_B,
): number {
  if (shares <= 0) return outcome === 1 ? yesPrice(qYes, qNo, b) : noPrice(qYes, qNo, b);
  return buyCost(qYes, qNo, outcome, shares, b) / shares;
}

// ---------- formatting helpers ----------

export function formatSol(lamports: number, digits = 4): string {
  return (lamports / LAMPORTS_PER_SOL).toFixed(digits);
}

export function formatPrice(p: number): string {
  return `${(p * 100).toFixed(1)}%`;
}

export function formatLamportsShort(lamports: number): string {
  const sol = lamports / LAMPORTS_PER_SOL;
  if (sol >= 1000) return `${(sol / 1000).toFixed(1)}k SOL`;
  if (sol >= 1) return `${sol.toFixed(2)} SOL`;
  return `${sol.toFixed(4)} SOL`;
}

export function timeLeft(endTimeSec: number, nowSec = Date.now() / 1000): string {
  const diff = endTimeSec - nowSec;
  if (diff <= 0) return 'Ended';
  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  return `${m}m left`;
}

export function formatEndDate(endTimeSec: number): string {
  return new Date(endTimeSec * 1000).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
