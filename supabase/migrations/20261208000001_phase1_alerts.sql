-- Phase 1: customer alerts + problem intake
-- Alerts are keyed on SERVICE LOCATION, not phone number or account.
-- One phone can subscribe to many addresses, and each address gets its own
-- alert; deliveries are never de-duplicated by phone.

create extension if not exists postgis with schema extensions;

-- ---------------------------------------------------------------------------
-- Districts and the operators who can act for them
-- ---------------------------------------------------------------------------
create table public.districts (
  id                      uuid primary key default gen_random_uuid(),
  slug                    text not null unique,          -- used in sign-up URLs, e.g. /signup/district-7
  name                    text not null,                 -- shown to customers and in texts
  sms_prefix              text not null,                 -- leads every text, e.g. "RWD 7"
  twilio_messaging_service_sid text,                     -- set once the district's 10DLC campaign is approved
  twilio_from_number      text,                          -- E.164; used in dev or when no messaging service
  created_at              timestamptz not null default now()
);

create table public.operator_districts (
  user_id     uuid not null references auth.users(id) on delete cascade,
  district_id uuid not null references public.districts(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, district_id)
);

-- ---------------------------------------------------------------------------
-- Service locations (addresses on the map)
-- ---------------------------------------------------------------------------
create table public.service_locations (
  id           uuid primary key default gen_random_uuid(),
  district_id  uuid not null references public.districts(id) on delete cascade,
  address_line text not null,
  city         text,
  zip          text,
  external_ref text,                                     -- meter/account id from the district's records
  geom         extensions.geometry(Point, 4326) not null,
  created_at   timestamptz not null default now()
);
create index service_locations_geom_idx on public.service_locations using gist (geom);
create index service_locations_district_idx on public.service_locations (district_id);
create index service_locations_address_idx on public.service_locations (district_id, lower(address_line));

-- ---------------------------------------------------------------------------
-- Subscribers (phone numbers) and subscriptions (phone <-> address)
-- ---------------------------------------------------------------------------
create table public.subscribers (
  id            uuid primary key default gen_random_uuid(),
  phone_e164    text not null unique check (phone_e164 ~ '^\+1[2-9][0-9]{9}$'),
  opted_out_at  timestamptz,                             -- set on STOP; cleared on START
  created_at    timestamptz not null default now()
);

create table public.subscriptions (
  id                  uuid primary key default gen_random_uuid(),
  subscriber_id       uuid not null references public.subscribers(id) on delete cascade,
  service_location_id uuid not null references public.service_locations(id) on delete cascade,
  consent_at          timestamptz not null,
  consent_source      text not null,                     -- 'web_signup', 'operator_entry', ...
  consent_text        text not null,                     -- exact wording the person agreed to
  created_at          timestamptz not null default now(),
  unique (subscriber_id, service_location_id)
);
create index subscriptions_location_idx on public.subscriptions (service_location_id);

-- ---------------------------------------------------------------------------
-- Alerts and per-address deliveries
-- ---------------------------------------------------------------------------
create table public.alerts (
  id          uuid primary key default gen_random_uuid(),
  district_id uuid not null references public.districts(id),
  created_by  uuid references auth.users(id),
  body        text not null check (char_length(body) between 1 and 600),
  zone        extensions.geometry(MultiPolygon, 4326) not null,
  status      text not null default 'draft' check (status in ('draft','sending','sent','failed')),
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);

create table public.alert_deliveries (
  id                  uuid primary key default gen_random_uuid(),
  alert_id            uuid not null references public.alerts(id) on delete cascade,
  subscription_id     uuid references public.subscriptions(id) on delete set null,
  service_location_id uuid not null references public.service_locations(id),
  to_phone            text not null,                     -- the phone actually texted (sandbox number in dev)
  intended_phone      text not null,                     -- the subscriber's real phone
  twilio_sid          text,
  status              text not null default 'queued',
  error_code          text,
  created_at          timestamptz not null default now()
);
create index alert_deliveries_alert_idx on public.alert_deliveries (alert_id);

