alter table pursuit.audit add column target text, add column section_key text, add column due_at timestamptz;
-- Only a provisioning role may grant access to a specific evidence version.
create table pursuit.source_access(
  pursuit_id uuid, source_id text, version text, subject text,
  primary key(pursuit_id,source_id,version,subject),
  foreign key(pursuit_id,source_id,version) references pursuit.sources,
  foreign key(pursuit_id,subject) references pursuit.members
);
alter table pursuit.source_access enable row level security;
grant select on pursuit.source_access to pursuit_runtime;
create policy eligible on pursuit.source_access for select to pursuit_runtime
  using(subject=pursuit.actor() and pursuit.member_of(pursuit_id));

grant select on pursuit.assignments to pursuit_runtime;
create policy read_tasks on pursuit.assignments for select to pursuit_runtime
  using (pursuit.member_of(pursuit_id));

-- Definer functions must explicitly verify active pilot status as the table owner bypasses RLS.
create function pursuit.roster(pid uuid) returns table(subject text, role text)
language sql stable security definer set search_path=pg_catalog as $$
  select m.subject,m.role from pursuit.members m where m.pursuit_id=pid and m.active
    and exists(select from pursuit.members a join pursuit.pilots p using(subject)
      where a.pursuit_id=pid and a.subject=pursuit.actor() and a.active and p.active)
$$;
create function pursuit.manage(pid uuid, op text, who text, task text, deadline timestamptz)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare me text := pursuit.actor();
begin
  perform from pursuit.pursuits where id=pid and owner_id=me for update;
  if not found or who=me or split_part(who,':',1)<>split_part(me,':',1)
    or not exists(select from pursuit.members m join pursuit.pilots p using(subject)
      where m.pursuit_id=pid and m.subject=me and m.role='owner' and m.active and p.active)
    then raise exception 'Denied'; end if;
  perform from pursuit.pilots where subject=who and active for share;
  if not found and op<>'remove' then raise exception 'Denied'; end if;
  if op in ('remove','transfer','reviewer') then
    delete from pursuit.assignments where pursuit_id=pid and subject=who;
  end if;
  if op='remove' then
    delete from pursuit.source_access where pursuit_id=pid and subject=who;
    update pursuit.members set active=false where pursuit_id=pid and subject=who and active;
    if not found then raise exception 'Denied'; end if;
  elsif op='transfer' then
    update pursuit.members set role='contributor' where pursuit_id=pid and subject=me;
    update pursuit.members set role='owner' where pursuit_id=pid and subject=who and active;
    if not found then raise exception 'Denied'; end if;
    update pursuit.pursuits set owner_id=who where id=pid;
  elsif op in ('reviewer','contributor') then
    insert into pursuit.members(pursuit_id,subject,role) values(pid,who,op)
      on conflict(pursuit_id,subject) do update set active=true,role=excluded.role;
  elsif op='unassign' then
    delete from pursuit.assignments where pursuit_id=pid and subject=who and section_key=task;
    if not found then raise exception 'Denied'; end if;
  elsif op='assign' and task in ('understand','strategize','match','design','create')
    and deadline is not null and exists(select from pursuit.members where pursuit_id=pid
      and subject=who and active and role='contributor') then
    insert into pursuit.assignments(pursuit_id,subject,section_key,due_at)
      values(pid,who,task,deadline) on conflict(pursuit_id,section_key,subject)
      do update set due_at=excluded.due_at;
  else raise exception 'Denied';
  end if;
  insert into pursuit.audit(pursuit_id,actor,action,target,section_key,due_at)
    values(pid,me,op,who,task,deadline);
end $$;
revoke all on function pursuit.manage, pursuit.roster from public;
grant execute on function pursuit.manage, pursuit.roster to pursuit_runtime;

grant select,insert on pursuit.comments to pursuit_runtime;
create policy read_comments on pursuit.comments for select to pursuit_runtime using(pursuit.member_of(pursuit_id));
create policy add_comment on pursuit.comments for insert to pursuit_runtime
  with check(pursuit.member_of(pursuit_id) and author=pursuit.actor());

-- Mutable working copy bound to one committed attempt. Regeneration supersedes it.
create table pursuit.working_copy(
  pursuit_id uuid, attempt_id bigint, content jsonb not null,
  primary key(pursuit_id,attempt_id),
  foreign key(pursuit_id,attempt_id) references pursuit.stage_attempts(pursuit_id,attempt_id)
);
alter table pursuit.working_copy enable row level security;
grant select,insert,update(content) on pursuit.working_copy to pursuit_runtime;
create policy read_work on pursuit.working_copy for select to pursuit_runtime using(pursuit.member_of(pursuit_id));
create policy change_work on pursuit.working_copy for all to pursuit_runtime using(
  pursuit.member_of(pursuit_id,true) or exists(
    select from pursuit.stage_attempts a join pursuit.assignments t
      on t.pursuit_id=a.pursuit_id and t.section_key=a.engine
    join pursuit.members m on m.subject=t.subject and m.pursuit_id=t.pursuit_id
    where a.pursuit_id=working_copy.pursuit_id and a.attempt_id=working_copy.attempt_id
      and m.role='contributor' and m.subject=pursuit.actor()
  )
);
