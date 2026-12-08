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
stops. See [STRATEGY.md](STRATEGY.md) for the full strategy note and limitations.

On the kit's practice window (2026-12-01 → 2026-12-04, graded with the harness's own
engine): final BTC **1.0452**, worst drawdown **2.19%**, score **1.0223 BTC**, 13 filled
trades. `trades.json` holds those 13 fills.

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
