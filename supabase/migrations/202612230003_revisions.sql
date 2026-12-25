-- Keep the previous working copies for recovery. All new content is append-only.
revoke all on pursuit.working_copy from pursuit_runtime;
alter table pursuit.sections
  add column run_id uuid not null,
  add column kind text not null check(kind in ('generated','edit','legacy','restore','merge')),
  add column author text,
  add column recorded_at timestamptz not null default clock_timestamp(),
  add column base_revision integer not null default 0,
  add column accepted boolean not null default true,
  add column source_revision integer,
  add foreign key(pursuit_id,run_id) references pursuit.runs,
  add foreign key(pursuit_id,section_key,source_revision) references pursuit.sections;
alter table pursuit.snapshots add column run_id uuid not null,
  add column sequence_no bigint generated always as identity,
  add foreign key(pursuit_id,run_id) references pursuit.runs;
create index snapshot_run on pursuit.snapshots(pursuit_id,run_id,sequence_no desc);
create index section_run on pursuit.sections(pursuit_id,run_id,section_key,revision desc) where accepted;

grant select on pursuit.sections,pursuit.snapshots,pursuit.snapshot_sections to pursuit_runtime;
create policy history_read on pursuit.sections for select to pursuit_runtime using(pursuit.member_of(pursuit_id));
create policy snapshot_read on pursuit.snapshots for select to pursuit_runtime using(pursuit.member_of(pursuit_id));
create policy manifest_read on pursuit.snapshot_sections for select to pursuit_runtime using(pursuit.member_of(pursuit_id));

alter table pursuit.selections
  add column run_id uuid not null,
  add column base_revision integer not null,
  add column author text not null,
  add column recorded_at timestamptz not null default clock_timestamp(),
  add column accepted boolean not null,
  add foreign key(pursuit_id,run_id) references pursuit.runs;
create table pursuit.snapshot_selections(
  pursuit_id uuid, snapshot_id uuid, selection_id uuid, revision integer not null,
  primary key(pursuit_id,snapshot_id,selection_id),
  foreign key(pursuit_id,snapshot_id) references pursuit.snapshots,
  foreign key(pursuit_id,selection_id,revision) references pursuit.selections
);
alter table pursuit.snapshot_selections enable row level security;
grant select on pursuit.selections to pursuit_runtime;
create policy authorized_choice on pursuit.selections for select to pursuit_runtime using(
  exists(select from pursuit.source_access a where a.pursuit_id=selections.pursuit_id
    and a.source_id=selections.source_id and a.version=selections.source_version));

alter table pursuit.approvals add column stale_at timestamptz;
create function pursuit.freeze_section() returns trigger language plpgsql
security definer set search_path=pg_catalog as $$
declare sid uuid := gen_random_uuid();
begin
  if not new.accepted then return new; end if;
  update pursuit.approvals set stale_at=clock_timestamp()
    where pursuit_id=new.pursuit_id and stale_at is null
    and (checkpoint=2 or tg_table_name='selections' or (to_jsonb(new)->>'section_key') in ('understand','strategize','match'));
  insert into pursuit.snapshots(pursuit_id,id,input_version,run_id)
    select pursuit_id,sid,input_version,id from pursuit.runs
    where pursuit_id=new.pursuit_id and id=new.run_id;
  insert into pursuit.snapshot_sections(pursuit_id,snapshot_id,section_key,revision)
    select pursuit_id,sid,section_key,max(revision) from pursuit.sections
    where pursuit_id=new.pursuit_id and run_id=new.run_id and accepted
    group by pursuit_id,section_key;
  insert into pursuit.snapshot_selections(pursuit_id,snapshot_id,selection_id,revision)
    select pursuit_id,sid,id,max(revision) from pursuit.selections
    where pursuit_id=new.pursuit_id and run_id=new.run_id and accepted
    group by pursuit_id,id;
  return new;
end $$;
revoke all on function pursuit.freeze_section from public;
create trigger freeze_revision after insert on pursuit.sections for each row execute function pursuit.freeze_section();

-- Copy each attempt before its optional legacy override. Earlier rows had no reliable author.
do $$
declare item record; n integer;
begin
  for item in select a.*,w.content from pursuit.stage_attempts a
    left join pursuit.working_copy w using(pursuit_id,attempt_id) order by attempt_id
  loop
    select coalesce(max(revision),0)+1 into n from pursuit.sections
      where pursuit_id=item.pursuit_id and section_key=item.engine;
    insert into pursuit.sections(pursuit_id,run_id,section_key,revision,content,kind,recorded_at)
      values(item.pursuit_id,item.run_id,item.engine,n,item.result,'generated',item.committed_at);
    if item.content is not null then
      insert into pursuit.sections(pursuit_id,run_id,section_key,revision,content,kind,base_revision)
        values(item.pursuit_id,item.run_id,item.engine,n+1,item.content,'legacy',n);
    end if;
  end loop;
end $$;

