-- Disposable standalone extension after local-intake.sql. No hosted migration.
create table pursuit.qualification_decisions (
  pursuit_id uuid not null references pursuit.pursuits(id),
  revision integer not null check(revision>0),
  command uuid not null,
  actor text not null default pursuit.actor(),
  recorded timestamptz not null default clock_timestamp(),
  input_version integer not null,
  intake_version integer not null,
  outcome text not null check(outcome in ('Bid','Bid with conditions','No-bid')),
  assessment jsonb not null,
  evaluation jsonb not null,
  primary key(pursuit_id,revision),
  unique(pursuit_id,command)
);
alter table pursuit.qualification_decisions enable row level security;
create policy read_decisions on pursuit.qualification_decisions for select to pursuit_runtime
  using (pursuit.member_of(pursuit_id));
create policy record_decision on pursuit.qualification_decisions for insert to pursuit_runtime
  with check (pursuit.member_of(pursuit_id,true) and actor=pursuit.actor());
revoke all on pursuit.qualification_decisions from public,pursuit_runtime;
grant select,insert(pursuit_id,revision,command,input_version,intake_version,outcome,assessment,evaluation)
  on pursuit.qualification_decisions to pursuit_runtime;

-- Expose only a version counter for comparing a shared decision to owner-only intake.
create view pursuit.qualification_versions with (security_barrier=true) as
 select p.id,
  (select max(version) from pursuit.inputs where pursuit_id=p.id) as input,
  coalesce((select max(version) from pursuit.intake_changes where pursuit_id=p.id),0) as intake
 from pursuit.pursuits p where pursuit.member_of(p.id)
 and exists(select 1 from pursuit.pilots where subject=pursuit.actor() and active);
revoke all on pursuit.qualification_versions from public;
grant select on pursuit.qualification_versions to pursuit_runtime;
