// PLUS SIGNALS trusted market scanner.
// Deploy as a Supabase Edge Function named "scan-market".
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
// TWELVEDATA_API_KEY, SCAN_TRIGGER_SECRET.
// Low-usage starter set: two major pairs. Each market-data request is shared by both platforms and both expiry options.
const PAIRS = ["EUR/USD", "GBP/USD"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const headers = (key: string) => ({
  "apikey": key,
  "Authorization": `Bearer ${key}`,
  "Content-Type": "application/json",
});

type Candle = { datetime: string; open: number; high: number; low: number; close: number };

function ema(values: number[], period: number): number[] {
  const a = 2 / (period + 1);
  return values.reduce<number[]>((out, v, i) => {
    out.push(i === 0 ? v : v * a + out[i - 1] * (1 - a));
    return out;
  }, []);
}
function analyse(candles: Candle[], platform: "pocket_option" | "quotex") {
  if (candles.length < 35) return null;
  const close = candles.map(c => c.close);
  if (close.some(v => !Number.isFinite(v) || v <= 0)) return null;
  const fast = ema(close, 9), slow = ema(close, 21);
  const macd = fast.map((v, i) => v - slow[i]);
  const macdSignal = ema(macd, 9);
  let gains = 0, losses = 0;
  for (let i = close.length - 14; i < close.length; i++) {
    const d = close[i] - close[i - 1];
    if (d > 0) gains += d; else losses -= d;
  }
  const rsi = losses === 0 ? 100 : 100 - 100 / (1 + gains / losses);
  const last = candles[candles.length - 1], prev = candles[candles.length - 2];
  let up = 0, down = 0;
  if (fast[fast.length - 1] > slow[slow.length - 1]) up++;
  if (fast[fast.length - 1] < slow[slow.length - 1]) down++;
  const upBand = platform === "pocket_option" ? [52, 68] : [53, 67];
  const downBand = platform === "pocket_option" ? [32, 48] : [33, 47];
  if (rsi >= upBand[0] && rsi <= upBand[1]) up++;
  if (rsi >= downBand[0] && rsi <= downBand[1]) down++;
  if (macd[macd.length - 1] > macdSignal[macdSignal.length - 1]) up++;
  if (macd[macd.length - 1] < macdSignal[macdSignal.length - 1]) down++;
  if (last.close > last.open) up++;
  if (last.close < last.open) down++;
  if (last.close > prev.high) up++;
  if (last.close < prev.low) down++;
  const direction = up >= 4 && up > down && last.close > last.open ? "BUY"
    : down >= 4 && down > up && last.close < last.open ? "SELL" : null;
  if (!direction) return null;
  const score = direction === "BUY" ? up : down;
  return {
    direction,
    entry: last.close,
    confidence: Math.round(score / 5 * 100),
    rationale: `EMA 9/21, RSI 14, MACD and candle confirmation passed the ${platform} rules (${score}/5). Reference feed: Twelve Data; verify against the platform quote before entry.`,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return Response.json({ error: "POST required" }, { status: 405, headers: cors });
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const tdKey = Deno.env.get("TWELVEDATA_API_KEY");
  const authorization = req.headers.get("Authorization");
  if (!supabaseUrl || !anonKey || !serviceKey || !tdKey) {
    return Response.json({ error: "Scanner secrets are not configured. Check TWELVEDATA_API_KEY and Supabase function environment." }, { status: 503, headers: cors });
  }
  if (!authorization?.startsWith("Bearer ")) {
    return Response.json({ error: "Sign in to run the scanner." }, { status: 401, headers: cors });
  }
  const userCheck = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authorization },
  });
  if (!userCheck.ok) {
    return Response.json({ error: "Your session is invalid or expired. Please sign in again." }, { status: 401, headers: cors });
  }

  const dbHeaders = headers(serviceKey);
  const counts = { scanned: 0, published: 0, referenceOnly: 0, skipped: 0, errors: [] as string[] };
  const referenceOnlySignals: Array<{ pair: string; platform: string; direction: string; confidence: number }> = [];
  const feedChecks: Array<Record<string, unknown>> = [];
  for (const pair of PAIRS) {
    try {
      const url = new URL("https://api.twelvedata.com/time_series");
      url.searchParams.set("symbol", pair);
      url.searchParams.set("interval", "1min");
      url.searchParams.set("outputsize", "60");
      url.searchParams.set("timezone", "UTC");
      url.searchParams.set("apikey", tdKey);
      const response = await fetch(url);
      const payload = await response.json();
      if (!response.ok || payload.status === "error" || !Array.isArray(payload.values)) {
        throw new Error(payload.message || `Market data unavailable for ${pair}`);
      }
      const candles: Candle[] = payload.values.map((v: Record<string, string>) => ({
        datetime: v.datetime,
        open: Number(v.open), high: Number(v.high), low: Number(v.low), close: Number(v.close),
      })).sort((a: Candle, b: Candle) => Date.parse(a.datetime) - Date.parse(b.datetime));
      counts.scanned++;

      // Add BiQuote as a second FREE reference feed (no key or signup).
      // It is an independent MT5/CFD reference source, NOT Pocket Option/Quotex pricing.
      const biquoteSymbol = pair.replace("/", "");
      let biquoteCheck: Record<string, unknown> = { provider: "BiQuote", symbol: biquoteSymbol, status: "UNAVAILABLE" };
      try {
        const bqUrl = new URL(`https://biquote.io/api/${encodeURIComponent(biquoteSymbol)}/ohlc`);
        bqUrl.searchParams.set("interval", "1m");
        bqUrl.searchParams.set("limit", "3");
        const bqResponse = await fetch(bqUrl, { signal: AbortSignal.timeout(8000) });
        const bqPayload = await bqResponse.json();
        const bars = Array.isArray(bqPayload?.bars) ? bqPayload.bars : [];
        const latestBar = bars[bars.length - 1];
        if (!bqResponse.ok || !latestBar) {
          biquoteCheck = { provider: "BiQuote", symbol: biquoteSymbol, status: "UNAVAILABLE", reason: bqPayload?.message || `HTTP ${bqResponse.status}` };
        } else {
          const bqTime = Date.parse(latestBar.openTime);
          const bqAgeMs = Date.now() - bqTime;
          const bqClose = Number(latestBar.close);
          const tdClose = candles[candles.length - 1].close;
          const divergencePct = Number.isFinite(bqClose) && tdClose > 0
            ? Math.abs((bqClose - tdClose) / tdClose) * 100 : null;
          const fresh = Number.isFinite(bqAgeMs) && bqAgeMs >= -60000 && bqAgeMs <= 300000;
          biquoteCheck = {
            provider: "BiQuote", symbol: biquoteSymbol,
            status: fresh && Number.isFinite(bqClose) && bqClose > 0 ? "REFERENCE_OK" : "STALE_OR_INVALID",
            latestCandleTime: latestBar.openTime,
            latestClose: Number.isFinite(bqClose) ? bqClose : null,
            source: latestBar.source || bqPayload?.source || "BiQuote MT5/CFD feed",
            divergenceFromTwelveDataPercent: divergencePct === null ? null : Number(divergencePct.toFixed(5)),
            note: "Indicative reference price; not a Pocket Option or Quotex quote."
          };
        }
      } catch (bqError) {
        biquoteCheck = { provider: "BiQuote", symbol: biquoteSymbol, status: "UNAVAILABLE", reason: bqError instanceof Error ? bqError.message : String(bqError) };
      }
      feedChecks.push({ pair, twelveData: "REFERENCE_OK", biquote: biquoteCheck });

      for (const platform of ["pocket_option", "quotex"] as const) {
        const result = analyse(candles, platform);
        if (!result) { counts.skipped++; continue; }

        // Twelve Data is a general FX reference feed, not a verified broker quote.
        // Keep analysis visible for diagnostics, but never publish it as a broker signal.
        referenceOnlySignals.push({
          pair,
          platform,
          direction: result.direction,
          confidence: result.confidence,
        });
        counts.referenceOnly++;
        continue;

        // Publication remains disabled until a verified broker-specific feed is connected.
        for (const expirySeconds of [60, 300]) {
          const recentUrl = new URL(`${supabaseUrl}/rest/v1/signals`);
          recentUrl.searchParams.set("select", "id");
          recentUrl.searchParams.set("pair", `eq.${pair}`);
          recentUrl.searchParams.set("platform", `eq.${platform}`);
          recentUrl.searchParams.set("expiry_seconds", `eq.${expirySeconds}`);
          recentUrl.searchParams.set("published_at", `gte.${new Date(Date.now() - 60_000).toISOString()}`);
          recentUrl.searchParams.set("limit", "1");
          const recent = await fetch(recentUrl, { headers: dbHeaders });
          if (!recent.ok) throw new Error("Could not check duplicate signals.");
          if ((await recent.json()).length) { counts.skipped++; continue; }

          const publishedAt = new Date();
          const expiresAt = new Date(publishedAt.getTime() + expirySeconds * 1000);
          const insert = await fetch(`${supabaseUrl}/rest/v1/signals`, {
            method: "POST",
            headers: { ...dbHeaders, "Prefer": "return=minimal" },
            body: JSON.stringify({
              pair,
              platform,
              direction: result.direction,
              signal_type: expirySeconds === 60 ? "AI 1 MIN" : "AI 5 MIN",
              entry_price: result.entry,
              status: "PENDING",
              rationale: result.rationale,
              published_at: publishedAt.toISOString(),
              expires_at: expiresAt.toISOString(),
              expiry_seconds: expirySeconds,
              confidence_score: result.confidence,
              data_source: "Twelve Data",
            }),
          });
          if (!insert.ok) throw new Error(`Signal insert failed: ${await insert.text()}`);
          counts.published++;
        }
      }
    } catch (error) {
      counts.errors.push(`${pair}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return Response.json({
    ...counts,
    referenceOnlySignals,
    feedChecks,
    signalsPublished: false,
    note: "Twelve Data and BiQuote are general reference feeds only. BiQuote is an indicative MT5/CFD source, not a verified Pocket Option or Quotex quote. Broker signal publishing remains disabled until broker-specific prices are independently verified. No signal is created from these reference prices.",
  }, { headers: { ...cors, "Content-Type": "application/json" } });
});
