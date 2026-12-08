# Build log — BTC Ledger bot (make.fun bounty u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

Builder: Muse Spark agent (Muse harness), working for the repo owner.
Date: 2026-12-08 (Asia/Shanghai). Status: built and tested locally only — NOT submitted.

## Sources read before building
- The bounty page (make.fun) and GET /api/competitions/<slug>/requirements.
- The official kit downloaded from make.fun/c/<slug>/kit: RULES.txt, competition.yaml,
  protocol.schema.json, baselines (hold, momentum, momentum-python), dataset/ (practice
  window candles, 2026-12-01T00:00Z to 2026-12-04T00:00Z, 288 steps), and the harness
  source (sim/btc-ledger/ledger.ts and dataset.ts) for the exact fill/scoring arithmetic.

## Key facts established from the kit (authoritative over the earlier scan summary)
- Entrypoint is main.ts (or main.py) at the repo root, speaking the agent-fun/btc-ledger/v1
  line protocol on stdin/stdout: one BTC-quoted 15-minute candle JSON line in, exactly one
  decision line out ({"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N},
  N a whole number 20..100, percent of total holdings).
- Only ETH, SOL and RAY are traded (quoted in BTC); BTC itself is the numeraire.
- Orders fill at the open of the asset's next candle, 0.3% fee each side; an order on the
  last step or before a missing candle never fills. End of window: all positions sold at
  latest close with the fee; that sale is not a trade. At least one filled trade is required
  to be prize-eligible.
- Score = floor(final BTC x (1 - worst drawdown)) in pBTC, from the equity curve marked at
  each step's closes. Ranking: score, then final BTC, then earlier receipt.
- Final window: candles closing 2026-12-11T12:15Z..2026-12-14T12:00Z (288 steps), recorded
  after entries close — unknowable in advance; the practice window is the only test data.
- Repo also needs STRATEGY.md at root and an OSI LICENSE; transcripts bundle is produced at
  submission time by the kit CLI (not part of this build).
- Sandbox: no network, 1 CPU, 512 MB, 300 s wall budget for the bot's own answering time;
  the run is executed twice and both runs must answer identically (determinism required).

## Decisions
- Language: TypeScript main.ts (erasable syntax only, no imports), mirroring the kit's own
  baseline layout; plus a bot.mjs plain-JS twin with identical logic so `node bot.mjs`
  speaks the same protocol.
- Strategy family: per-asset trend following with fee-aware momentum confirmation and
  drawdown brakes (see STRATEGY.md). Rationale: the score multiplies final BTC by
  (1 - worst drawdown), so capital preservation is worth as much as return; a fee of 0.3%
  per side means entries must clear a momentum hurdle to be worth a round trip.
- Local backtest: a driver (kept outside the entry's runtime path) replays the kit practice
  window through the real bot process in lockstep, records its answers, and scores them with
  the harness's own LedgerEngine/scoreOf code — the same arithmetic the server uses.

## Local backtest (kit practice window, harness engine, bot run as a real subprocess)
Baselines: hold = final 1.0000 BTC, score 1.0000 (0 trades, prize-ineligible);
kit momentum baseline = final 0.7880 BTC, worst drawdown 21.20%, score 0.6209 (440 trades).

Iteration (score = final BTC x (1 - worst drawdown), in BTC):
- v1  EMA 8/32, hurdle 0.2%/8, size 30, trail 3.0/stop 2.5: final 1.0254, DD 4.34%, score 0.9809 (33 trades)
- B   tighter stops (1.5/2.0), size 25, hurdle 0.3%: score 0.9788
- C   EMA 12/48, warmup 64, hurdle 0.4%/12, size 20, trail 2.5/stop 2.0: final 1.0213, DD 2.27%, score 0.9981 (21 trades)
- E   C + cross-asset market filter + profit-armed trail: score 0.9861 (filter cut good trades)
- F   C + profit-armed trail only: score 0.9921
- G   C + stops 1.5/2.0: score 0.9845
- H   C + size 25: score 0.9974
- I   C + momentum-fade exit: score 0.9775 (overtrading)
- L   C + hurdle 0.6%: final 1.0258, DD 1.83%, score 1.0071 (17 trades)
- M   hurdle 0.5%, size 25: score 1.0026
- N   hurdle 0.8%: final 1.0303, DD 1.46%, score 1.0152 (13 trades)
- O   L + size 25: score 1.0086
- Q   hurdle 1.0%: score 1.0162 (11 trades)
- R   N + size 25: score 1.0188
- S   N + stops 1.5/2.0: score 1.0014
- T   N + size 30: final 1.0452, DD 2.19%, score 1.0223 (13 trades)  <- CHOSEN
- U   R + hurdle 0.9%: score 1.0188 (same trades as R)

Chosen parameters (variant T) sit on a plateau: hurdle 0.8-1.0% and size 25-30% all score
1.016-1.022, so the point is not a single-window spike. Further tuning stopped here on
purpose: the scored window is recorded after entries close, so extra practice-window
fitting would be overfitting.

## Verification
- `node main.ts` and `node bot.mjs` produce identical answers and identical scores.
- Two full backtest runs agree byte for byte (deterministic, as the harness requires).
- Malformed/empty input lines are answered {"action":"hold"}; the bot exits cleanly at EOF.
- trades.json in the repo root is the harness engine's fill log of the chosen parameters
  on the practice window (13 fills).

## C1 revision (2026-12-08, branch `btc-v2` — built and verified locally, NOT submitted)

Change: v1 plus exactly two rules, selected by a historical backtest over 245
non-overlapping 72-hour windows of real Binance 15-minute candles (2024-12 → 2026-12;
full report in the project folder, `historical-backtest-report.md`):

1. **Concentration** — at most one position across all assets; enter only when the whole
   book is flat and this asset is the strongest qualifier (highest 12-candle momentum
   among assets meeting every entry condition on their own last candle; comparisons use
   only candles already seen, so the rule is causal in the line stream).
2. **Volatility-regime filter** — skip an entry while the asset's realised volatility
   (population stdev of the last 24 log returns) is in the top tercile of the vol values
   observed so far in the run.

Backtest headline (245 windows, v1 → C1): median score 0.9648 → 0.9826, p10 0.9239 →
0.9614, head-to-head 82.9%, avg drawdown 2.70% → 1.37%; held-out newer half still wins
(median 0.9840 / p10 0.9661). Adoption bar was pre-registered (median up, p10 not worse).

Kit verification of the C1 code (real kit engine, this branch):
- `makefun grade-local --driver process` on the practice window: **score 0.9767 BTC**
  (final 0.9918, worst drawdown 1.5265%, **4 filled trades**, 0 rejected, replay/L1
  reproduced) — below v1's 1.0223 on this single trending window, as expected and
  accepted: C1 was chosen for robustness across 245 windows, not for this one.
- Eligibility sanity: 4 filled trades ≥ the 1-trade minimum — the zero-trade
  prize-ineligibility trap does not bite on the practice window.
- `node main.ts` and `node bot.mjs` answers are byte-identical over all 864 practice
  lines, with identical fills; trades.json regenerated from the harness engine's fill
  log (4 fills).
- Kit `check` was run on this commit without a transcript bundle: every non-transcript
  check passes; the transcript-bundle step remains for submission time (no bundle was
  made and nothing was submitted or pushed).
