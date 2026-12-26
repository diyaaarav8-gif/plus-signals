// PLUS SIGNALS market scanner (Supabase Edge Function)
// Uses Twelve Data FX candles. This does NOT support Pocket Option OTC quotes.
const PAIRS = ["EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD", "USD/CAD"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-scanner-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Candle = { datetime: string; open: string; high: string; low: string; close: string; };

function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const result: number[] = [];
  values.forEach((v, i) => result.push(i === 0 ? v : v * k + result[i - 1] * (1 - k)));
  return result;
}
function rsi(values: number[], period = 14): number {
  let gains = 0, losses = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    if (change > 0) gains += change; else losses -= change;
  }
  if (losses === 0) return 100;
  const rs = (gains / period) / (losses / period);
  return 100 - 100 / (1 + rs);
}
function analyse(candles: Candle[]) {
  const closes = candles.map(c => Number(c.close));
  const last = candles[candles.length - 1];
  const previous = candles[candles.length - 2];
  const fast = ema(closes, 9);
  const slow = ema(closes, 21);
  const macdLine = fast.map((v, i) => v - slow[i]);
  const macdSignal = ema(macdLine, 9);
  const currentRsi = rsi(closes);
  const bullishCandle = Number(last.close) > Number(last.open);
  const bearishCandle = Number(last.close) < Number(last.open);
  const bullishBreak = Number(last.close) > Number(previous.high);
  const bearishBreak = Number(last.close) < Number(previous.low);
  let up = 0, down = 0;
  if (fast.at(-1)! > slow.at(-1)!) up++;
  else if (fast.at(-1)! < slow.at(-1)!) down++;
  if (currentRsi >= 52 && currentRsi <= 68) up++;
  else if (currentRsi <= 48 && currentRsi >= 32) down++;
  if (macdLine.at(-1)! > macdSignal.at(-1)!) up++;
  else if (macdLine.at(-1)! < macdSignal.at(-1)!) down++;
  if (bullishCandle) up++;
  if (bearishCandle) down++;
  if (bullishBreak) up++;
  if (bearishBreak) down++;
  const direction = up >= 4 && up > down ? "BUY" : down >= 4 && down > up ? "SELL" : null;
  const score = direction === "BUY" ? up : direction === "SELL" ? down : Math.max(up, down);
  return {
    direction,
    score,
    confidence: Math.round(score / 5 * 100),
    entry: Number(last.close),
    rsi: Number(currentRsi.toFixed(2)),
    ema9: fast.at(-1),
    ema21: slow.at(-1),
    candleTime: last.datetime,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return Response.json({ error: "POST required" }, { status: 405, headers: cors });

  const secret = Deno.env.get("SCAN_SECRET");
  const provided = req.headers.get("x-scanner-secret");
  if (!secret || !provided || provided !== secret) {
    return Response.json({ error: "Unauthorized scanner request" }, { status: 401, headers: cors });
  }
  const apiKey = Deno.env.get("TWELVE_DATA_API_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!apiKey || !supabaseUrl || !serviceKey) {
    return Response.json({ error: "Scanner secrets are not configured" }, { status: 503, headers: cors });
  }

  let expiry: 60 | 300 = 60;
  try {
    const body = await req.json();
    if (body?.expiry_seconds === 300) expiry = 300;
    else if (body?.expiry_seconds !== undefined && body.expiry_seconds !== 60) {
      return Response.json({ error: "expiry_seconds must be 60 or 300" }, { status: 400, headers: cors });
    }
  } catch { /* Empty body defaults to one minute. */ }

  const interval = expiry === 60 ? "1min" : "5min";
  const supabaseHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };
  const results: Array<Record<string, unknown>> = [];
  for (const pair of PAIRS) {
    try {
      const url = new URL("https://api.twelvedata.com/time_series");
      url.searchParams.set("symbol", pair);
      url.searchParams.set("interval", interval);
      url.searchParams.set("outputsize", "80");
      url.searchParams.set("format", "JSON");
      url.searchParams.set("apikey", apiKey);
      const response = await fetch(url);
      const payload = await response.json();
      if (!response.ok || payload.status === "error" || !Array.isArray(payload.values) || payload.values.length < 30) {
        results.push({ pair, status: "SKIPPED", reason: payload.message || "Insufficient candle data" });
        continue;
      }
      const candles = (payload.values as Candle[]).slice().reverse();
      const latestAge = Date.now() - new Date(candles.at(-1)!.datetime.replace(" ", "T") + "Z").getTime();
      if (!Number.isFinite(latestAge) || latestAge > (expiry === 60 ? 180000 : 600000)) {
        results.push({ pair, status: "SKIPPED", reason: "Market candle is stale" });
        continue;
      }
      const setup = analyse(candles);
      if (!setup.direction || setup.score < 4) {
        results.push({ pair, status: "NO_SIGNAL", score: setup.score, rsi: setup.rsi });
        continue;
      }
      // Twelve Data is a general FX reference feed, not a verified Pocket Option
      // or Quotex quote feed. Never publish these prices as broker signals.
      results.push({
        pair,
        status: "REFERENCE_ONLY_NOT_PUBLISHED",
        direction: setup.direction,
        confidence_score: setup.confidence,
        reason: "Broker-specific live price feed is not connected.",
      });
      continue;
      const duplicateUrl = new URL(`${supabaseUrl}/rest/v1/signals`);
      duplicateUrl.searchParams.set("select", "id");
      duplicateUrl.searchParams.set("pair", `eq.${pair}`);
      duplicateUrl.searchParams.set("expiry_seconds", `eq.${expiry}`);
      duplicateUrl.searchParams.set("published_at", `gte.${new Date(Date.now() - 60000).toISOString()}`);
      const duplicateCheck = await fetch(duplicateUrl, { headers: supabaseHeaders });
      const duplicates = await duplicateCheck.json();
      if (Array.isArray(duplicates) && duplicates.length) {
        results.push({ pair, status: "DUPLICATE_SUPPRESSED" });
        continue;
      }
      const publishedAt = new Date().toISOString();
      const expiresAt = new Date(Date.now() + expiry * 1000).toISOString();
      const insert = await fetch(`${supabaseUrl}/rest/v1/signals`, {
        method: "POST",
        headers: supabaseHeaders,
        body: JSON.stringify({
          pair,
          direction: setup.direction,
          signal_type: "CONFIRMED",
          entry_price: setup.entry,
          status: "PENDING",
          outcome: null,
          rationale: `EMA 9/21 trend, RSI ${setup.rsi}, MACD alignment and candle confirmation. Score ${setup.score}/5. FX reference feed; verify broker quote before entry.`,
          published_at: publishedAt,
          expires_at: expiresAt,
          expiry_seconds: expiry,
          confidence_score: setup.confidence,
          data_source: "Twelve Data FX",
        }),
      });
      if (!insert.ok) {
        results.push({ pair, status: "PUBLISH_ERROR", reason: await insert.text() });
        continue;
      }
      results.push({ pair, status: "PUBLISHED", direction: setup.direction, entry: setup.entry, expiry_seconds: expiry, confidence_score: setup.confidence });
    } catch (error) {
      results.push({ pair, status: "ERROR", reason: String(error) });
    }
  }
  return Response.json({
    provider: "Twelve Data FX",
    expiry_seconds: expiry,
    note: "Reference FX quotes only. OTC instruments are not supported by this feed. No outcome is recorded until a separate trusted expiry-price check runs.",
    results,
  }, { headers: { ...cors, "Content-Type": "application/json" } });
});
