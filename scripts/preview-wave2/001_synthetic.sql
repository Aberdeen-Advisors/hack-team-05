-- Frozen Preview-only extension 001. Operator transaction and checksum are supplied by migrateWave2.
do $$ begin
  if current_user::regrole <> (select nspowner from pg_namespace where nspname='pursuit_preview')
    or to_regnamespace('pursuit_preview') is null then raise exception 'Preview owner required'; end if;
end $$;
create table pursuit_preview.jobs (
 pursuit_id uuid not null, run_id uuid not null, actor text not null default pursuit_preview.actor(),
 command uuid not null, initial_version text not null, version text not null, config jsonb not null,
 stage integer not null default 0 check(stage between 0 and 5),
 state text not null default 'review' check(state in ('review','canceled','superseded','completed')),
 check (config @> '{"synthetic":true}'::jsonb),
 token uuid, expires timestamptz, ready timestamptz not null default clock_timestamp(),
 tries integer not null default 0, created timestamptz not null default clock_timestamp(),
 primary key(pursuit_id,run_id), unique(pursuit_id,command),
 foreign key(pursuit_id,run_id) references pursuit_preview.runs(pursuit_id,id)
);
create table pursuit_preview.job_events (
 sequence bigint generated always as identity primary key,
 pursuit_id uuid not null, run_id uuid not null, token uuid not null,
 stage integer not null, event text not null check(event in ('started','approved')), detail jsonb not null,
 recorded timestamptz not null default clock_timestamp(),
 unique(pursuit_id,run_id,token,event),
 foreign key(pursuit_id,run_id) references pursuit_preview.jobs(pursuit_id,run_id)
);
alter table pursuit_preview.jobs enable row level security;
alter table pursuit_preview.job_events enable row level security;
create policy own_jobs on pursuit_preview.jobs to pursuit_preview_runtime
 using (pursuit_preview.member_of(pursuit_id,true) and actor=pursuit_preview.actor());
create policy own_events on pursuit_preview.job_events to pursuit_preview_runtime
 using (exists(select from pursuit_preview.jobs j where j.pursuit_id=job_events.pursuit_id and j.run_id=job_events.run_id));
revoke all on pursuit_preview.jobs,pursuit_preview.job_events from public,pursuit_preview_runtime;
grant select,insert on pursuit_preview.jobs,pursuit_preview.job_events to pursuit_preview_runtime;
grant update(version,stage,state,token,expires,ready,tries) on pursuit_preview.jobs to pursuit_preview_runtime;

create table pursuit_preview.intake_changes (
 pursuit_id uuid not null references pursuit_preview.pursuits(id),
 version integer not null check(version>0),
 actor text not null default pursuit_preview.actor(),
 recorded timestamptz not null default clock_timestamp(),
 payload jsonb not null,
 primary key(pursuit_id,version)
);
alter table pursuit_preview.intake_changes enable row level security;
create policy intake_owner on pursuit_preview.intake_changes to pursuit_preview_runtime
 using (pursuit_preview.member_of(pursuit_id,true))
 with check (pursuit_preview.member_of(pursuit_id,true) and actor=pursuit_preview.actor());
revoke all on pursuit_preview.intake_changes from public,pursuit_preview_runtime;
grant select,insert on pursuit_preview.intake_changes to pursuit_preview_runtime;

create table pursuit_preview.trace_reviews (
 pursuit_id uuid not null references pursuit_preview.pursuits(id),
 snapshot text not null, sequence integer not null,
 actor text not null default pursuit_preview.actor(), recorded timestamptz not null default clock_timestamp(),
 payload jsonb not null, primary key(pursuit_id,snapshot,sequence)
);
alter table pursuit_preview.trace_reviews enable row level security;
create policy trace_owner on pursuit_preview.trace_reviews to pursuit_preview_runtime
 using (pursuit_preview.member_of(pursuit_id,true))
 with check (pursuit_preview.member_of(pursuit_id,true) and actor=pursuit_preview.actor());
revoke all on pursuit_preview.trace_reviews from public,pursuit_preview_runtime;
grant select,insert on pursuit_preview.trace_reviews to pursuit_preview_runtime;

create table pursuit_preview.fixture_choices (
  pursuit_id uuid not null references pursuit_preview.pursuits(id),
  sequence integer not null check(sequence>=0),
  actor text not null default pursuit_preview.actor(),
  recorded timestamptz not null default clock_timestamp(),
  coverage jsonb not null, fingerprint text not null, payload jsonb not null,
  primary key(pursuit_id,sequence)
);
alter table pursuit_preview.fixture_choices enable row level security;
create policy fixture_owner on pursuit_preview.fixture_choices to pursuit_preview_runtime
 using (pursuit_preview.member_of(pursuit_id,true))
 with check (pursuit_preview.member_of(pursuit_id,true) and actor=pursuit_preview.actor());
