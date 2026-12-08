// BTC Ledger bot: per-asset trend following with fee-aware momentum confirmation and
// drawdown brakes, for the agent-fun/btc-ledger/v1 line protocol.
//
// Protocol (one JSON object per line each way, nothing else on either stream):
//   In:  {"asset":"ETH","t":<close ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}
//        Prices are decimal integer strings in pBTC (10^-12 BTC) per whole unit of the asset.
//        Each 15-minute step sends one line per asset in the order ETH, SOL, RAY; an asset with
//        no candle at a step gets no line then.
//   Out: {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
//        N a whole number from 20 to 100: the percent of total holdings. Anything else the bot
//        might write counts as a hold, so this bot writes only those shapes.
//
// Market facts the strategy is built on (from the btc-ledger/v1 rules):
//   - An order decided on a candle fills at the open of that asset's next candle; an order
//     decided on the last step, or whose asset has no candle at the next step, never fills.
//   - Every filled trade pays a 0.3% fee, so a round trip costs about 0.6% before slippage.
//   - The bot starts with 1 BTC of paper money and may hold any mix of ETH, SOL and RAY.
//   - The score is the final BTC times one minus the worst drawdown of the equity curve, so
//     giving back gains hurts exactly as much as never making them: this bot would rather sit
//     in BTC than chase a weak move.
//
// The strategy (see STRATEGY.md for the full note):
//   - Trend: fast and slow EMAs of the close. A position may only be opened while the fast EMA
//     is above the slow EMA (the asset is beating BTC on trend).
//   - Momentum hurdle: the close must also be up at least MOM_TH over the last MOM_LB candles,
//     so a fresh entry starts with enough motion to clear the round-trip fee.
//   - Concentration (C1): at most one position across all three assets. An entry needs the
//     whole book flat (nothing held, no buy in flight) and this asset to be the strongest
//     qualifier: no other asset that met every entry condition on its own last candle may
//     have higher MOM_LB momentum. Cross-asset comparisons only ever use candles already
//     seen, so the rule is causal in the line stream.
//   - Volatility-regime filter (C1): an entry is skipped while the asset's realised
//     volatility over the last VOL_LB returns sits in the top tercile of the vol values
//     observed so far in this run — entries are for calm regimes, not for chop.
//   - Size: BUY_PCT of total holdings per entry; with concentration, at most one position
//     and always a BTC reserve.
//   - Exits (sell 100%): the trend flips (fast EMA below slow EMA), a trailing stop once the
//     close falls TRAIL below the highest close since entry, or a hard stop STOP below the
//     fill price. After an exit the asset cools down for COOLDOWN candles before re-entry.
//   - Deterministic: no randomness, no clock, no network, no files; the same candles always
//     produce the same answers, as the harness requires (it runs every entry twice).
//
// One file, no imports, erasable TypeScript only (Node 22 runs it as it is).

const STEP_MS = 15 * 60_000;
const HOLD = '{"action":"hold"}';

// Strategy parameters (kept together so a variant is one edit). The C1 rule changes
// (concentration, vol filter) were selected by backtesting across 245 historical 72-hour
// windows, not by fitting the practice window — see STRATEGY.md.
const FAST = 12; // fast EMA period, in candles
const SLOW = 48; // slow EMA period, in candles
const WARMUP = 64; // candles before the first entry on an asset
const MOM_LB = 12; // momentum lookback, in candles
const MOM_TH = 0.008; // minimum lookback return to enter (0.8%)
const VOL_LB = 24; // realised-volatility lookback, in returns (VOL_LB + 1 closes)
const BUY_PCT = 30; // percent of total holdings spent per entry
const TRAIL = 0.025; // trailing stop: sell when close falls 2.5% under the peak close since entry
const STOP = 0.02; // hard stop: sell when close falls 2% under the fill price
const COOLDOWN = 4; // candles after an exit before the asset may be entered again

interface AssetState {
  seen: number;
  closes: number[];
  emaFast: number;
  emaSlow: number;
  held: boolean;
  pending: { side: 'buy' | 'sell'; t: number } | null;
  entryPrice: number; // open of the candle at which the open position filled (0 when flat)
  peakClose: number; // highest close since the open position filled
  sinceExit: number; // candles since the last filled exit (large when never traded)
  volHist: number[]; // realised-vol values computed so far this run, in order
  mom: number | null; // MOM_LB momentum at this asset's last candle (null before it exists)
  ready: boolean; // every entry condition met on this asset's own last candle
}

const states = new Map<string, AssetState>();

function stateOf(asset: string): AssetState {
  let s = states.get(asset);
  if (s === undefined) {
    s = {
      seen: 0,
      closes: [],
      emaFast: 0,
      emaSlow: 0,
      held: false,
      pending: null,
      entryPrice: 0,
      peakClose: 0,
      sinceExit: Number.MAX_SAFE_INTEGER,
      volHist: [],
      mom: null,
      ready: false,
    };
    states.set(asset, s);
  }
  return s;
}

