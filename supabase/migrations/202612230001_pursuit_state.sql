-- Run once in a clean, dedicated project as a migration owner.
create schema pursuit;
revoke all on schema pursuit from public;
create role pursuit_runtime nologin nosuperuser nobypassrls;
grant usage on schema pursuit to pursuit_runtime;

create table pursuit.pilots (
  subject text primary key check (subject <> ''),
  active boolean not null default false
);
create table pursuit.pursuits (
  id uuid primary key,
  owner_id text not null references pursuit.pilots(subject),
  created_at timestamptz not null,
  opportunity_name text,
  client_name text,
  status text not null default 'draft',
  due_at timestamptz
);
alter table pursuit.pursuits enable row level security;

create table pursuit.members (
  pursuit_id uuid not null references pursuit.pursuits(id),
  subject text not null references pursuit.pilots(subject),
  role text not null check (role in ('owner','contributor','reviewer')),
  active boolean not null default true,
  primary key (pursuit_id,subject)
);
create unique index one_owner on pursuit.members(pursuit_id) where role='owner';
create table pursuit.inputs (
  pursuit_id uuid not null references pursuit.pursuits(id),
  version integer not null check (version > 0),
  rfp jsonb not null check (jsonb_typeof(rfp)='object'),
  primary key (pursuit_id,version)
);

create function pursuit.actor() returns text language sql stable
  set search_path = pg_catalog as $$
    select nullif(current_setting('pursuit.subject',true),'')
  $$;
alter table pursuit.pilots enable row level security;
alter table pursuit.members enable row level security;
alter table pursuit.inputs enable row level security;
grant select on pursuit.pilots, pursuit.members to pursuit_runtime;
grant select, insert on pursuit.pursuits, pursuit.inputs to pursuit_runtime;
create policy current_pilot on pursuit.pilots for select to pursuit_runtime
  using (subject=pursuit.actor() and active);
create policy own_membership on pursuit.members for select to pursuit_runtime
  using (subject=pursuit.actor() and active and exists (select from pursuit.pilots));
create function pursuit.member_of(pid uuid, owner_only boolean default false)
returns boolean language sql stable security invoker set search_path = pg_catalog as $$
  select exists (select from pursuit.members where pursuit_id=pid
    and subject=pursuit.actor() and active and (not owner_only or role='owner'))
$$;
create policy read_pursuit on pursuit.pursuits for select to pursuit_runtime
  using (pursuit.member_of(id));
create policy create_pursuit on pursuit.pursuits for insert to pursuit_runtime
  with check (owner_id=pursuit.actor() and exists (select from pursuit.pilots));
create policy read_inputs on pursuit.inputs for select to pursuit_runtime
  using (pursuit.member_of(pursuit_id));
create policy create_input on pursuit.inputs for insert to pursuit_runtime
  with check (pursuit.member_of(pursuit_id,true));

-- Bootstrap only the creator. Runtime users cannot insert or promote members.
create function pursuit.add_creator() returns trigger language plpgsql
security definer set search_path = pg_catalog as $$
begin
  insert into pursuit.members(pursuit_id,subject,role) values (new.id,new.owner_id,'owner');
  return new;
end $$;
revoke all on function pursuit.add_creator() from public;
create trigger creator after insert on pursuit.pursuits
  for each row execute function pursuit.add_creator();

create table pursuit.runs (
  pursuit_id uuid not null,
  id uuid not null,
  input_version integer not null,
  started_at timestamptz not null default now(),
  primary key (pursuit_id,id),
  foreign key (pursuit_id,input_version) references pursuit.inputs(pursuit_id,version)
);
-- One committed result per command. Worker leases and failed attempts belong to W1.3.
create table pursuit.stage_attempts (
  pursuit_id uuid not null,
  run_id uuid not null,
  command_id uuid not null,
  attempt_id bigint generated always as identity,
  engine text not null check (engine in ('understand','strategize','match','design','create')),
  result jsonb not null check (jsonb_typeof(result)='object'),
  sources jsonb not null check (jsonb_typeof(sources)='array'),
  committed_at timestamptz not null default now(),
  primary key (pursuit_id,attempt_id),
  unique (pursuit_id,command_id),
  foreign key (pursuit_id,run_id) references pursuit.runs(pursuit_id,id)
);
create table pursuit.usage (
  pursuit_id uuid not null,
  attempt_id bigint not null,
  stats jsonb not null check (jsonb_typeof(stats)='object' and
    (stats->>'input')::bigint >= 0 and (stats->>'output')::bigint >= 0),
  primary key (pursuit_id,attempt_id),
  foreign key (pursuit_id,attempt_id) references pursuit.stage_attempts(pursuit_id,attempt_id)
);

