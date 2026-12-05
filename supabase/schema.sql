-- KRISHAK — Supabase (Postgres) schema
-- Mirrors the existing Firestore data model (firebase-blueprint.json).
--
-- Security model
-- --------------
-- The browser authenticates with Firebase. It NEVER talks to Supabase directly,
-- because the Supabase secret key must stay server-side. All writes go through
-- the KRISHAK Express server (server.ts), which currently uses the service-role
-- key without verifying a Firebase ID token. The /api/db/* routes accept
-- caller-supplied owner/user ids; their query filters are not an authorization
-- boundary because the service role bypasses RLS. Do not rely on those routes
-- for user-data isolation until token verification is implemented and identity
-- is derived from the verified token. RLS still applies to direct anon and
-- authenticated Supabase roles; the service role bypasses it.
--
-- This file is idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- Core identity
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id                 text primary key,
  display_name       text not null,
  email              text,
  role               text not null default 'FARMER',
  preferred_language text not null default 'en',
  state              text,
  district           text,
  village            text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.admins (
  id         text primary key,
  email      text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Farm data
-- ---------------------------------------------------------------------------
create table if not exists public.farms (
  id                            text primary key,
  owner_id                      text not null,
  farmer_name                   text not null,
  state                         text not null,
  district                      text not null,
  village                       text not null,
  tehsil                        text,
  khata_number                  text,
  khesra_number                 text,
  soil_type                     text,
  farm_name                     text not null,
  crop_type                     text not null,
  planting_date                 text,
  crop_stage                    text not null,
  area_hectares                 numeric,
  irrigation_method             text not null,
  drainage_condition            text not null check (drainage_condition in ('GOOD','MODERATE','POOR')),
  expected_yield_quintals_per_ha numeric,
  expected_price_per_quintal    numeric,
  center_lat                    numeric,
  center_lng                    numeric,
  alert_preferences             jsonb,
  is_demo                       boolean not null default false,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now()
);

-- Forward migration for optional provenance / monitoring metadata that does not
-- warrant a dedicated column. Idempotent.
alter table public.farms add column if not exists metadata jsonb not null default '{}'::jsonb;

create table if not exists public.farm_boundaries (
  id                        text primary key,
  farm_id                   text not null,
  owner_id                  text not null,
  points                    jsonb not null default '[]'::jsonb,
  calculated_area_hectares  numeric,
  updated_at                timestamptz not null default now()
);

create table if not exists public.crop_observations (
  id         text primary key,
  farm_id    text not null,
  owner_id   text not null,
  crop_type  text not null,
  stage      text not null,
  note       text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.crop_screenings (
  id               text primary key,
  farm_id          text not null,
  owner_id         text not null,
  crop_type        text not null,
  image_name       text not null,
  analysis_summary text not null,
  uncertainty_note text not null,
  next_steps       jsonb not null default '[]'::jsonb,
  model_used       text not null,
  created_at       timestamptz not null default now()
);

create table if not exists public.weather_snapshots (
  id              text primary key,
  farm_id         text not null,
  owner_id        text not null,
  provider        text not null,
  current_temp_c  numeric,
  humidity_pct    numeric,
  rainfall_mm     numeric,
  wind_kmh        numeric,
  fetched_at      timestamptz not null default now()
);

create table if not exists public.risk_reports (
  id           text primary key,
  farm_id      text not null,
  owner_id     text not null,
  risk_index   numeric,
  risk_category text not null check (risk_category in ('LOW','MODERATE','HIGH','SEVERE')),
  rule_version text not null,
  summary      text not null,
  created_at   timestamptz not null default now()
);

create table if not exists public.financial_scenarios (
  id                            text primary key,
  farm_id                       text not null,
  owner_id                      text not null,
  scenario_name                 text not null,
  gross_value                   numeric,
  baseline_loss_amount          numeric,
  post_intervention_loss_amount numeric,
  avoided_loss                  numeric,
  net_benefit                   numeric,
  created_at                    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- District / disaster
-- ---------------------------------------------------------------------------
create table if not exists public.district_scenarios (
  id          text primary key,
  owner_id    text not null,
  state       text not null,
  district    text not null,
  hazard_type text not null,
  title       text not null,
  is_simulated boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.villages (
  id            text primary key,
  owner_id      text not null,
  state         text not null,
  district      text not null,
  village_name  text not null,
  crop_area_ha  numeric,
  risk_score    numeric,
  is_simulated  boolean not null default true,
  updated_at    timestamptz not null default now()
);

create table if not exists public.resource_inventories (
  id                 text primary key,
  owner_id           text not null,
  district           text not null,
  resource_type      text not null,
  available_quantity numeric,
  cost_per_unit      numeric,
  updated_at         timestamptz not null default now()
);

create table if not exists public.resource_allocations (
  id                      text primary key,
  owner_id                text not null,
  district                text not null,
  objective_summary       text not null,
  total_allocated_cost    numeric,
  total_protected_area_ha numeric,
  is_simulated            boolean not null default true,
  created_at              timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Farmer engagement
-- ---------------------------------------------------------------------------
create table if not exists public.alerts (
  id         text primary key,
  owner_id   text not null,
  farm_id    text,
  title_en   text not null,
  title_hi   text not null,
  message_en text not null,
  message_hi text not null,
  severity   text not null check (severity in ('INFO','WARNING','CRITICAL')),
  is_read    boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.action_logs (
  id          text primary key,
  owner_id    text not null,
  farm_id     text,
  action_type text not null,
  summary     text not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.voice_command_logs (
  id            text primary key,
  owner_id      text not null,
  intent_action text not null,
  language      text not null check (language in ('en','hi')),
  executed      boolean not null default false,
  created_at    timestamptz not null default now()
);

create table if not exists public.satellite_observations (
  id         text primary key,
  farm_id    text not null,
  owner_id   text not null,
  provider   text not null,
  status     text not null check (status in ('UNCONFIGURED','AVAILABLE','CLOUD_OBSCURED')),
  note       text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.expert_reviews (
  id          text primary key,
  screening_id text not null,
  farm_id     text not null,
  owner_id    text not null,
  expert_id   text not null,
  status      text not null check (status in ('PENDING','REVIEWED','ESCALATED')),
  notes       text not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Smart alerts (Phase 9/17)
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id                text primary key,
  user_id           text not null,
  farm_id           text,
  farm_name         text,
  hazard_type       text check (hazard_type in ('FLOOD','HEAVY_RAINFALL','DROUGHT','HEATWAVE','STRONG_WIND')),
  category          text,
  severity          text check (severity in ('LOW','MODERATE','HIGH','SEVERE','UNKNOWN')),
  risk_score        numeric,
  horizon           text check (horizon in ('NOW','24H','48H','72H','7D')),
  source_type       text check (source_type in ('FORECAST','OBSERVATION','SIMULATION','NONE')),
  data_status       text check (data_status in ('LIVE','CACHED','SIMULATED','UNAVAILABLE')),
  title_en          text not null,
  title_hi          text not null,
  message_en        text not null,
  message_hi        text not null,
  reason_en         text,
  reason_hi         text,
  language          text check (language in ('en','hi')),
  source            text,
  dedup_key         text,
  is_read           boolean not null default false,
  read_at           text,
  delivery_status   text check (delivery_status in ('PENDING','DELIVERED','FAILED','SKIPPED')),
  delivery_channels jsonb not null default '[]'::jsonb,
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table if not exists public.notification_preferences (
  user_id              text primary key,
  enabled_hazards      jsonb not null default '[]'::jsonb,
  min_severity         text not null default 'MODERATE' check (min_severity in ('MODERATE','HIGH','SEVERE')),
  in_app_enabled       boolean not null default true,
  browser_push_enabled boolean not null default false,
  quiet_hours_enabled  boolean not null default false,
  quiet_hours_start    text,
  quiet_hours_end      text,
  updated_at           timestamptz not null default now()
);

create table if not exists public.notification_deliveries (
  id              text primary key,
  notification_id text not null,
  user_id         text not null,
  channel         text not null check (channel in ('IN_APP','BROWSER_PUSH')),
  status          text not null check (status in ('PENDING','DELIVERED','FAILED','SKIPPED')),
  attempted_at    timestamptz not null default now()
);

create table if not exists public.risk_history (
  id             text primary key,
  user_id        text not null,
  assessed_at    text not null,
  horizon        text check (horizon in ('NOW','24H','48H','72H','7D')),
  data_freshness text check (data_freshness in ('LIVE','CACHED','UNAVAILABLE')),
  is_demo        boolean not null default false,
  summary        jsonb,
  items          jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now()
);

-- Mandi price alerts (previously browser-localStorage only).
create table if not exists public.mandi_alerts (
  id         text primary key,
  user_id    text not null,
  commodity  text not null,
  market     text,
  alert_type text not null check (alert_type in ('ABOVE','BELOW')),
  threshold  numeric not null,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index if not exists farms_owner_idx            on public.farms (owner_id);
create index if not exists farm_boundaries_farm_idx   on public.farm_boundaries (farm_id);
create index if not exists crop_observations_farm_idx on public.crop_observations (farm_id);
create index if not exists crop_screenings_farm_idx   on public.crop_screenings (farm_id);
create index if not exists financial_scenarios_farm_idx on public.financial_scenarios (farm_id);
create index if not exists alerts_owner_idx           on public.alerts (owner_id);
create index if not exists notifications_user_idx     on public.notifications (user_id);
create index if not exists risk_history_user_idx      on public.risk_history (user_id);
create index if not exists mandi_alerts_user_idx      on public.mandi_alerts (user_id);

-- ---------------------------------------------------------------------------
-- Privileges
-- Tables created by the `postgres` superuser over a direct psql connection do
-- not inherit the default grants Supabase applies to its API roles, so grant
-- them explicitly. RLS (below) still gates anon/authenticated; service_role
-- bypasses RLS.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema public to anon;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security — deny by default
-- The server writes with the service-role key (bypasses RLS). Owner policies
-- below activate only when Firebase is bridged via Supabase third-party auth.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
  tables text[] := array[
    'profiles','admins','farms','farm_boundaries','crop_observations','crop_screenings',
    'weather_snapshots','risk_reports','financial_scenarios','district_scenarios','villages',
    'resource_inventories','resource_allocations','alerts','action_logs','voice_command_logs',
    'satellite_observations','expert_reviews','notifications','notification_preferences',
    'notification_deliveries','risk_history','mandi_alerts'
  ];
begin
  foreach t in array tables loop
    execute format('alter table public.%I enable row level security;', t);
  end loop;
end $$;

-- Owner policies (only match when auth.jwt()->>'sub' equals the owner id).
do $$
declare
  spec text;
  specs text[] := array[
    'farms:owner_id','farm_boundaries:owner_id','crop_observations:owner_id','crop_screenings:owner_id',
    'weather_snapshots:owner_id','risk_reports:owner_id','financial_scenarios:owner_id',
    'district_scenarios:owner_id','villages:owner_id','resource_inventories:owner_id',
    'resource_allocations:owner_id','alerts:owner_id','action_logs:owner_id',
    'voice_command_logs:owner_id','satellite_observations:owner_id','expert_reviews:owner_id',
    'profiles:id','notifications:user_id','notification_preferences:user_id',
    'notification_deliveries:user_id','risk_history:user_id','mandi_alerts:user_id'
  ];
  tbl text; col text;
begin
  foreach spec in array specs loop
    tbl := split_part(spec, ':', 1);
    col := split_part(spec, ':', 2);
    execute format('drop policy if exists krishak_owner_select on public.%I;', tbl);
    execute format(
      'create policy krishak_owner_select on public.%I for select using (auth.jwt() ->> ''sub'' = %I);',
      tbl, col
    );
    execute format('drop policy if exists krishak_owner_write on public.%I;', tbl);
    execute format(
      'create policy krishak_owner_write on public.%I for all using (auth.jwt() ->> ''sub'' = %I) with check (auth.jwt() ->> ''sub'' = %I);',
      tbl, col, col
    );
  end loop;
end $$;