alter table pursuit.stage_attempts add column base_revision integer not null default 0;
create function pursuit.generated_section() returns trigger language plpgsql
security definer set search_path=pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.pursuit_id::text,0));
  if new.run_id is distinct from (select id from pursuit.runs where pursuit_id=new.pursuit_id
       order by started_at desc,id limit 1)
    or new.base_revision<>coalesce((select max(revision) from pursuit.sections
      where pursuit_id=new.pursuit_id and run_id=new.run_id and section_key=new.engine and accepted),0)
    or exists(select from pursuit.sections where pursuit_id=new.pursuit_id and section_key=new.engine
      and revision=new.base_revision and kind<>'generated')
    then raise exception 'Stale generation'; end if;
  insert into pursuit.sections(pursuit_id,run_id,section_key,revision,content,kind,author,base_revision)
    select new.pursuit_id,new.run_id,new.engine,coalesce(max(revision),0)+1,new.result,'generated',pursuit.actor(),new.base_revision
    from pursuit.sections where pursuit_id=new.pursuit_id and section_key=new.engine;
  return new;
end $$;
revoke all on function pursuit.generated_section from public;
create trigger capture after insert on pursuit.stage_attempts for each row execute function pursuit.generated_section();

create function pursuit.write_section(pid uuid, section text, body jsonb, base integer, operation text, origin integer)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare rid uuid; n integer; head integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(pid::text,0));
  if not exists(select from pursuit.members m join pursuit.pilots p using(subject)
    where m.pursuit_id=pid and m.subject=pursuit.actor() and m.active and p.active
    and (m.role='owner' or (m.role='contributor' and exists(select from pursuit.assignments t
      where t.pursuit_id=pid and t.subject=m.subject and t.section_key=section))))
    then raise exception 'Denied'; end if;
  select id into rid from pursuit.runs where pursuit_id=pid order by started_at desc,id limit 1;
  select coalesce(max(revision),0)+1 into n from pursuit.sections where pursuit_id=pid and section_key=section;
  select coalesce(max(revision),0) into head from pursuit.sections
    where pursuit_id=pid and run_id=rid and section_key=section and accepted;
  if not (base=0 and operation='restore') and not exists(select from pursuit.sections where pursuit_id=pid
    and section_key=section and revision=base and accepted) then raise exception 'Invalid base'; end if;
  if operation='restore' then
    select content into strict body from pursuit.sections
      where pursuit_id=pid and section_key=section and revision=origin;
  elsif operation='merge' then
    if origin is null then raise exception 'Missing source'; end if;
  elsif operation<>'edit' or origin is not null then raise exception 'Invalid operation';
  end if;
  insert into pursuit.sections(pursuit_id,run_id,section_key,revision,content,kind,author,base_revision,accepted,source_revision)
    values(pid,rid,section,n,body,operation,pursuit.actor(),base,base=head,origin);
  return n;
end $$;
revoke all on function pursuit.write_section from public;
grant execute on function pursuit.write_section to pursuit_runtime;

create trigger freeze_choice after insert on pursuit.selections for each row execute function pursuit.freeze_section();

create function pursuit.propose(pid uuid, choice uuid, claim uuid, src text, ver text, passage text, base integer)
returns table(revision_no integer, accepted_change boolean)
language plpgsql security definer set search_path=pg_catalog as $$
declare rid uuid; n integer; head integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(pid::text,0));
  select id into rid from pursuit.runs where pursuit_id=pid order by started_at desc,id limit 1;
  if not exists(select from pursuit.members m join pursuit.pilots p using(subject)
      join pursuit.source_access a using(pursuit_id,subject)
      where m.pursuit_id=pid and m.subject=pursuit.actor() and m.active and p.active
        and m.role in ('owner','contributor') and a.source_id=src and a.version=ver)
    or not exists(select from pursuit.claims c join pursuit.runs r using(pursuit_id,input_version)
      where c.pursuit_id=pid and c.id=claim and r.id=rid)
    then raise exception 'Denied'; end if;
  if exists(select from pursuit.selections where pursuit_id=pid and id=choice and claim_id<>claim)
    or (base<>0 and not exists(select from pursuit.selections where pursuit_id=pid and id=choice
      and revision=base and accepted and run_id=rid)) then raise exception 'Invalid base'; end if;
  select coalesce(max(revision),0)+1,coalesce(max(revision) filter(where accepted and run_id=rid),0)
    into n,head from pursuit.selections where pursuit_id=pid and id=choice;
  insert into pursuit.selections(pursuit_id,id,revision,claim_id,source_id,source_version,
    passage_key,run_id,base_revision,author,accepted)
    values(pid,choice,n,claim,src,ver,passage,rid,base,pursuit.actor(),base=head);
  return query select n,base=head;
end $$;
revoke all on function pursuit.propose from public;
grant execute on function pursuit.propose to pursuit_runtime;

-- A reset supersedes the previous snapshot even before the first stage commits.
create function pursuit.stale_on_run() returns trigger language plpgsql
security definer set search_path=pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.pursuit_id::text,0));
  update pursuit.approvals set stale_at=clock_timestamp()
    where pursuit_id=new.pursuit_id and stale_at is null;
  return new;
end $$;
revoke all on function pursuit.stale_on_run from public;
create trigger supersede after insert on pursuit.runs for each row execute function pursuit.stale_on_run();
