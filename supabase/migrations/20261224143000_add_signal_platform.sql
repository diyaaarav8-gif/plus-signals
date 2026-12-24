-- Keep each platform's signal history and performance isolated.
alter table public.signals
  add column if not exists platform text not null default 'pocket_option';

alter table public.signals
  drop constraint if exists signals_platform_check;

alter table public.signals
  add constraint signals_platform_check
  check (platform in ('pocket_option', 'quotex'));

create index if not exists signals_platform_published_at_idx
  on public.signals (platform, published_at desc);
