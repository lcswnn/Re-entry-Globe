-- Starts the Predict job on GitHub every hour, because GitHub's own schedule often starts late or not at all.
-- For Supabase, after schema.sql. Safe to apply more than once.
-- It needs a GitHub key kept in Supabase Vault as "github_start_key"; see the README.

create extension if not exists pg_cron;
create extension if not exists http with schema extensions;

create schema if not exists timer;
revoke all on schema timer from public;

-- What GitHub said each time. No status: GitHub could not be reached, and the answer says why.
create table if not exists timer.asks (
  asked_at  timestamptz primary key default clock_timestamp(),
  status    integer,
  answer    text
);

create or replace function timer.start_predict() returns text language plpgsql set search_path = '' as $$
declare
  key    text;
  reply  extensions.http_response;
begin
  if exists (select from public.runs where started_at > now() - interval '1 hour') then
    return 'last run less than an hour ago';
  end if;
  -- A little under an hour, so that a timer a few seconds early does not lose its turn.
  if exists (select from timer.asks where asked_at > now() - interval '55 minutes') then
    return 'asked less than an hour ago';
  end if;
  select decrypted_secret into key from vault.decrypted_secrets where name = 'github_start_key';
  if key is null then
    return 'no github_start_key in Vault';
  end if;
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '10000');
    reply := extensions.http(row(
      'POST',
      'https://api.github.com/repos/lcswnn/Re-entry-Globe/actions/workflows/predict.yml/dispatches',
      array[
        extensions.http_header('Authorization', 'Bearer ' || trim(key)),
        extensions.http_header('Accept', 'application/vnd.github+json'),
        extensions.http_header('X-GitHub-Api-Version', '2026-03-10'),
        extensions.http_header('User-Agent', 'postgres-timer')
      ],
      'application/json',
      '{"ref": "main"}'
    )::extensions.http_request);
    insert into timer.asks (status, answer) values (reply.status, left(reply.content, 500));
  exception when others then
    insert into timer.asks (answer) values (sqlerrm);
    return 'could not reach GitHub: ' || sqlerrm;
  end;
  return 'asked GitHub: ' || reply.status;
end $$;

-- Looks every 5 minutes, so a run starts soon after it is due. Space-Track asks not to be called on the hour or half hour.
select cron.schedule('start-predict', '2-59/5 * * * *', 'select timer.start_predict()');
select cron.schedule('tidy-timer', '41 4 * * *', $$
  delete from timer.asks where asked_at < now() - interval '30 days';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
$$);
