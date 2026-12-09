// The token radar's model, version radar-2: one snapshot of the protocol universe in, one ranked
// board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds up
// to 160 pre-token protocols below the watchlist floor, chosen by implied value, not by raw TVL:
// the early rows the radar exists to find. A protocol is pre-token when its index entry records no
// token (no market cap, no CoinGecko id, no symbol); the snapshot's live-token protocols are kept
// apart and shown as the market's own values, never mixed into the ranked board.
//
// Implied value is a six-factor product, every factor derived only from the snapshot's own figures
// (TVL, 7-day change, listing date, chain list, category, and the live-token market caps the same
// snapshot carries for calibration). No protocol name is ever special-cased: the same function
// scores every row, and every parameter lives in MODEL below so the dashboard can state the
// formula and let the reader recompute any row from data.js alone.
//
//   implied = round(tvl_usd x category_multiple x size_factor x growth_multiplier
//                   x maturity_multiplier x chain_multiplier)
//
//   1. category_multiple -- a comparable multiple, calibrated from this snapshot. For each
//      category, take the live-token protocols in that category and their market-cap / TVL
//      ratios, winsorize each ratio at 5x the global median (one runaway ratio must not set a
//      whole category), take the median, then shrink it toward the global median with weight
//      n / (n + 8) so a category with one comparable barely moves off the global figure.
//      Clamp to [0.03, 1.00]. A category with no live comparable uses the global median
//      (MODEL.base_multiple once calibrated). Centralized exchanges are left out of the
//      calibration entirely: an exchange token prices the exchange, not a dollar of protocol
//      TVL. This replaces the starter's flat 0.25: a dollar of DEX TVL and a dollar of
//      liquid-staking TVL have not earned the same multiple in this snapshot, and the model
//      should know that.
//   2. size_factor -- diminishing returns on size, so the ranking is not a TVL ranking:
//      (tvl_usd / 100,000,000) ^ -0.15, clamped to [0.50, 1.60]. Implied value still grows
//      with TVL (effective exponent 0.85), but a protocol ten times larger is not worth ten
//      times more, and the other factors get room to move the order.
//   3. growth_multiplier -- momentum, winsorized hard because one week of DeFi data is noisy:
//      1 + 0.40 x clamp(change_7d, -50, 100) / 100, in [0.80, 1.40]. A missing change_7d
//      counts as 0 (no signal, not a penalty). The starter let a +4,448% week count at its
//      +120% cap; radar-2 caps the reward for a spike at +100% and the penalty for a drawdown
//      at -50%.
//   4. maturity_multiplier -- an inverted U in age, because a tokenless protocol's age cuts
//      both ways. Too young to trust: under 90 days it rises linearly from 0.70 to 1.00.
//      Prime window, 90 to 540 days: 1.00. Then it decays linearly to 0.75 by 1,460 days
//      (four years with no token is evidence the launch is not coming soon, not proof of
//      durability) and stays at 0.75. Unknown age (no listed_at) is scored as if 45 days old,
//      which lands at 0.85 on the same rise: a small discount for not knowing, on the same
//      curve, not a special case. The starter rewarded age monotonically; radar-2 does not.
//   5. chain_multiplier -- breadth of deployment, from the chain count alone (the snapshot
//      carries no per-chain TVL split, so count is all there is): 1 chain 0.95 (single-chain
//      concentration), 2-3 chains 1.00, 4-7 chains 1.05, 8 or more 1.10.
//   6. The board is then sorted by implied value and the values are forced strictly
//      decreasing by rank (a tie is nudged down by $1): the gate wants a ranking, and a
//      ranking has no shared places.
//
// Dashboard recompute (what the page checks): every row of data.js carries the five factors
// it was scored with -- category_multiple, size_factor, growth_multiplier, maturity_multiplier
// and chain_multiplier -- at full precision, and every parameter lives in data.js's model,
// including the per-category table. So the page can reproduce a row exactly, in this order:
//   round(tvl_usd x category_multiple x size_factor x growth_multiplier
//         x maturity_multiplier x chain_multiplier)
// That product is the row's implied_value_usd, except where the $1 strict-decrease nudge
// moved a tied row down by $1. The page may also rebuild each factor from the parameters:
// growth from change_7d and growth_weight/floor/cap, maturity from age_days and the maturity
// parameters, chain from the chain count, size from tvl_usd, and the category multiple from
// the model.category_multiples table (falling back to model.base_multiple).
//
// Why this beats the starter (radar-1: tvl x 0.25 x growth x monotonic maturity): the starter's
// order was almost the TVL order with a growth garnish, its 0.25 was asserted, and its oldest
// tokenless protocols always won. Radar-2 earns its multiple from the snapshot's own live
// market, lets size, momentum, age shape and chain breadth reorder the board, and surfaces
// small fast-growing early protocols the TVL-sorted early radar never reached.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/**
 * The model's constants, as the dashboard states them and the sandbox may change them.
 * The eight original fields keep their names and meanings (base_multiple is now the calibrated
 * global multiple: the fallback a category with no live comparable gets, and the value
 * calibrateModel writes from the snapshot; the 0.15 below is only the prior used when a snapshot
 * carries no live-token protocol at all). The rest are radar-2's parameters, all of them plain
 * numbers or a formula string, so data.js carries everything the page needs to recompute a row.
 */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  /** Age (days) an unknown listed_at is scored as: on the rise, worth 0.85. */
  unknown_age_days: number;
  /** Reference TVL for the size factor (USD). */
  size_reference_usd: number;
  /** Size exponent: implied value grows as TVL ^ (1 + size_exponent). Negative: diminishing. */
  size_exponent: number;
  size_floor: number;
  size_cap: number;
  /** Age (days) at which the maturity peak ends and the decay to maturity_decay_floor begins. */
  maturity_peak_end_days: number;
  /** Maturity multiplier at and after maturity_decay_end_days. */
  maturity_decay_floor: number;
  /** Age (days) by which maturity has decayed to maturity_decay_floor. */
  maturity_decay_end_days: number;
  /** Chain multipliers by deployment breadth. */
  chain_single: number;
  chain_few: number;
  chain_wide: number;
  chain_broad: number;
  /** Shrinkage pseudo-count: a category's multiple weighs n / (n + category_shrinkage). */
  category_shrinkage: number;
  /** Each live ratio is winsorized at category_winsor x the global median before the median. */
  category_winsor: number;
  category_multiple_floor: number;
  category_multiple_cap: number;
  /** Per-category calibrated multiple, written by calibrateModel; empty means uncalibrated. */
  category_multiples: Record<string, number>;
  /** The formula, in words the dashboard can print verbatim. */
  formula: string;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.15,
  growth_weight: 0.4,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 90,
  unknown_age_days: 45,
  size_reference_usd: 100_000_000,
  size_exponent: -0.15,
  size_floor: 0.5,
  size_cap: 1.6,
  maturity_peak_end_days: 540,
  maturity_decay_floor: 0.75,
  maturity_decay_end_days: 1460,
  chain_single: 0.95,
  chain_few: 1.0,
  chain_wide: 1.05,
  chain_broad: 1.1,
  category_shrinkage: 8,
  category_winsor: 5,
  category_multiple_floor: 0.03,
  category_multiple_cap: 1.0,
  category_multiples: {},
  formula:
    'implied = round(tvl_usd x category_multiple x size_factor x growth_multiplier x maturity_multiplier x chain_multiplier)',
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by implied value. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    /** The category-calibrated multiple applied to this row (same value as base_multiple). */
    category_multiple: number;
    size_factor: number;
    chain_multiplier: number;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  /** The category-calibrated multiple applied to this row. */
  category_multiple: number;
  size_factor: number;
  chain_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Clamp `value` into [low, high]. */
