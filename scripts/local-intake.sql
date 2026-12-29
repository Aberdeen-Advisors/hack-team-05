-- Disposable standalone rehearsal only. Loaded after the W1.2 test schema.
create table pursuit.intake_changes (
 pursuit_id uuid not null references pursuit.pursuits(id),
 version integer not null check(version>0),
 actor text not null default pursuit.actor(),
 recorded timestamptz not null default clock_timestamp(),
 payload jsonb not null,
 primary key(pursuit_id,version)
);
alter table pursuit.intake_changes enable row level security;
create policy intake_owner on pursuit.intake_changes to pursuit_runtime
 using (pursuit.member_of(pursuit_id,true))
 with check (pursuit.member_of(pursuit_id,true) and actor=pursuit.actor());
revoke all on pursuit.intake_changes from public,pursuit_runtime;
grant select,insert on pursuit.intake_changes to pursuit_runtime;

create table pursuit.trace_reviews (
 pursuit_id uuid not null references pursuit.pursuits(id),
 snapshot text not null, sequence integer not null,
 actor text not null default pursuit.actor(), recorded timestamptz not null default clock_timestamp(),
 payload jsonb not null, primary key(pursuit_id,snapshot,sequence)
);
alter table pursuit.trace_reviews enable row level security;
create policy trace_owner on pursuit.trace_reviews to pursuit_runtime
 using (pursuit.member_of(pursuit_id,true))
 with check (pursuit.member_of(pursuit_id,true) and actor=pursuit.actor());
revoke all on pursuit.trace_reviews from public,pursuit_runtime;
grant select,insert on pursuit.trace_reviews to pursuit_runtime;
