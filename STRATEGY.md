# Strategy — BTC Ledger bot

## The game, in one paragraph

The bot starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on
15-minute candles. Every order fills at the open of the asset's next candle and pays a
0.3% fee. At the end of the 72-hour window every position is sold back to BTC. The score
is **final BTC × (1 − worst drawdown)** of the equity curve, so a bot that ends +5% but
dipped 5% on the way scores exactly like a bot that never traded. Keeping BTC is the
default; trading has to earn its drawdown.

## How it decides (per asset, independently)

State kept per asset: fast/slow EMAs of the close, the closes of the last 13 candles,
whether a position is open, its fill price and peak close since entry, and a cooldown
counter. One order per asset is in flight at a time; the bot models fills exactly the way
the engine does (an order fills at the next candle's open only if that candle is the very
next step).

**Entry** — all of these, on a candle close, while flat and past a 64-candle warmup:

- fast EMA (12) is above slow EMA (48): the asset is trending up against BTC;
- momentum: the close is up at least **0.8%** over the last 12 candles (3 hours) — a fresh
  entry must start with enough motion to clear the ~0.6% round-trip fee with room to spare;
- the post-exit cooldown (4 candles) has passed.

Entry size is **30% of total holdings** per asset, so at most three positions can be open
and at least ~10% always stays in BTC.

**Exit** — sell 100% when any of these triggers:

- trend flip: fast EMA falls below slow EMA;
- trailing stop: close falls **2.5%** below the highest close since entry;
- hard stop: close falls **2%** below the fill price.

**Everything else is a hold.** No randomness, no clock, no network, no files: the same
candles always produce the same decisions (the harness runs every entry twice and
requires identical answers).

## Why so selective

On the practice window the kit's naive momentum baseline (trade every candle direction)
made 440 trades and finished at 0.79 BTC — fees and whipsaws ate it. This bot made 13
trades. The fee hurdle is the whole design: with 0.3% charged per side, an entry signal
weaker than the hurdle is a donation. The drawdown term then argues for the stops: exits
are deliberately tighter than entries are eager.

## Parameters

| Parameter | Value | Meaning |
|---|---|---|
| FAST / SLOW | 12 / 48 | EMA periods (candles) |
| WARMUP | 64 | candles before an asset's first entry |
| MOM_LB / MOM_TH | 12 / 0.8% | momentum lookback and entry hurdle |
| BUY_PCT | 30% | of total holdings per entry |
| TRAIL / STOP | 2.5% / 2% | trailing and hard stops |
| COOLDOWN | 4 | candles after an exit before re-entry |

Parameters were compared on the kit's practice window (2026-12-01 → 12-04) with the
harness's own engine. The chosen point sits on a plateau — hurdles of 0.8–1.0% and sizes
of 25–30% all scored within 1.016–1.022 — rather than on a single tuned spike, because
the scored window is recorded after entries close and cannot be fitted.

Practice-window result with these parameters: **final BTC 1.0452, worst drawdown 2.19%,
score 1.0223 BTC, 13 filled trades** (hold baseline: 1.0000; kit momentum baseline: 0.6209).

## Limitations

- Indicators use floating-point arithmetic on prices converted from pBTC integers; the
  engine's own accounting is exact-integer, and the bot's *model* of its fills can drift
  from the engine's by rounding — decisions only depend on the bot's own state, and the
  fill model (next-step open) matches the engine's timing rules.
- The bot cannot see its BTC balance or equity; position sizing is delegated to the
  engine's percent-of-holdings semantics, and its `held` model can disagree with the
  engine after a rejected order (e.g. insufficient BTC when three entries coincide). A
  disagreeing sell is simply rejected by the engine and the model re-syncs on the next
  filled exit trigger; the worst case is a missed exit signal, bounded by the stops
  re-firing on later candles.
- Trend following loses in choppy, mean-reverting windows: if the scored 72 hours chop
  sideways, expect a small loss from the few stopped-out entries rather than a gain.
- Past practice-window behaviour says nothing certain about the scored window, which is
  recorded after entries close precisely so it cannot be fitted.