function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty array of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Calibrate the model from the snapshot itself: the global median market-cap / TVL ratio over
 * the snapshot's live-token protocols (centralized exchanges excluded: their tokens price the
 * exchange, not a dollar of protocol TVL), and one shrunk median per category. The table's keys
 * are sorted so the JSON the dashboard reads is byte-stable. No protocol name is read here,
 * only categories and the two money fields.
 */
export function calibrateModel(snapshot: Snapshot, model: ModelConstants = MODEL): ModelConstants {
  const live = snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.tvl_usd > 0,
  );
  if (live.length === 0) return { ...model, category_multiples: {} };
  const global = median(live.map((p) => p.mcap_usd! / p.tvl_usd));
  const winsorCap = model.category_winsor * global;
  const byCategory = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? '';
    const list = byCategory.get(key) ?? [];
    list.push(Math.min(p.mcap_usd! / p.tvl_usd, winsorCap));
    byCategory.set(key, list);
  }
  const table: Record<string, number> = {};
  for (const key of [...byCategory.keys()].sort()) {
    const ratios = byCategory.get(key)!;
    const weight = ratios.length / (ratios.length + model.category_shrinkage);
    const shrunk = weight * median(ratios) + (1 - weight) * global;
    table[key] = round4(clamp(shrunk, model.category_multiple_floor, model.category_multiple_cap));
  }
  return { ...model, base_multiple: round4(global), category_multiples: table };
}

