"""db/timer.sql, with stand-ins for the parts only Supabase has: pg_cron, http and Vault."""

import json
import re

import pytest
from conftest import SCHEMA

TIMER = SCHEMA.with_name("timer.sql")
STAND_INS = """
drop schema if exists timer, cron, vault, extensions cascade;
create schema vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);
create schema cron;
create table cron.job (jobname text primary key, schedule text, command text);
create table cron.job_run_details (end_time timestamptz);
create function cron.schedule(text, text, text) returns void language sql as
  'insert into cron.job values ($1, $2, $3) on conflict (jobname) do update set schedule = $2, command = $3';
create schema extensions;
create domain extensions.http_method as text;
create type extensions.http_header as (field varchar, value varchar);
create type extensions.http_request as (
  method extensions.http_method, uri varchar, headers extensions.http_header[], content_type varchar, content varchar);
create type extensions.http_response as (
  status integer, content_type varchar, headers extensions.http_header[], content varchar);
create function extensions.http_header(varchar, varchar) returns extensions.http_header language sql as 'select $1, $2';
create function extensions.http_set_curlopt(varchar, varchar) returns boolean language sql as 'select true';
create table extensions.sent (method text, uri text, headers jsonb, content_type text, content text);
create table extensions.reply (status integer, content text);
insert into extensions.reply values (200, '{"workflow_run_id": 7}');
create function extensions.http(r extensions.http_request) returns extensions.http_response language plpgsql as $$
declare
  answer extensions.reply;
begin
  insert into extensions.sent values (r.method, r.uri, to_jsonb(r.headers), r.content_type, r.content);
  select * into answer from extensions.reply;
  if answer.status is null then raise exception 'Could not resolve host'; end if;
  return row(answer.status, null, null, answer.content)::extensions.http_response;
end $$;
"""


@pytest.fixture
def timer(db, rows):
    sql, found = re.subn(r"(?m)^create extension .*;$", "", TIMER.read_text())
    assert found == 2
    db.execute(STAND_INS)
    db.execute(sql)
    db.execute(sql)  # safe to apply twice
    db.execute("insert into vault.decrypted_secrets values ('github_start_key', 'the-key')")
    yield lambda: rows("select timer.start_predict() as said")[0]["said"]
    db.execute("drop schema timer, cron, vault, extensions cascade")


def ran(rows, ago):
    rows(f"insert into runs (started_at, status) values (now() - interval '{ago}', 'ok')")


def test_asks_github_to_start_the_job(timer, rows):
    assert timer() == "asked GitHub: 200"
    [sent] = rows("select * from extensions.sent")
    assert (sent["method"], sent["uri"]) == (
        "POST", "https://api.github.com/repos/lcswnn/Re-entry-Globe/actions/workflows/predict.yml/dispatches")
    assert json.loads(sent["content"]) == {"ref": "main"}
    assert {"field": "Authorization", "value": "Bearer the-key"} in sent["headers"]
    [ask] = rows("select status, answer from timer.asks")
    assert ask == {"status": 200, "answer": '{"workflow_run_id": 7}'}


@pytest.mark.parametrize("ago, asks", [("59 minutes", 0), ("61 minutes", 1)])
def test_waits_an_hour_after_the_last_run_whoever_started_it(timer, rows, ago, asks):
    ran(rows, "3 hours")
    ran(rows, ago)
    timer()
    assert len(rows("select * from extensions.sent")) == asks


@pytest.mark.parametrize("status, content", [(401, "Bad credentials"), (None, None)])
def test_trouble_is_kept_and_not_repeated_every_few_minutes(timer, rows, status, content):
    rows("delete from extensions.reply")
    if status:
        rows(f"insert into extensions.reply values ({status}, '{content}')")
    timer()
    assert timer() == "asked less than an hour ago"
    [ask] = rows("select status, answer from timer.asks")
    assert ask == {"status": status, "answer": content or "Could not resolve host"}
    rows("update timer.asks set asked_at = now() - interval '1 hour'")
    timer()
    assert len(rows("select * from timer.asks")) == 2


def test_without_a_key_it_asks_nothing_and_starts_as_soon_as_there_is_one(timer, rows):
    rows("update vault.decrypted_secrets set name = 'other'")
    assert timer() == "no github_start_key in Vault"
    assert rows("select * from extensions.sent") == rows("select * from timer.asks") == []
    rows("update vault.decrypted_secrets set name = 'github_start_key'")
    assert timer() == "asked GitHub: 200"


def test_looks_every_5_minutes_but_not_on_the_hour_or_half_hour(timer, rows):
    jobs = {j["jobname"]: j for j in rows("select * from cron.job")}
    assert set(jobs) == {"start-predict", "tidy-timer"}
    assert jobs["start-predict"]["schedule"] == "2-59/5 * * * *"
    rows(jobs["start-predict"]["command"])
    assert len(rows("select * from extensions.sent")) == 1


def test_tidying_drops_only_old_records(timer, rows):
    rows("insert into timer.asks (asked_at) values (now() - interval '31 days'), (now() - interval '29 days')")
    rows("insert into cron.job_run_details values (now() - interval '8 days'), (now() - interval '6 days')")
    rows(next(j["command"] for j in rows("select * from cron.job") if j["jobname"] == "tidy-timer"))
    assert len(rows("select * from timer.asks")) == len(rows("select * from cron.job_run_details")) == 1


@pytest.mark.parametrize("role", ["web", "predictor"])
def test_the_sites_roles_are_shut_out(timer, rows, role):
    assert rows(f"select has_schema_privilege('{role}', 'timer', 'usage') as allowed") == [{"allowed": False}]