-- ---------------------------------------------------------------------------
-- Inbound texts (STOP/START/HELP and problem reports)
-- ---------------------------------------------------------------------------
create table public.inbound_messages (
  id           uuid primary key default gen_random_uuid(),
  district_id  uuid references public.districts(id),
  from_phone   text not null,
  to_phone     text not null,
  body         text not null,
  kind         text not null check (kind in ('stop','start','help','report')),
  twilio_sid   text unique,
  received_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Audit log: every action that changes who gets texted, or sends a text
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  district_id uuid references public.districts(id),
  actor       text not null,                             -- auth user id, 'public_signup', 'twilio_inbound'
  action      text not null,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Recipients for a drawn zone: one row per subscribed ADDRESS inside the zone.
-- Server-only (called with the secret key).
-- ---------------------------------------------------------------------------
create or replace function public.alert_recipients(p_district_id uuid, p_zone_geojson text)
returns table (
  subscription_id     uuid,
  service_location_id uuid,
  address_line        text,
  phone_e164          text
)
language sql
stable
set search_path = public, extensions
as $$
  select s.id, sl.id, sl.address_line, sub.phone_e164
  from service_locations sl
  join subscriptions s   on s.service_location_id = sl.id
  join subscribers sub   on sub.id = s.subscriber_id
  where sl.district_id = p_district_id
    and sub.opted_out_at is null
    and ST_Covers(ST_SetSRID(ST_GeomFromGeoJSON(p_zone_geojson), 4326), sl.geom)
  order by sl.address_line;
$$;
revoke execute on function public.alert_recipients(uuid, text) from public, anon, authenticated;

-- Creates an alert from a GeoJSON zone. Server-only.
create or replace function public.create_alert(
  p_district_id uuid, p_created_by uuid, p_body text, p_zone_geojson text)
returns uuid
language sql
volatile
set search_path = public, extensions
as $$
  insert into alerts (district_id, created_by, body, zone, status)
  values (p_district_id, p_created_by, p_body,
          ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(p_zone_geojson), 4326)), 'sending')
  returning id;
$$;
revoke execute on function public.create_alert(uuid, uuid, text, text) from public, anon, authenticated;

-- All of a district's service locations as GeoJSON, for the operator map.
create or replace function public.locations_geojson(p_district_id uuid)
returns jsonb
language sql
stable
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'type', 'FeatureCollection',
    'features', coalesce(jsonb_agg(jsonb_build_object(
      'type', 'Feature',
      'geometry', ST_AsGeoJSON(sl.geom)::jsonb,
      'properties', jsonb_build_object(
        'id', sl.id,
        'address', sl.address_line,
        'subscribed', exists (
          select 1 from subscriptions s join subscribers sub on sub.id = s.subscriber_id
          where s.service_location_id = sl.id and sub.opted_out_at is null)
      )
    )), '[]'::jsonb)
  )
  from service_locations sl
  where sl.district_id = p_district_id;
$$;
revoke execute on function public.locations_geojson(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security: operators read their own districts' data.
-- All writes go through server routes using the secret key, which audit them.
-- ---------------------------------------------------------------------------
create or replace function public.is_operator(p_district_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from operator_districts
    where user_id = auth.uid() and district_id = p_district_id
  );
$$;
revoke execute on function public.is_operator(uuid) from public, anon;

alter table public.districts          enable row level security;
alter table public.operator_districts enable row level security;
alter table public.service_locations  enable row level security;
alter table public.subscribers        enable row level security;
alter table public.subscriptions      enable row level security;
alter table public.alerts             enable row level security;
alter table public.alert_deliveries   enable row level security;
alter table public.inbound_messages   enable row level security;
alter table public.audit_log          enable row level security;

create policy "operators read their districts" on public.districts
  for select to authenticated using (public.is_operator(id));

create policy "operators read own memberships" on public.operator_districts
  for select to authenticated using (user_id = auth.uid());

create policy "operators read locations" on public.service_locations
  for select to authenticated using (public.is_operator(district_id));

create policy "operators read subscriptions" on public.subscriptions
  for select to authenticated using (exists (
    select 1 from public.service_locations sl
    where sl.id = service_location_id and public.is_operator(sl.district_id)));

create policy "operators read subscribers" on public.subscribers
  for select to authenticated using (exists (
    select 1 from public.subscriptions s
    join public.service_locations sl on sl.id = s.service_location_id
    where s.subscriber_id = subscribers.id and public.is_operator(sl.district_id)));

create policy "operators read alerts" on public.alerts
  for select to authenticated using (public.is_operator(district_id));

create policy "operators read deliveries" on public.alert_deliveries
  for select to authenticated using (exists (
    select 1 from public.alerts a where a.id = alert_id and public.is_operator(a.district_id)));

create policy "operators read inbound" on public.inbound_messages
  for select to authenticated using (public.is_operator(district_id));

create policy "operators read audit" on public.audit_log
  for select to authenticated using (public.is_operator(district_id));
