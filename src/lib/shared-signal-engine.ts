/**
 * Shared indicator engine for Pocket Option and Quotex.
 * The indicator calculations are common; platform policies remain isolated.
 * This module evaluates reference candles only and does not guarantee outcomes.
 */
export type SignalPlatform = "pocket_option" | "quotex";
export type Candle = { open: number; high: number; low: number; close: number; time: string };
export type Direction = "UP" | "DOWN";
export type Analysis = {
  platform: SignalPlatform;
  direction: Direction | null;
  score: number;
  confidence: number;
  entry: number;
  indicators: { ema9: number; ema21: number; rsi14: number; macd: number; macdSignal: number };
  reason: string;
};

type StrategyConfig = {
  minimumScore: number;
  rsiUp: [number, number];
  rsiDown: [number, number];
  requireCandleAgreement: boolean;
};

// Same indicator set, independently tunable platform policies.
// These are conservative initial research settings, not validated accuracy claims.
export const STRATEGIES: Record<SignalPlatform, StrategyConfig> = {
  pocket_option: {
    minimumScore: 4,
    rsiUp: [52, 68],
    rsiDown: [32, 48],
    requireCandleAgreement: true,
  },
  quotex: {
    minimumScore: 4,
    rsiUp: [53, 67],
    rsiDown: [33, 47],
    requireCandleAgreement: true,
  },
};

function ema(values: number[], period: number): number[] {
  const alpha = 2 / (period + 1);
  return values.reduce<number[]>((out, value, index) => {
    out.push(index === 0 ? value : value * alpha + out[index - 1] * (1 - alpha));
    return out;
  }, []);
}

function rsi(values: number[], period = 14): number {
  let gains = 0;
  let losses = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const delta = values[i] - values[i - 1];
    if (delta > 0) gains += delta;
    else losses -= delta;
  }
  if (losses === 0) return 100;
  const rs = gains / Math.max(losses, Number.EPSILON);
  return 100 - 100 / (1 + rs);
}

export function analyseForPlatform(
  candles: Candle[],
  platform: SignalPlatform,
): Analysis | null {
  if (candles.length < 35 || candles.some(c =>
    ![c.open, c.high, c.low, c.close].every(Number.isFinite) ||
    c.high < c.low || c.close <= 0 || c.open <= 0
  )) return null;

  const policy = STRATEGIES[platform];
  const closes = candles.map(c => c.close);
  const fast = ema(closes, 9);
  const slow = ema(closes, 21);
  const macdLine = fast.map((v, i) => v - slow[i]);
  const macdSignalLine = ema(macdLine, 9);
  const currentRsi = rsi(closes);
  const last = candles[candles.length - 1];
  const previous = candles[candles.length - 2];

  let up = 0;
  let down = 0;
  if (fast[fast.length - 1] > slow[slow.length - 1]) up++;
  else if (fast[fast.length - 1] < slow[slow.length - 1]) down++;
  if (currentRsi >= policy.rsiUp[0] && currentRsi <= policy.rsiUp[1]) up++;
  if (currentRsi >= policy.rsiDown[0] && currentRsi <= policy.rsiDown[1]) down++;
  if (macdLine[macdLine.length - 1] > macdSignalLine[macdSignalLine.length - 1]) up++;
  else if (macdLine[macdLine.length - 1] < macdSignalLine[macdSignalLine.length - 1]) down++;
  if (last.close > last.open) up++;
  else if (last.close < last.open) down++;
  if (last.close > previous.high) up++;
  else if (last.close < previous.low) down++;

  let direction: Direction | null = null;
  if (up >= policy.minimumScore && up > down) direction = "UP";
  if (down >= policy.minimumScore && down > up) direction = "DOWN";
  if (policy.requireCandleAgreement && direction === "UP" && last.close <= last.open) direction = null;
  if (policy.requireCandleAgreement && direction === "DOWN" && last.close >= last.open) direction = null;

  const score = direction === "UP" ? up : direction === "DOWN" ? down : Math.max(up, down);
  return {
    platform,
    direction,
    score,
    confidence: Math.round(score / 5 * 100),
    entry: last.close,
    indicators: {
      ema9: fast[fast.length - 1],
      ema21: slow[slow.length - 1],
      rsi14: Number(currentRsi.toFixed(2)),
      macd: macdLine[macdLine.length - 1],
      macdSignal: macdSignalLine[macdSignalLine.length - 1],
    },
    reason: direction
      ? `Shared EMA/RSI/MACD and candle checks passed the ${platform} policy (${score}/5).`
      : `No setup passed the ${platform} policy; no signal emitted.`,
  };
}
