-- PLUS SIGNALS signal fields used by the app and scanner.
-- Safe to run on an existing database; does not delete existing signal records.
alter table public.signals
  add column if not exists platform text not null default 'pocket_option',
  add column if not exists expiry_seconds integer,
  add column if not exists confidence_score integer,
  add column if not exists data_source text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'signals_platform_check'
      and conrelid = 'public.signals'::regclass
  ) then
    alter table public.signals
      add constraint signals_platform_check
      check (platform in ('pocket_option', 'quotex'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'signals_expiry_seconds_check'
      and conrelid = 'public.signals'::regclass
  ) then
    alter table public.signals
      add constraint signals_expiry_seconds_check
      check (expiry_seconds is null or expiry_seconds in (60, 300));
  end if;
end $$;

create index if not exists signals_platform_published_at_idx
  on public.signals (platform, published_at desc);