/** The calibrated multiple for a category: its table entry, else the calibrated global fallback. */
export function categoryMultipleFor(category: string | null, model: ModelConstants): number {
  const table = model.category_multiples;
  if (category !== null && Object.prototype.hasOwnProperty.call(table, category)) {
    return table[category]!;
  }
  return model.base_multiple;
}

/** Diminishing returns on size: (tvl / reference) ^ exponent, clamped. */
export function sizeFactor(tvlUsd: number, model: ModelConstants): number {
  if (!(tvlUsd > 0)) return model.size_cap;
  return clamp(
    Math.pow(tvlUsd / model.size_reference_usd, model.size_exponent),
    model.size_floor,
    model.size_cap,
  );
}

/** Momentum, winsorized: 1 + weight x clamp(change_7d, floor, cap) / 100; a missing change is 0. */
export function growthMultiplier(change7d: number | null, model: ModelConstants): {
  growthPct: number;
  growthMult: number;
} {
  const rawGrowth = finite(change7d, 0);
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
  return { growthPct, growthMult: 1 + (growthPct / 100) * model.growth_weight };
}

/**
 * The inverted-U maturity curve. Young protocols earn trust up to the peak, prime-age protocols
 * hold it, and protocols that have gone years without a token decay toward the decay floor.
 * An unknown age is scored as if unknown_age_days old, on the same rise.
 */
export function maturityMultiplier(age: number | null, model: ModelConstants): number {
  const effective = age ?? model.unknown_age_days;
  if (effective < model.maturity_days) {
    return model.maturity_floor + (effective / model.maturity_days) * model.maturity_range;
  }
  if (effective <= model.maturity_peak_end_days) return 1;
  if (effective >= model.maturity_decay_end_days) return model.maturity_decay_floor;
  const span = model.maturity_decay_end_days - model.maturity_peak_end_days;
  return 1 - (1 - model.maturity_decay_floor) * ((effective - model.maturity_peak_end_days) / span);
}

/** Breadth of deployment, from the chain count alone (the snapshot has no per-chain split). */
export function chainMultiplier(chainCount: number, model: ModelConstants): number {
  if (chainCount <= 1) return model.chain_single;
  if (chainCount <= 3) return model.chain_few;
  if (chainCount <= 7) return model.chain_wide;
  return model.chain_broad;
}

