# Strategy — BTC Ledger bot

## The game, in one paragraph

The bot starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on
15-minute candles. Every order fills at the open of the asset's next candle and pays a
0.3% fee. At the end of the 72-hour window every position is sold back to BTC. The score
is **final BTC × (1 − worst drawdown)** of the equity curve, so a bot that ends +5% but
dipped 5% on the way scores exactly like a bot that never traded. Keeping BTC is the
default; trading has to earn its drawdown.

## How it decides

State kept per asset: fast/slow EMAs of the close, the closes of the last 25 candles,
whether a position is open, its fill price and peak close since entry, a cooldown
counter, the realised-volatility history of this run, and — for the concentration rule —
the momentum and entry-readiness each asset showed on its own last candle. One order per
asset is in flight at a time; the bot models fills exactly the way the engine does (an
order fills at the next candle's open only if that candle is the very next step).

**Entry** — all of these, on a candle close, while flat and past a 64-candle warmup:

- fast EMA (12) is above slow EMA (48): the asset is trending up against BTC;
- momentum: the close is up at least **0.8%** over the last 12 candles (3 hours) — a fresh
  entry must start with enough motion to clear the ~0.6% round-trip fee with room to spare;
- the post-exit cooldown (4 candles) has passed;
- **volatility-regime filter**: the asset's realised volatility (population standard
  deviation of the last 24 log returns) is not in the top tercile of the vol values
  observed so far in this run — entries are for calm regimes, not for chop;
- **concentration**: the whole book is flat (no position held on any asset, no buy in
  flight), and no other asset that met every entry condition above on its own last
  candle has higher 12-candle momentum. Only the strongest qualifier is ever bought.

Entry size is **30% of total holdings**; with concentration, at most one position can be
open and at least ~70% always stays in BTC.

**Exit** — sell 100% when any of these triggers:

- trend flip: fast EMA falls below slow EMA;
- trailing stop: close falls **2.5%** below the highest close since entry;
- hard stop: close falls **2%** below the fill price.

**Everything else is a hold.** No randomness, no clock, no network, no files: the same
candles always produce the same decisions (the harness runs every entry twice and
requires identical answers).

## Why so selective

On the practice window the kit's naive momentum baseline (trade every candle direction)
made 440 trades and finished at 0.79 BTC — fees and whipsaws ate it. This bot made 4
trades. The fee hurdle is the whole design: with 0.3% charged per side, an entry signal
weaker than the hurdle is a donation. The drawdown term then argues for the stops: exits
are deliberately tighter than entries are eager.

## Where the C1 rules came from (historical backtest, not practice-window fitting)

The two C1 changes — concentration and the volatility-regime filter — were selected by
backtesting the submitted v1 strategy and variants against **245 non-overlapping
historical 72-hour windows** of real ETH/BTC, SOL/BTC and RAY/BTC 15-minute candles
(Binance public data, 2024-12 → 2026-12), scored with this game's exact rule (final BTC
× (1 − worst drawdown), 0.3% fee per side). A variant was adopted only if its median
window score beat v1's **and** its worst decile (p10) was no worse; the leading variants
were re-checked on a held-out newer half of the windows. Headline numbers (full window
set, v1 → C1):

| Metric | v1 (per-asset) | C1 (concentrated + vol filter) |
|---|---|---|
| Median window score | 0.9648 | **0.9826** |
| Worst decile (p10) | 0.9239 | **0.9614** |
| Head-to-head windows won | — | 82.9% |
| Avg filled trades / window | 12.6 | 5.2 |
| Avg worst drawdown | 2.70% | 1.37% |

On the held-out half C1 still won (median 0.9840, p10 0.9661). The mechanism is boring
and robust: trade about half as often, only into a clear leader, only in calm regimes —
fees and drawdown, the two terms of the score, both shrink. Rejected by the same test:
45% position sizing (worse everywhere), a portfolio drawdown guard (redundant with the
stops), MACD/Bollinger/shock-pause filters (no material gain), a mean-reversion sleeve
(trade starvation — a zero-trade window cannot win a prize), and a tuned weighted-score
composite (its "best" configurations won by barely trading at all, the metric's
loophole, not an edge).

Honest cost: on the kit's single practice window this C1 bot scores **below** the
per-asset v1 it replaced (next section). The practice window is one trending 72 hours;
v1's extra positions happened to pay there. C1 was chosen because across 245 windows it
loses less in the median and far less in the tail — and the scored window is a fresh,
unknowable 72 hours, much more likely to resemble the median historical window than the
practice one.

## Parameters

| Parameter | Value | Meaning |
|---|---|---|
| FAST / SLOW | 12 / 48 | EMA periods (candles) |
| WARMUP | 64 | candles before an asset's first entry |
| MOM_LB / MOM_TH | 12 / 0.8% | momentum lookback and entry hurdle |
| VOL_LB | 24 | realised-volatility lookback (returns); top-tercile in-run filter |
| BUY_PCT | 30% | of total holdings per entry (one position at a time) |
| TRAIL / STOP | 2.5% / 2% | trailing and hard stops |
| COOLDOWN | 4 | candles after an exit before re-entry |

The base parameters were compared on the kit's practice window (2026-12-01 → 12-04) with
the harness's own engine; the chosen point sits on a plateau — hurdles of 0.8–1.0% and
sizes of 25–30% all scored within 1.016–1.022 — rather than on a single tuned spike. The
C1 rule changes were then selected by the 245-window historical backtest described
above, with a pre-registered adoption bar and a held-out time split.

Practice-window result with these parameters (kit engine): **final BTC 0.9918, worst
drawdown 1.53%, score 0.9767 BTC, 4 filled trades** — below the replaced v1's 1.0223 on
this one window (hold baseline: 1.0000; kit momentum baseline: 0.6209), for the reasons
stated above. The 4 fills are in `trades.json`.

## Limitations

- Indicators use floating-point arithmetic on prices converted from pBTC integers; the
  engine's own accounting is exact-integer, and the bot's *model* of its fills can drift
  from the engine's by rounding — decisions only depend on the bot's own state, and the
  fill model (next-step open) matches the engine's timing rules.
- The bot cannot see its BTC balance or equity; position sizing is delegated to the
  engine's percent-of-holdings semantics, and its `held` model can disagree with the
  engine after a rejected order. A disagreeing sell is simply rejected by the engine and
  the model re-syncs on the next filled exit trigger; the worst case is a missed exit
  signal, bounded by the stops re-firing on later candles. Concentration keeps this
  narrow: only one buy can be in flight and only while the book is flat, so the 30%
  spend is always covered by the BTC balance the model expects.
- The concentration comparison is causal in the line stream: an asset is compared
  against the other assets' readiness and momentum as of *their* last candles, which —
  for assets whose line comes later in a step — are one step old. Simultaneous
  qualifiers are therefore resolved in the universe's line order, not by peeking at
  the current step's later lines.
- Trend following loses in choppy, mean-reverting windows: if the scored 72 hours chop
  sideways, expect a small loss from the few stopped-out entries rather than a gain.
- Past practice-window behaviour says nothing certain about the scored window, which is
  recorded after entries close precisely so it cannot be fitted.
