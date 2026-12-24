# PLUS SIGNALS scanner deployment

## What this adds
A protected Supabase Edge Function that requests 1-minute or 5-minute FX candles from Twelve Data, scores EMA(9/21), RSI(14), MACD alignment and candle confirmation, then publishes only setups scoring at least 4/5. It suppresses duplicate pair/expiry signals for 60 seconds.

## Important limitations
- This is a reference-FX scanner, not a Pocket Option OTC feed. Twelve Data FX quotes may differ from a broker's displayed price.
- Do not use a signal unless the pair is supported by the broker and its current quote is close to the recorded entry.
- A score/confidence field is a strategy score, not a statistical win probability.
- This function does not verify wins/losses. A separate trusted expiry-price checker must be implemented before performance stats can be trusted.
- It is not scheduled automatically by this commit. Configure a secure scheduler after deployment.

## Deploy in Supabase
1. Install/use the Supabase CLI and link the existing Supabase project.
2. Deploy: `supabase functions deploy market-scanner`.
3. Set function secrets (never put these in the website):
   - `TWELVE_DATA_API_KEY`: your Twelve Data API key.
   - `SCAN_SECRET`: a long random secret used by the scheduler.
   - Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions.
4. Call the function with POST, header `x-scanner-secret: YOUR_SCAN_SECRET`, and JSON body `{"expiry_seconds":60}` or `{"expiry_seconds":300}`.
5. Run `supabase/pocket-options-signals.sql` in Supabase SQL Editor first if it has not already been run.

## Data provider
Get an API key from https://twelvedata.com/. Check its current plan limits before scheduling repeated scans. The free/low-tier limits may not support scanning every pair every minute.