/** The six factors and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): {
  implied: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
  categoryMultiple: number;
  sizeFactorValue: number;
  chainMult: number;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const { growthPct, growthMult } = growthMultiplier(protocol.change_7d, model);
  const maturityMult = maturityMultiplier(age, model);
  const categoryMultiple = categoryMultipleFor(protocol.category, model);
  const sizeFactorValue = sizeFactor(protocol.tvl_usd, model);
  const chainMult = chainMultiplier(protocol.chains.length, model);
  const implied = Math.max(
    1,
    Math.round(
      protocol.tvl_usd *
        categoryMultiple *
        sizeFactorValue *
        growthMult *
        maturityMult *
        chainMult,
    ),
  );
  return { implied, growthPct, growthMult, maturityMult, age, categoryMultiple, sizeFactorValue, chainMult };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** A model with its calibration table filled, or the model as given when it already has one. */
function resolveModel(snapshot: Snapshot, model: ModelConstants): ModelConstants {
  return Object.keys(model.category_multiples).length > 0 ? model : calibrateModel(snapshot, model);
}

/** The protocols the board ranks, strongest first, with ranks 1..n and strictly decreasing values. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const calibrated = resolveModel(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, ranked by implied value and
  // capped -- not by TVL, which is what the starter did and what hides the small, fast-growing
  // rows this radar exists to find. Never a replacement for a watchlist row: a chosen protocol
  // stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .map((p) => ({ p, value: impliedValue(p, snapshot.as_of, calibrated).implied }))
    .sort((a, b) => b.value - a.value || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const e of early) chosen.set(e.p.slug, e.p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, calibrated);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const rows: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: s.categoryMultiple,
      growth_pct: s.growthPct,
      // Full precision, not rounded: the dashboard multiplies exactly these five factors
      // (in this order) to reproduce implied_value_usd bit for bit.
      growth_multiplier: s.growthMult,
      maturity_multiplier: s.maturityMult,
      age_days: s.age,
      category_multiple: s.categoryMultiple,
      size_factor: s.sizeFactorValue,
      chain_multiplier: s.chainMult,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
  // A ranking has no shared places: force the implied values strictly decreasing by rank. The
  // nudge is at most a few dollars on values in the millions, and it never changes the order.
  let previous = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    if (row.implied_value_usd >= previous) row.implied_value_usd = Math.max(1, previous - 1);
    previous = row.implied_value_usd;
  }
  return rows;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** A transaction's gas on the protocol's first chain: the one expensive chain costs more. */
function gasFor(chain: string): { perTx: string; weekly: string } {
  if (chain.toLowerCase() === 'ethereum') {
    return { perTx: 'about $10 of gas', weekly: 'about $10 of gas a week' };
  }
  return { perTx: 'about $2 of gas', weekly: 'about $2 of gas a week' };
}

/** The category family, from the category string alone: lending, trading, bridging, and so on. */
type FarmFamily =
  | 'lending'
  | 'trading'
  | 'bridge'
  | 'staking'
  | 'derivatives'
  | 'prediction'
  | 'curator'
  | 'stablecoin'
  | 'rwa'
  | 'insurance'
  | 'payments'
  | 'other';

function familyOf(p: SnapshotProtocol): FarmFamily {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('borrow'))
    return 'lending';
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('farm'))
    return 'trading';
  if (c.includes('bridge')) return 'bridge';
  if (c.includes('stak') || c.includes('restak')) return 'staking';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return 'derivatives';
  if (c.includes('prediction')) return 'prediction';
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return 'curator';
  if (c.includes('stable')) return 'stablecoin';
  if (c.includes('rwa') || c.includes('real world')) return 'rwa';
  if (c.includes('insurance')) return 'insurance';
  if (c.includes('payment') || c.includes('chain') || c.includes('card')) return 'payments';
  return 'other';
}

