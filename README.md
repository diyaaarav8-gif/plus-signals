# PLUS SIGNALS — corrected starter foundation

This package restores the missing Vite/React files and initial Supabase schema. It is a foundation, not a finished live trading service.

## Included
- React + TypeScript + Vite project configuration
- Responsive black/gold customer interface with separate navigation sections
- Supabase client setup and sign-in/sign-up form
- Initial database tables for profiles, signals, signal events, memberships and support tickets
- PWA configuration

## Setup
1. Upload the contents of this ZIP into the root of your GitHub repository, preserving folders.
2. In a Node-capable workspace run `npm install`, then `npm run build`.
3. Create a Supabase project and run `supabase/schema.sql` in its SQL Editor.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables.

## Not implemented yet
Live 30-pair scanner, market feed, five-minute server-side trade enforcement, verified payments, push notifications, permanent audited outcome processor, production admin actions and AI support provider. Do not treat demo placeholders as live trading signals. No signal guarantees profit.
