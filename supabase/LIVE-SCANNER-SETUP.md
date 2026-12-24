# Live scanner setup

The app currently reads signal records from Supabase. This Edge Function is the trusted server-side publisher that can create real, source-attributed signals.

## Important limitations
- This uses Twelve Data's standard FX candles as a reference feed. It does **not** read Pocket Option or Quotex OTC prices.
- Signals are published only when the indicator checks pass. They are not guaranteed wins.
- This first version publishes separate 1-minute and 5-minute records. It does not yet verify WIN/LOSS at expiry.
- Never put the service-role key or Twelve Data key in the browser app.

## Deploy
1. Install the Supabase CLI and link the existing Supabase project.
2. Apply database migrations in this order if they have not already been applied:
   - `supabase/pocket-options-signals.sql`
   - `supabase/platform-mode.sql`
3. Set Edge Function secrets:
   - `TWELVEDATA_API_KEY`
   - `SCAN_TRIGGER_SECRET` (a long random secret)
   - Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions when configured.
4. Deploy: `supabase functions deploy scan-market`
5. Invoke with POST to `/functions/v1/scan-market` and header `x-scan-secret: YOUR_SCAN_TRIGGER_SECRET`.
6. Schedule the invocation every 5 minutes using a trusted scheduler. Do not expose the trigger secret in the frontend.

## Low-usage starter configuration
- The scanner starts with EUR/USD and GBP/USD only.
- It makes one Twelve Data request per pair per scan; the same candles are reused for Pocket Option and Quotex, and for both 1-minute and 5-minute signal records.
- At a 5-minute schedule, this is about 576 market-data requests per day (2 pairs × 288 scans), before retries. This is below the Basic plan's stated 800 daily credits, but leaves limited headroom and must be monitored.
- Do not add more pairs or increase scan frequency on the Basic plan without recalculating usage.

## Market-data account
Twelve Data requires an API key. Its Basic plan has a limited request allowance, so scanning ten pairs every minute may exceed the free quota. Review current plan limits and commercial-use terms before showing the feed to app customers.