do $policies$
declare tbl text;
begin
  foreach tbl in array array['runs','stage_attempts','usage'] loop
    execute format('alter table pursuit.%I enable row level security', tbl);
    execute format('grant select, insert on pursuit.%I to pursuit_runtime', tbl);
    execute format('create policy read_member on pursuit.%I for select to pursuit_runtime
      using (pursuit.member_of(pursuit_id))', tbl);
    execute format('create policy write_owner on pursuit.%I for insert to pursuit_runtime
      with check (pursuit.member_of(pursuit_id,true))', tbl);
  end loop;
end $policies$;

-- Contracts for later batches. No runtime grants until the associated access
-- rules and version checks are implemented and tested.
create table pursuit.assignments (
  pursuit_id uuid not null,
  section_key text not null,
  subject text not null,
  due_at timestamptz,
  status text not null default 'open',
  primary key(pursuit_id,section_key,subject),
  foreign key(pursuit_id,subject) references pursuit.members(pursuit_id,subject)
);
create table pursuit.comments (
  pursuit_id uuid not null,
  id uuid not null,
  author text not null,
  body text not null,
  created_at timestamptz not null default now(),
  primary key(pursuit_id,id),
  foreign key(pursuit_id,author) references pursuit.members(pursuit_id,subject)
);
create table pursuit.requirements (
  pursuit_id uuid not null,
  input_version integer not null,
  source_key text not null,
  body text not null,
  primary key(pursuit_id,input_version,source_key),
  foreign key(pursuit_id,input_version) references pursuit.inputs(pursuit_id,version)
);
create table pursuit.sources (
  pursuit_id uuid not null references pursuit.pursuits(id),
  source_id text not null,
  version text not null,
  primary key(pursuit_id,source_id,version)
);
create table pursuit.claims (
  pursuit_id uuid not null,
  id uuid not null,
  input_version integer not null,
  requirement_key text not null,
  body text not null,
  primary key(pursuit_id,id),
  foreign key(pursuit_id,input_version,requirement_key)
    references pursuit.requirements(pursuit_id,input_version,source_key)
);
create table pursuit.selections (
  pursuit_id uuid not null,
  id uuid not null,
  revision integer not null check (revision > 0),
  claim_id uuid not null,
  source_id text not null,
  source_version text not null,
  passage_key text not null,
  primary key(pursuit_id,id,revision),
  foreign key(pursuit_id,claim_id) references pursuit.claims(pursuit_id,id),
  foreign key(pursuit_id,source_id,source_version) references pursuit.sources(pursuit_id,source_id,version)
);
create table pursuit.sections (
  pursuit_id uuid not null references pursuit.pursuits(id),
  section_key text not null,
  revision integer not null check (revision > 0),
  content jsonb not null,
  primary key(pursuit_id,section_key,revision)
);
create table pursuit.snapshots (
  pursuit_id uuid not null,
  id uuid not null,
  input_version integer not null,
  created_at timestamptz not null default now(),
  primary key(pursuit_id,id),
  foreign key(pursuit_id,input_version) references pursuit.inputs(pursuit_id,version)
);
create table pursuit.snapshot_sections (
  pursuit_id uuid not null,
  snapshot_id uuid not null,
  section_key text not null,
  revision integer not null,
  primary key(pursuit_id,snapshot_id,section_key),
  foreign key(pursuit_id,snapshot_id) references pursuit.snapshots(pursuit_id,id),
  foreign key(pursuit_id,section_key,revision) references pursuit.sections(pursuit_id,section_key,revision)
);
create table pursuit.artifacts (
  pursuit_id uuid not null,
  snapshot_id uuid not null,
  id uuid not null,
  format text not null check (format in ('docx','pptx')),
  file_version text not null,
  primary key(pursuit_id,id),
  foreign key(pursuit_id,snapshot_id) references pursuit.snapshots(pursuit_id,id)
);
create table pursuit.findings (
  pursuit_id uuid not null,
  snapshot_id uuid not null,
  id uuid not null,
  status text not null,
  primary key(pursuit_id,id),
  foreign key(pursuit_id,snapshot_id) references pursuit.snapshots(pursuit_id,id)
);
create table pursuit.approvals (
  pursuit_id uuid not null,
  snapshot_id uuid not null,
  id uuid not null,
  actor text not null,
  checkpoint integer not null check (checkpoint in (1,2)),
  created_at timestamptz not null default now(),
  primary key(pursuit_id,id),
  foreign key(pursuit_id,snapshot_id) references pursuit.snapshots(pursuit_id,id),
  foreign key(pursuit_id,actor) references pursuit.members(pursuit_id,subject)
);
create table pursuit.audit (
  pursuit_id uuid not null references pursuit.pursuits(id),
  id bigint generated always as identity,
  actor text not null,
  action text not null,
  occurred_at timestamptz not null default now(),
  primary key(pursuit_id,id)
);
do $reserved$
declare tbl text;
begin
  foreach tbl in array array['assignments','comments','requirements','sources','claims','selections',
      'sections','snapshots','snapshot_sections','artifacts','findings','approvals','audit'] loop
    execute format('alter table pursuit.%I enable row level security', tbl);
  end loop;
end $reserved$;
