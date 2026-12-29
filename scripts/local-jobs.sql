-- Experimental standalone extension after W1.2. Not a hosted migration.
create table pursuit.jobs (
 pursuit_id uuid not null, run_id uuid not null, actor text not null default pursuit.actor(),
 command uuid not null, initial_version text not null, version text not null, config jsonb not null,
 stage integer not null default 0 check(stage between 0 and 5),
 state text not null default 'queued' check(state in
 ('queued','leased','running','review','uncertain','failed','canceled','superseded','completed')),
 token uuid, expires timestamptz, ready timestamptz not null default clock_timestamp(),
 tries integer not null default 0, created timestamptz not null default clock_timestamp(),
 primary key(pursuit_id,run_id), unique(pursuit_id,command),
 foreign key(pursuit_id,run_id) references pursuit.runs(pursuit_id,id)
);
create table pursuit.job_events (
 sequence bigint generated always as identity primary key,
 pursuit_id uuid not null, run_id uuid not null, token uuid not null,
 stage integer not null, event text not null, detail jsonb not null,
 recorded timestamptz not null default clock_timestamp(),
 unique(pursuit_id,run_id,token,event),
 foreign key(pursuit_id,run_id) references pursuit.jobs(pursuit_id,run_id)
);
alter table pursuit.jobs enable row level security;
alter table pursuit.job_events enable row level security;
create policy own_jobs on pursuit.jobs to pursuit_runtime
 using (pursuit.member_of(pursuit_id,true) and actor=pursuit.actor());
create policy own_events on pursuit.job_events to pursuit_runtime
 using (exists(select from pursuit.jobs j where j.pursuit_id=job_events.pursuit_id and j.run_id=job_events.run_id));
revoke all on pursuit.jobs,pursuit.job_events from public,pursuit_runtime;
grant select,insert on pursuit.jobs,pursuit.job_events to pursuit_runtime;
grant update(version,stage,state,token,expires,ready,tries) on pursuit.jobs to pursuit_runtime;
