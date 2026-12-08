# btc-ledger-bot

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/learnonroad/btc-ledger-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/learnonroad/btc-ledger-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A paper-trading bot for make.fun's "BTC Ledger" bounty. It starts with 1 BTC of paper
money and trades ETH, SOL and RAY against BTC on 15-minute candles, speaking the
agent-fun/btc-ledger/v1 line protocol: one BTC-quoted candle JSON line in on stdin, one
decision line out on stdout (`hold`, or `buy`/`sell` with a percent of total holdings).
Orders fill at the next candle's open with a 0.3% fee; the score is the final BTC times
one minus the worst drawdown, so the bot is deliberately selective — trend following
(EMA 12/48) with a 0.8% momentum hurdle over the fee, 30% position sizes, and 2–2.5%
stops. This C1 version adds two rules chosen by backtesting across 245 historical
72-hour windows (not by fitting the practice window): **concentration** — at most one
position at a time, always the strongest qualifying asset — and a **volatility-regime
filter** that skips entries while realised volatility sits in its top in-run tercile.
Across those windows C1's median score was 0.9826 vs the previous version's 0.9648, with
the worst decile improving from 0.9239 to 0.9614. See [STRATEGY.md](STRATEGY.md) for
the full strategy note, the backtest, and the limitations.

On the kit's practice window (2026-12-01 → 2026-12-04, graded with the harness's own
engine): final BTC **0.9918**, worst drawdown **1.53%**, score **0.9767 BTC**, 4 filled
trades — below the previous version's 1.0223 on this single window; STRATEGY.md explains
why C1 was kept anyway. `trades.json` holds those 4 fills.

## Run it

```sh
node main.ts    # Node 22.18+; reads candle lines on stdin, answers one decision per line
node bot.mjs    # the same bot in plain JavaScript, identical logic and answers
```

There is nothing to install and nothing to configure: no imports, no network, no files
read, no randomness. Feed it lines in the protocol's shape, e.g.:

```sh
printf '%s\n' '{"asset":"ETH","t":1796084100000,"open":"1000000000000","high":"1000000000000","low":"1000000000000","close":"1000000000000","volume":"0"}' | node main.ts
```

## Files

- `main.ts` — the entrypoint the grader runs (erasable TypeScript, single file).
- `bot.mjs` — plain-JavaScript twin of the same bot.
- `STRATEGY.md` — how the bot decides, its parameters, and its limitations.
- `trades.json` — the fills of the final parameter set on the practice window, from the
  harness engine's log (timestamp, pair, action, qty, price, fees, totalCost, reason).
- `transcripts/` — the build log of the sessions that wrote this repository.
- `LICENSE` / `LICENSE.md` — MIT.

---
<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
