-- Standalone fixture only. Never install into Preview or Production.
create table pursuit.fixture_choices (
  pursuit_id uuid not null references pursuit.pursuits(id),
  sequence integer not null check(sequence>=0),
  actor text not null default pursuit.actor(),
  recorded timestamptz not null default clock_timestamp(),
  coverage jsonb not null, fingerprint text not null, payload jsonb not null,
  primary key(pursuit_id,sequence)
);
alter table pursuit.fixture_choices enable row level security;
create policy fixture_owner on pursuit.fixture_choices to pursuit_runtime
 using (pursuit.member_of(pursuit_id,true))
 with check (pursuit.member_of(pursuit_id,true) and actor=pursuit.actor());
revoke all on pursuit.fixture_choices from public,pursuit_runtime;
grant select,insert on pursuit.fixture_choices to pursuit_runtime;
