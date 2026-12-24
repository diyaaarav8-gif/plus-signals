-- PLUS SIGNALS: Pocket Option signal tracking migration
-- Run once in Supabase SQL Editor after the existing schema.sql.
-- This prepares the database for expiry-based binary-option signal records.
-- It does not generate signals or mark outcomes automatically.

alter table public.signals
  add column if not exists expiry_seconds integer,
  add column if not exists result_price numeric,
  add column if not exists result_checked_at timestamptz,
  add column if not exists confidence_score numeric,
  add column if not exists data_source text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'signals_expiry_seconds_positive'
      and conrelid = 'public.signals'::regclass
  ) then
    alter table public.signals
      add constraint signals_expiry_seconds_positive
      check (expiry_seconds is null or expiry_seconds > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'signals_confidence_score_range'
      and conrelid = 'public.signals'::regclass
  ) then
    alter table public.signals
      add constraint signals_confidence_score_range
      check (confidence_score is null or (confidence_score >= 0 and confidence_score <= 100));
  end if;
end $$;

create index if not exists signals_published_at_desc_idx
  on public.signals (published_at desc);

create index if not exists signals_outcome_published_at_idx
  on public.signals (outcome, published_at desc);

comment on column public.signals.expiry_seconds is
  'Configured Pocket Option trade duration in seconds; never assume a five-minute default.';
comment on column public.signals.result_checked_at is
  'Timestamp when a trusted result-checking process confirmed the outcome.';
comment on column public.signals.result_price is
  'Market price recorded by the trusted result-checking process at expiry.';
comment on column public.signals.confidence_score is
  'Optional strategy score from 0 to 100; not a probability or guarantee of winning.';
comment on column public.signals.data_source is
  'Name of the market-data source used to create or verify this signal.';
