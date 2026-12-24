-- PLUS SIGNALS: isolate Pocket Option and Quotex records.
-- Run once in the Supabase SQL Editor after the base signals table exists.
-- Existing records are assigned to Pocket Option for backward compatibility.
alter table public.signals
  add column if not exists platform text not null default 'pocket_option';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'signals_platform_allowed'
      and conrelid = 'public.signals'::regclass
  ) then
    alter table public.signals
      add constraint signals_platform_allowed
      check (platform in ('pocket_option', 'quotex'));
  end if;
end $$;

create index if not exists signals_platform_published_at_idx
  on public.signals (platform, published_at desc);

comment on column public.signals.platform is
  'Signal destination platform. Pocket Option and Quotex records must remain separate.';
