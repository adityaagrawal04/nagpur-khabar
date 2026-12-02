-- Run once in Supabase: SQL Editor > New query > paste > Run (safe to run again)
-- Persistent admin-login throttling (shared by all serverless instances)
create table if not exists admin_login_attempts (
  key text primary key,
  window_started_at timestamptz not null default now(),
  attempts int not null default 0
);
alter table admin_login_attempts enable row level security;

create or replace function consume_admin_login_attempt(_key text) returns boolean
language plpgsql security definer set search_path = public as $
declare
  attempt_count int;
begin
  delete from admin_login_attempts where window_started_at < now() - interval '1 day';
  insert into admin_login_attempts (key, window_started_at, attempts)
  values (_key, now(), 1)
  on conflict (key) do update
    set window_started_at = case
          when admin_login_attempts.window_started_at < now() - interval '15 minutes' then now()
          else admin_login_attempts.window_started_at
        end,
        attempts = case
          when admin_login_attempts.window_started_at < now() - interval '15 minutes' then 1
          else admin_login_attempts.attempts + 1
        end
  returning attempts into attempt_count;
  return attempt_count <= 5;
end $;
revoke all on function consume_admin_login_attempt(text) from public, anon, authenticated;
grant execute on function consume_admin_login_attempt(text) to service_role;

create table if not exists events (
  id bigint generated always as identity primary key,
  pos int not null default 0,
  d text not null,
  data jsonb not null
);
create table if not exists submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','approved','rejected','done')),
  source text not null default 'web',
  wa_from text,
  wa_message_id text unique,
  ip_hash text,
  data jsonb not null
);
create index if not exists submissions_status_idx on submissions (status, created_at desc);
-- posters/photos sent on WhatsApp before (or without) the event details
create table if not exists wa_media (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  wa_from text not null,
  message_id text unique,
  url text not null
);
-- per-event counters (key = date + name slug, shown as "k" in each event)
create table if not exists event_stats (
  k text primary key,
  views int not null default 0,
  wa_shares int not null default 0,
  other_shares int not null default 0,
  ticket_clicks int not null default 0,
  updated_at timestamptz not null default now()
);
-- who gets the after-event stats message (WhatsApp submitters only)
create table if not exists event_owners (
  k text primary key,
  wa_to text not null,
  org text,
  event_name text not null,
  event_date text not null,
  submission_id uuid,
  attempts int not null default 0,
  stats_sent_at timestamptz,
  created_at timestamptz not null default now()
);
alter table events enable row level security;
alter table submissions enable row level security;
alter table wa_media enable row level security;
alter table event_stats enable row level security;
alter table event_owners enable row level security;

-- shared Food & Places directory items
create table if not exists directory_items (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('food', 'places')),
  pos int not null default 0,
  data jsonb not null
);
create index if not exists directory_items_kind_pos_idx on directory_items (kind, pos);
alter table directory_items enable row level security;

create or replace function replace_events(items jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from events where true;
  insert into events (pos, d, data)
  select (o.ord)::int, e->>'d', e from jsonb_array_elements(items) with ordinality as o(e, ord);
end $$;

create or replace function replace_directory(target_kind text, items jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if target_kind not in ('food', 'places') then raise exception 'bad kind'; end if;
  delete from directory_items where kind = target_kind;
  insert into directory_items (kind, pos, data)
  select target_kind, (o.ord)::int, item from jsonb_array_elements(items) with ordinality as o(item, ord);
end $$;

create or replace function bump_stat(_k text, _col text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if _col not in ('views','wa_shares','other_shares','ticket_clicks') then raise exception 'bad column'; end if;
  if not exists (select 1 from events where data->>'k' = _k) then return; end if;
  insert into event_stats (k) values (_k) on conflict do nothing;
  execute format('update event_stats set %I = %I + 1, updated_at = now() where k = $1', _col, _col) using _k;
end $$;
revoke all on function replace_events(jsonb) from public, anon, authenticated;
revoke all on function replace_directory(text, jsonb) from public, anon, authenticated;
revoke all on function bump_stat(text, text) from public, anon, authenticated;

-- Remove the unpublished/unauthorized Nagpur Reads unofficial editions requested for deletion.
delete from events
where lower(coalesce(data->>'n', '')) like '%nagpur reads%'
  and (
    lower(coalesce(data->>'n', '')) like '%unofficial%'
    or lower(coalesce(data->>'det', '')) like '%unofficial%'
  );

insert into storage.buckets (id, name, public) values ('posters', 'posters', true) on conflict (id) do nothing;