revoke all on pursuit_preview.fixture_choices from public,pursuit_preview_runtime;
grant select,insert on pursuit_preview.fixture_choices to pursuit_preview_runtime;

create table pursuit_preview.qualification_decisions (
  pursuit_id uuid not null references pursuit_preview.pursuits(id),
  revision integer not null check(revision>0),
  command uuid not null,
  actor text not null default pursuit_preview.actor(),
  recorded timestamptz not null default clock_timestamp(),
  input_version integer not null,
  intake_version integer not null,
  outcome text not null check(outcome in ('Bid','Bid with conditions','No-bid')),
  assessment jsonb not null,
  evaluation jsonb not null,
  primary key(pursuit_id,revision),
  unique(pursuit_id,command)
);
alter table pursuit_preview.qualification_decisions enable row level security;
create policy read_decisions on pursuit_preview.qualification_decisions for select to pursuit_preview_runtime
  using (pursuit_preview.member_of(pursuit_id));
create policy record_decision on pursuit_preview.qualification_decisions for insert to pursuit_preview_runtime
  with check (pursuit_preview.member_of(pursuit_id,true) and actor=pursuit_preview.actor());
revoke all on pursuit_preview.qualification_decisions from public,pursuit_preview_runtime;
grant select,insert(pursuit_id,revision,command,input_version,intake_version,outcome,assessment,evaluation)
  on pursuit_preview.qualification_decisions to pursuit_preview_runtime;

create view pursuit_preview.qualification_versions with (security_barrier=true) as
 select p.id,
  (select max(version) from pursuit_preview.inputs where pursuit_id=p.id) as input,
  coalesce((select max(version) from pursuit_preview.intake_changes where pursuit_id=p.id),0) as intake
 from pursuit_preview.pursuits p where p.id='6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' and pursuit_preview.member_of(p.id)
 and exists(select 1 from pursuit_preview.pilots where subject=pursuit_preview.actor() and active);
revoke all on pursuit_preview.qualification_versions from public;
grant select on pursuit_preview.qualification_versions to pursuit_preview_runtime;

alter table pursuit_preview.jobs add constraint exercise_only check (pursuit_id='6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882');
revoke all on pursuit_preview.jobs from anon,authenticated,service_role;
alter table pursuit_preview.job_events add constraint exercise_only check (pursuit_id='6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882');
revoke all on pursuit_preview.job_events from anon,authenticated,service_role;
alter table pursuit_preview.intake_changes add constraint exercise_only check (pursuit_id='6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882');
revoke all on pursuit_preview.intake_changes from anon,authenticated,service_role;
alter table pursuit_preview.fixture_choices add constraint exercise_only check (pursuit_id='6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882');
revoke all on pursuit_preview.fixture_choices from anon,authenticated,service_role;
alter table pursuit_preview.trace_reviews add constraint exercise_only check (pursuit_id='6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882');
revoke all on pursuit_preview.trace_reviews from anon,authenticated,service_role;
alter table pursuit_preview.qualification_decisions add constraint exercise_only check (pursuit_id='6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882');
revoke all on pursuit_preview.qualification_decisions from anon,authenticated,service_role;
revoke all on pursuit_preview.qualification_versions from anon,authenticated,service_role;

-- A previous build never marks a transaction as an exercise. Existing
-- W1.2 records remain governed by their original membership policies.
create policy synthetic_boundary on pursuit_preview.pursuits as restrictive for all to pursuit_preview_runtime
  using (id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
create policy synthetic_boundary on pursuit_preview.members as restrictive for all to pursuit_preview_runtime
  using (pursuit_id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
create policy synthetic_boundary on pursuit_preview.inputs as restrictive for all to pursuit_preview_runtime
  using (pursuit_id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
create policy synthetic_boundary on pursuit_preview.runs as restrictive for all to pursuit_preview_runtime
  using (pursuit_id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
create policy synthetic_boundary on pursuit_preview.stage_attempts as restrictive for all to pursuit_preview_runtime
  using (pursuit_id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
create policy synthetic_boundary on pursuit_preview.jobs as restrictive for all to pursuit_preview_runtime
  using (pursuit_id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
create policy synthetic_boundary on pursuit_preview.job_events as restrictive for all to pursuit_preview_runtime
  using (pursuit_id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
create policy synthetic_boundary on pursuit_preview.qualification_decisions as restrictive for all to pursuit_preview_runtime
  using (pursuit_id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
create policy synthetic_boundary on pursuit_preview.trace_reviews as restrictive for all to pursuit_preview_runtime
  using (pursuit_id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
create policy synthetic_boundary on pursuit_preview.intake_changes as restrictive for all to pursuit_preview_runtime
  using (pursuit_id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
create policy synthetic_boundary on pursuit_preview.fixture_choices as restrictive for all to pursuit_preview_runtime
  using (pursuit_id<>'6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882' or current_setting('pursuit_preview.exercise',true)='active');
