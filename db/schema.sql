-- The contract between the predictor (writes) and the site (reads).
-- Safe to apply more than once.

create table if not exists objects (
  norad       integer primary key,
  name        text not null,
  kind        text not null check (kind in ('stage', 'satellite', 'burns_up', 'iss')),
  owner       text,
  launched    date,
  rcs         double precision,          -- radar size, square metres
  orbit       jsonb not null,            -- latest known orbit
  decayed_on  date
);

create table if not exists runs (
  id           bigint generated always as identity primary key,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  status       text check (status in ('ok', 'partial', 'failed')),
  note         text not null default ''
);

create table if not exists predictions (
  id          bigint generated always as identity primary key,
  run_id      bigint not null references runs,
  norad       integer not null references objects,
  made_at     timestamptz not null default now(),
  orbit       jsonb not null,
  weather     jsonb not null,            -- solar activity on the orbit's day, and from physics-5 on each day used
  model       text not null,
  seed        integer not null,
  nominal_at  timestamptz not null,
  low_at      timestamptz not null,      -- 95% of runs fall between low_at and high_at
  high_at     timestamptz not null,
  margin_h    double precision not null,
  lon         double precision not null,
  lat         double precision not null,
  chances     jsonb not null             -- [{id, name, p}], highest first
);

create index if not exists predictions_latest on predictions (norad, made_at desc);

create table if not exists current_paths (
  norad          integer primary key references objects,
  prediction_id  bigint not null references predictions,
  path           jsonb not null,         -- [[time, lon, lat, weight]]
  track          jsonb not null          -- [[time, lon, lat, alt_km]]
);

-- Added after the first version, so that applying this file again upgrades an older database.
-- last_check: what the newest run made of the object. A prediction is only current if it says 'predicted'.
alter table objects add column if not exists last_check text not null default 'predicted'
  check (last_check in ('predicted', 'not_due', 'unusable'));
-- left_out: how many tracked objects that run could not predict.
alter table runs add column if not exists left_out integer not null default 0;
-- moments: [[time, airspace id or null, share of falls in the 10 minutes before]]
alter table current_paths add column if not exists moments jsonb not null default '[]';

-- drag: the measured drag factor (m2/kg) of the most likely fall; with the orbit, weather and seed it repeats a prediction.
alter table predictions add column if not exists drag double precision;

-- The predictor's own notes: each tracked object's orbits from the last days, to measure how fast it sinks.
create table if not exists recent_orbits (
  norad  integer not null,
  epoch  timestamptz not null,
  name   text not null,
  orbit  jsonb not null,
  primary key (norad, epoch)
);

-- The predictor's copies of CelesTrak's files, which may be downloaded only once every 2 hours. No body: the download failed.
-- GCAT's files are asked for once a day and too big to keep, so they never have one.
create table if not exists downloads (
  url       text primary key,
  asked_at  timestamptz not null,
  body      bytea                        -- gzip
);

-- reported_down_at: when a run first read Space-Track's report that the object has fallen. It gets no more predictions.
alter table objects add column if not exists reported_down_at timestamptz;

-- Space-Track's final word on each fall. The site may not read this until Space-Track agrees to it being shown;
-- show-falls.sql is the switch.
create table if not exists fall_reports (
  norad       integer primary key,
  sent_at     timestamptz not null,
  fell_at     timestamptz not null,
  window_min  double precision not null,  -- give or take, in minutes
  lon         double precision not null,
  lat         double precision not null
);

-- What GCAT gives as the object's weight without fuel, often estimated, and the verdict drawn from it; see predictor/src/reentry/pieces.py.
alter table objects add column if not exists mass_kg double precision;
-- pieces: how likely it is that pieces reach the ground. found: {where, year, sure}, if pieces of the same kind of stage have been.
alter table objects add column if not exists pieces text check (pieces in ('unlikely', 'possible', 'likely'));
alter table objects add column if not exists found jsonb;

-- When and where GCAT, a public catalogue under CC BY 4.0, says things fell. The site may read this.
-- It never decides that something is down: that is for the two sources above.
create table if not exists public_falls (
  norad    integer primary key references objects,
  fell_at  timestamptz not null,
  lon      double precision,             -- both null: no place given
  lat      double precision
);

-- A saved prediction is never changed, not even by the database owner.
create or replace function predictions_are_permanent() returns trigger language plpgsql as $$
begin
  raise exception 'predictions are permanent';
end $$;

create or replace trigger predictions_no_edits
  before update or delete on predictions
  for each row execute function predictions_are_permanent();

create or replace trigger predictions_no_truncate
  before truncate on predictions
  for each statement execute function predictions_are_permanent();

-- Roles start without a login. To switch one on: alter role web login password '...';
do $$
begin
  if not exists (select from pg_roles where rolname = 'predictor') then create role predictor nologin; end if;
  if not exists (select from pg_roles where rolname = 'web') then create role web nologin; end if;
end $$;

grant usage on schema public to predictor, web;
grant select on objects, runs, predictions, current_paths, public_falls to predictor, web;
grant insert on objects, runs, predictions, current_paths to predictor;
grant update on objects, runs, current_paths to predictor;
grant select, insert, delete on recent_orbits to predictor;
grant select, insert, update on downloads to predictor;
grant select, insert, update, delete on fall_reports to predictor;
grant insert, update on public_falls to predictor;

-- Hosts such as Supabase can expose tables in "public" on a public web API. Nobody but
-- the two roles above gets in: other roles lose any grant, and would see no rows anyway.
do $$
declare
  t text;
  r text;
begin
  foreach t in array array['objects', 'runs', 'predictions', 'current_paths', 'recent_orbits', 'downloads', 'fall_reports', 'public_falls'] loop
    execute format('revoke all on %I from public', t);
    for r in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
      execute format('revoke all on %I from %I', t, r);
    end loop;
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists site_reads on %I', t);
    execute format('create policy site_reads on %I for select to web using (true)', t);
    execute format('drop policy if exists predictor_works on %I', t);
    execute format('create policy predictor_works on %I to predictor using (true) with check (true)', t);
  end loop;
end $$;
