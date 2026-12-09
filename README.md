# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/SUNkaiyang-m/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/SUNkaiyang-m/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads a frozen DefiLlama protocol snapshot, ranks the pre-token protocols by implied value, and gives each one a concrete farm plan. The board covers all 40 watchlist protocols (TVL at or above $50M with no token on record) plus the 160 below-floor pre-token protocols with the highest implied value — 200 rows in all. The live-token protocols are set aside with their market caps shown, never mixed into the ranking.

## The model (radar-2)

Implied value is a six-factor product, computed only from the snapshot's own figures — no protocol is ever special-cased, and every parameter is stated in `lib/model.ts` and carried in `data.js` so the dashboard can show the formula and recompute any row:

```text
implied = round(tvl_usd x category_multiple x size_factor
                x growth_multiplier x maturity_multiplier x chain_multiplier)
```

- **Category multiple** — calibrated from the snapshot itself: for each category, the median market-cap / TVL ratio of its live-token protocols, winsorized at 5x the global median and shrunk toward that global median (weight `n / (n + 8)`), clamped to [0.03, 1.00]. A category with no live comparable uses the global median. Centralized exchanges are excluded from the calibration: an exchange token prices the exchange, not a dollar of protocol TVL. This replaces a flat asserted multiple: a dollar of DEX TVL and a dollar of liquid-staking TVL have not earned the same multiple in this snapshot.
- **Size factor** — diminishing returns: `(tvl_usd / $100M) ^ -0.15`, clamped to [0.50, 1.60]. Implied value still grows with TVL (effective exponent 0.85), but the ranking is not a TVL ranking.
- **Growth multiplier** — `1 + 0.40 x clamp(change_7d, -50%, +100%) / 100`. One hot week cannot dominate the ranking; a missing 7-day change counts as no signal.
- **Maturity multiplier** — an inverted U in age: 0.70 rising to 1.00 over the first 90 days, 1.00 through day 540, then decaying to 0.75 by day 1,460. An unknown listing date is scored as 45 days old (0.85). Old and tokenless is evidence the launch is not coming soon, not proof of durability.
- **Chain multiplier** — 0.95 for one chain, 1.00 for 2–3, 1.05 for 4–7, 1.10 for 8 or more.

Implied values are forced strictly decreasing by rank, and the run is deterministic: two runs on the same snapshot write byte-identical `board.json`.

## Farm plans

Each row carries a seven-step plan derived from that protocol's own record — its category family, first chain, TVL tier and age. Capital ($50–$250 by TVL), hold length (30–60 days by age), gas (higher on Ethereum) and the second qualifying action (borrow against supplied collateral for lending, a return trip for bridges, restaking rewards for staking, and so on) all change with the record. Every step states its cost and time.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

Node 22, standard library only, no network. The program writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/` and `out/dossier.json`, and refuses to write a board that misses a watchlist slug, breaks rank order, or carries an illegal farm step. In the grader the snapshot is mounted at `/input` and the entry runs as `node /bot/main.ts`.

To check determinism, run it twice into two directories and compare: the two `board.json` files must be byte-identical.

```sh
MAKEFUN_OUTPUT_DIR=out-a node main.ts --input /path/to/snapshot.json
MAKEFUN_OUTPUT_DIR=out-b node main.ts --input /path/to/snapshot.json
cmp out-a/board.json out-b/board.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=zmbbvprp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
