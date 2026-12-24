# PLUS SIGNALS setup

## App
- This is a Vite + React + TypeScript web app.
- Run `npm install`, then `npm run build` in a Node.js environment.
- Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the hosting provider.
- Never put a Supabase service-role key in browser code or commit secrets.

## Supabase
1. Run `supabase/schema.sql` once if the base tables have not been created.
2. Run `supabase/pocket-options-signals.sql` to add Pocket Option expiry and result-tracking fields.
3. Keep Row Level Security enabled. Admin publishing and outcome updates must be performed by a trusted server, not by a public browser client.

## Signal integrity
- The dashboard reads published records from `public.signals`; it does not invent sample signals.
- The daily totals use the Africa/Lagos calendar day.
- The expiry countdown displays the configured `expires_at` value. Reaching expiry does not itself prove a win or loss.
- A trusted market-data process must verify the market price at expiry and write the outcome, result price and result-check timestamp.
- No signal result or win rate should be fabricated or presented as guaranteed.
- Signals are informational. Users place trades manually; there is no broker execution integration.

## Deployment
- A commit to the connected GitHub branch may trigger the hosting provider's deployment.
- Confirm the deployment is healthy and run the production build before treating the updated site as live.