function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const s = stateOf(asset);
  const openF = Number(open) / 1e12;
  const closeF = Number(close) / 1e12;
  if (!(closeF > 0) || !(openF > 0)) return HOLD;

  // Settle the order decided on this asset's previous line: it filled at this candle's open
  // only when this candle is the very next step; a later candle means it never filled.
  if (s.pending !== null) {
    if ((t as number) === s.pending.t + STEP_MS) {
      if (s.pending.side === 'buy') {
        s.held = true;
        s.entryPrice = openF;
        s.peakClose = closeF;
      } else {
        s.held = false;
        s.entryPrice = 0;
        s.peakClose = 0;
        s.sinceExit = 0;
      }
    }
    s.pending = null;
  }

  // Indicators on closes only (open/close are the only prices anything fills or marks at).
  s.seen += 1;
  s.closes.push(closeF);
  if (s.closes.length > VOL_LB + 1) s.closes.shift();
  if (s.seen === 1) {
    s.emaFast = closeF;
    s.emaSlow = closeF;
  } else {
    s.emaFast += (2 / (FAST + 1)) * (closeF - s.emaFast);
    s.emaSlow += (2 / (SLOW + 1)) * (closeF - s.emaSlow);
  }
  if (!s.held && s.sinceExit !== Number.MAX_SAFE_INTEGER) s.sinceExit += 1;
  if (s.held && closeF > s.peakClose) s.peakClose = closeF;

  // Momentum over the last MOM_LB candles, kept on the state: the concentration rule
  // compares it against the other assets' values from their own last candles.
  if (s.closes.length > MOM_LB) {
    const past = s.closes[s.closes.length - 1 - MOM_LB];
    s.mom = past > 0 ? closeF / past - 1 : null;
  } else {
    s.mom = null;
  }

  // Realised volatility: population standard deviation of the last VOL_LB log returns.
  // Each value joins this asset's in-run history; the entry filter below blocks while the
  // current value is in the top tercile of that history (strictly above its 2/3
  // nearest-rank quantile).
  let volBlocked = false;
  if (s.closes.length > VOL_LB) {
    let mean = 0;
    const rets: number[] = [];
    for (let i = s.closes.length - VOL_LB; i < s.closes.length; i++) {
      const r = Math.log(s.closes[i] / s.closes[i - 1]);
      rets.push(r);
      mean += r;
    }
    mean /= VOL_LB;
    let sq = 0;
    for (const r of rets) sq += (r - mean) * (r - mean);
    const vol = Math.sqrt(sq / VOL_LB);
    s.volHist.push(vol);
    const sorted = [...s.volHist].sort((a, b) => a - b);
    volBlocked = vol > sorted[Math.ceil((2 / 3) * sorted.length) - 1];
  }

  // Whether this asset, on this candle, meets every entry condition of its own: flat,
  // warmed up, out of cooldown, trend up, momentum over the hurdle, calm vol regime.
  // Other assets read this (with s.mom) when the concentration rule compares qualifiers.
  s.ready =
    !s.held &&
    s.seen >= WARMUP &&
    s.sinceExit > COOLDOWN &&
    s.mom !== null &&
    s.emaFast > s.emaSlow &&
    s.mom > MOM_TH &&
    !volBlocked;

  // One order in flight per asset: while an order waits to fill, hold.
  if (s.pending !== null) return HOLD;

  if (s.held) {
    const trendFlip = s.seen >= WARMUP && s.emaFast < s.emaSlow;
    const trailing = s.peakClose > 0 && closeF <= s.peakClose * (1 - TRAIL);
    const hardStop = s.entryPrice > 0 && closeF <= s.entryPrice * (1 - STOP);
    if (trendFlip || trailing || hardStop) {
      s.pending = { side: 'sell', t: t as number };
      return '{"action":"sell","pct":100}';
    }
    return HOLD;
  }

  // Flat: look for an entry. This asset must be ready on its own conditions (s.ready,
  // computed above), the whole book must be flat — concentration allows one position
  // across all assets, and a buy already in flight on another asset commits the book —
  // and no other asset that was ready on its own last candle may be stronger.
  if (!s.ready || s.mom === null) return HOLD;
  for (const other of states.values()) {
    if (other === s) continue;
    if (other.held || (other.pending !== null && other.pending.side === 'buy')) return HOLD;
    if (other.ready && other.mom !== null && other.mom > s.mom) return HOLD;
  }
  s.pending = { side: 'buy', t: t as number };
  return `{"action":"buy","pct":${BUY_PCT}}`;
}

/** Every line of stdin, split on "\n" alone and decoded as UTF-8, each answered in lockstep. */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${decide(line)}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