/** The family's main action: what to do with the capital, on which chain. */
function mainAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const name = p.name;
  switch (familyOf(p)) {
    case 'lending':
      return `Supply $${capital} of USDC to ${name} on ${chain} as collateral for a lending position.`;
    case 'trading':
      return `Provide $${capital} of liquidity to ${name}'s largest pool on ${chain} and keep the LP receipt.`;
    case 'bridge':
      return `Bridge $${capital} of USDC into ${chain} through ${name} and hold the bridged funds in its app.`;
    case 'staking':
      return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`;
    case 'derivatives':
      return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged position.`;
    case 'prediction':
      return `Fund ${name} with $${capital} on ${chain} and take one position in an open market.`;
    case 'curator':
      return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares.`;
    case 'stablecoin':
      return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
    case 'rwa':
      return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} through ${name} and hold it.`;
    case 'insurance':
      return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy receipt.`;
    case 'payments':
      return `Route $${capital} of payments volume through ${name} on ${chain} over the next month.`;
    default:
      return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
  }
}

/** The family's second, qualifying action: the extra on-chain touch a points program counts. */
function secondAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const name = p.name;
  switch (familyOf(p)) {
    case 'lending':
      return `Borrow $${Math.max(10, Math.round(capital / 5))} against the supplied collateral, then repay it in full within a week so the borrow and the repay are both on record.`;
    case 'trading':
      return `Swap $${Math.max(10, Math.round(capital / 5))} through ${name}'s own router on ${chain} and, if it runs a vote, cast one vote with the LP position.`;
    case 'bridge':
      return `Bridge $${Math.max(10, Math.round(capital / 5))} back through ${name} a week later so the round trip, not just the entry, is on record.`;
    case 'staking':
      return `Restake the first staking rewards through ${name} instead of claiming them, so compounding is on record.`;
    case 'derivatives':
      return `Close the hedge and open a fresh one of the same size a week later, keeping total exposure near $${capital}.`;
    case 'prediction':
      return `Settle the first market position and take a second one in a different market on ${name}.`;
    case 'curator':
      return `Split a second $${Math.max(10, Math.round(capital / 5))} deposit into a different ${name} vault on ${chain} so two vaults are active.`;
    case 'stablecoin':
      return `Redeem $${Math.max(10, Math.round(capital / 5))} of the stable asset back to USDC and re-mint it, proving both directions work.`;
    case 'rwa':
      return `Hold the position through the next distribution date and claim the distribution from ${name}'s own page.`;
    case 'insurance':
      return `File a test quote for a second cover amount on ${name} and keep the quote reference with the policy.`;
    case 'payments':
      return `Make a second, smaller payment through ${name} on a different day so the activity spans two weeks.`;
    default:
      return `Make a second on-chain interaction with ${name} on ${chain} a week later, such as a small deposit or a vote.`;
  }
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category family, first chain, TVL tier, age) and nothing else:
 * the capital, the hold length, the gas and the second action all change with the record.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline on paper, never in a screenshot or a chat.`,
      cost: 'nothing to set up, plus gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: mainAction(p, capital, chain),
      cost: `$${capital} of capital and ${gas.perTx}`,
      time: '15 minutes to set up',
    },
    {
      text: secondAction(p, capital, chain),
      cost: `about $${Math.max(10, Math.round(capital / 5))} of capital and ${gas.perTx}`,
      time: '15 minutes',
    },
    {
      text: `Make one qualifying action each week on ${chain}, such as a deposit, a swap, a vote or a claim, so the wallet stays active without churning.`,
      cost: gas.weekly,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot; withdrawing early is the usual way a farm scores nothing.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page from the link it publishes and check the wallet is listed; claim only from that page, and never pay a fee to claim.`,
      cost: 'no fee to check',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction hash in a farm log, then unwind in two tranches a day apart so a failed withdrawal never strands the whole position.`,
      cost: 'nothing but the log, plus gas to unwind',
      time: '5 minutes to log, 2 days to unwind',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    category_multiple: row.model.category_multiple,
    size_factor: row.model.size_factor,
    chain_multiplier: row.model.chain_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const calibrated = resolveModel(snapshot, model);
  const board = buildBoard(snapshot, calibrated);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: calibrated,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd >= board[i - 1]!.implied_value_usd) return `row ${i + 1} does not strictly decrease in implied value after row ${i}`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
