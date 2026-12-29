-- Append-only history for the restricted server role. Keep document text,
-- prompts, source paths and comments out of the activity stream.
alter table pursuit.audit
  alter column occurred_at set default clock_timestamp(),
  add column snapshot_id uuid,
  add column object_id uuid,
  add column revision integer,
  add column checkpoint integer,
  add foreign key (pursuit_id,snapshot_id) references pursuit.snapshots;
grant select on pursuit.audit to pursuit_runtime;
create policy owner_audit on pursuit.audit for select to pursuit_runtime
  using (pursuit.member_of(pursuit_id,true));

alter table pursuit.artifacts add column ordinal bigint generated always as identity;
-- Once reviewed, a file ID must keep identifying exactly the same bytes.
create function pursuit.immutable_file() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  raise exception 'Register a new file version instead';
end $$;
revoke all on function pursuit.immutable_file from public;
create trigger immutable_file before update or delete on pursuit.artifacts
  for each row execute function pursuit.immutable_file();
alter table pursuit.approvals
  add column word_id uuid,
  add column deck_id uuid,
  add column strategy_id uuid,
  add foreign key(pursuit_id,word_id) references pursuit.artifacts,
  add foreign key(pursuit_id,deck_id) references pursuit.artifacts,
  add foreign key(pursuit_id,strategy_id) references pursuit.approvals;
-- Legacy test decisions have no verified basis or paired file versions.
update pursuit.approvals set stale_at=clock_timestamp() where stale_at is null;
create unique index one_live_checkpoint on pursuit.approvals(pursuit_id,checkpoint) where stale_at is null;

create function pursuit.track_change() returns trigger language plpgsql
security definer set search_path=pg_catalog as $$
declare
  pid uuid := coalesce(new.pursuit_id,old.pursuit_id);
  event text; sid uuid; obj uuid; rev integer; cp integer; section text;
  who text := coalesce(pursuit.actor(),session_user);
begin
  case tg_table_name
    when 'sections','selections' then
      rev := new.revision;
      if new.accepted then
        select id into sid from pursuit.snapshots where pursuit_id=pid and run_id=new.run_id
          order by sequence_no desc limit 1;
      end if;
      if tg_table_name='sections' then
        section := new.section_key;
        obj := new.run_id;
        event := 'section.' || case when new.accepted then new.kind else 'conflict' end;
      else
        obj := new.id;
        event := case when new.accepted then 'selection.accepted' else 'selection.conflict' end;
      end if;
    when 'approvals' then
      sid := new.snapshot_id; obj := new.id; cp := new.checkpoint;
      event := case when tg_op='INSERT' then 'approval.recorded' else 'approval.stale' end;
    when 'runs' then event := 'run.started'; obj := new.id;
    when 'comments' then event := 'comment.created'; obj := new.id;
    when 'inputs' then event := 'input.created'; rev := new.version;
    when 'source_access' then event := 'source_access.' || lower(tg_op);
    when 'artifacts','findings' then
      sid := coalesce(new.snapshot_id,old.snapshot_id); obj := coalesce(new.id,old.id);
      event := tg_table_name || '.' || lower(tg_op);
    else raise exception 'Unsupported audit event';
  end case;
  insert into pursuit.audit(pursuit_id,actor,action,snapshot_id,object_id,revision,checkpoint,section_key)
    values(pid,who,event,sid,obj,rev,cp,section);
  return null;
end $$;
revoke all on function pursuit.track_change from public;
-- Alphabetic trigger order puts tracking after freeze_revision and freeze_choice.
do $$
declare t text;
begin
  foreach t in array array['sections','selections','runs','comments','inputs','approvals'] loop
    execute format('create trigger track_insert after insert on pursuit.%I
      for each row execute function pursuit.track_change()',t);
  end loop;
  foreach t in array array['source_access','artifacts','findings'] loop
    execute format('create trigger track_change after insert or update or delete on pursuit.%I
      for each row execute function pursuit.track_change()',t);
  end loop;
end $$;
create trigger track_stale after update of stale_at on pursuit.approvals
  for each row when (old.stale_at is null and new.stale_at is not null)
  execute function pursuit.track_change();

-- Check the entire manifest, including rows hidden by selection RLS.
-- The return value exposes neither passage text nor the missing source.
create function pursuit.valid_basis(pid uuid, sid uuid)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select exists(select from pursuit.members m join pursuit.pilots p using(subject)
    where m.pursuit_id=pid and m.subject=pursuit.actor() and m.active and p.active)
  and exists(select from pursuit.snapshots where pursuit_id=pid and id=sid
    and input_version=(select max(version) from pursuit.inputs where pursuit_id=pid))
  and not exists(select from pursuit.snapshot_selections m
    join pursuit.selections s on s.pursuit_id=pid and s.id=m.selection_id and s.revision=m.revision
    where m.pursuit_id=pid and m.snapshot_id=sid and not exists(
      select from pursuit.source_access a where a.pursuit_id=pid and a.subject=pursuit.actor()
        and a.source_id=s.source_id and a.version=s.source_version))
$$;
revoke all on function pursuit.valid_basis from public;
grant execute on function pursuit.valid_basis to pursuit_runtime;

-- The application never writes arbitrary event text, subjects or approval rows.
create function pursuit.record_access(pid uuid, event text, sid uuid default null)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare role_name text;
begin
  select m.role into role_name from pursuit.members m join pursuit.pilots p using(subject)
    where m.pursuit_id=pid and m.subject=pursuit.actor() and m.active and p.active;
  if not found or event is null or event not in
    ('view','verifyEvidence','export.internal.docx','export.internal.pptx','export.client.docx','export.client.pptx')
    then raise exception 'Denied'; end if;
  if event like 'export.%' then
    if not pursuit.valid_basis(pid,sid) or role_name='reviewer' or (event like 'export.client.%' and role_name<>'owner')
      or sid is null or sid is distinct from (
        select s.id from pursuit.runs r left join pursuit.snapshots s on s.run_id=r.id and s.pursuit_id=pid
        where r.pursuit_id=pid order by r.started_at desc,r.id,s.sequence_no desc limit 1)
      then raise exception 'Denied'; end if;
  elsif sid is not null then raise exception 'Denied';
  end if;
  insert into pursuit.audit(pursuit_id,actor,action,snapshot_id) values(pid,pursuit.actor(),event,sid);
end $$;
revoke all on function pursuit.record_access from public;
grant execute on function pursuit.record_access to pursuit_runtime;

-- Serialize changes to the decision basis with section writes and approvals.
create function pursuit.review_changed() returns trigger language plpgsql
security definer set search_path=pg_catalog as $$
declare pid uuid;
begin
  if tg_table_name='pursuits' then pid := new.id;
  else pid := coalesce(new.pursuit_id,old.pursuit_id);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(pid::text,0));
  if tg_table_name in ('artifacts','findings') then
    update pursuit.approvals set stale_at=clock_timestamp()
      where pursuit_id=pid and checkpoint=2 and stale_at is null
        and snapshot_id in (new.snapshot_id,old.snapshot_id);
  elsif tg_table_name='source_access' then
    if exists(select from pursuit.snapshot_selections m
      join pursuit.selections s on s.pursuit_id=m.pursuit_id and s.id=m.selection_id and s.revision=m.revision
      join pursuit.approvals a on a.pursuit_id=m.pursuit_id and a.snapshot_id=m.snapshot_id
      where a.pursuit_id=pid and a.stale_at is null and a.actor=old.subject
        and s.source_id=old.source_id and s.source_version=old.version) then
      update pursuit.approvals set stale_at=clock_timestamp() where pursuit_id=pid and stale_at is null;
    end if;
  else
    update pursuit.approvals set stale_at=clock_timestamp() where pursuit_id=pid and stale_at is null;
  end if;
  return null;
end $$;
revoke all on function pursuit.review_changed from public;
create trigger input_change after insert on pursuit.inputs for each row execute function pursuit.review_changed();
create trigger transfer_change after update of owner_id on pursuit.pursuits
  for each row when (old.owner_id is distinct from new.owner_id) execute function pursuit.review_changed();
create trigger source_change after update or delete on pursuit.source_access for each row execute function pursuit.review_changed();
create trigger pair_change after insert on pursuit.artifacts for each row execute function pursuit.review_changed();
create trigger finding_change after insert or update or delete on pursuit.findings for each row execute function pursuit.review_changed();

-- Server-only contract for later human review screens. No exception, publication
-- or final sign-off capability. The file registry is operator-owned.
create function pursuit.confirm_checkpoint(pid uuid, sid uuid, cmd uuid, cp integer, word uuid, deck uuid)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare me text := pursuit.actor(); strategy uuid; head uuid; required integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(pid::text,0));
  perform from pursuit.members m join pursuit.pilots p using(subject)
    join pursuit.pursuits u on u.id=m.pursuit_id and u.owner_id=m.subject
    where m.pursuit_id=pid and m.subject=me and m.role='owner' and m.active and p.active for share;
  if not found or cp is null or cp not in (1,2) or sid is null or cmd is null then raise exception 'Denied'; end if;
  select s.id into head from pursuit.runs r left join pursuit.snapshots s
    on s.pursuit_id=pid and s.run_id=r.id and s.input_version=(select max(version) from pursuit.inputs where pursuit_id=pid)
    where r.pursuit_id=pid order by r.started_at desc,r.id,s.sequence_no desc limit 1;
  if sid is distinct from head then raise exception 'Stale snapshot'; end if;
  required := case when cp=1 then 3 else 5 end;
  if (select count(*) from pursuit.snapshot_sections where pursuit_id=pid and snapshot_id=sid
        and (section_key in ('understand','strategize','match') or (cp=2 and section_key in ('design','create'))))<>required
    or not pursuit.valid_basis(pid,sid)
    then raise exception 'Incomplete basis'; end if;
  if cp=1 then
    if word is not null or deck is not null then raise exception 'Unexpected files'; end if;
  else
    select id into strategy from pursuit.approvals where pursuit_id=pid and actor=me and checkpoint=1 and stale_at is null;
    if strategy is null or word is null or deck is null
      or exists(select from pursuit.artifacts where pursuit_id=pid and id in (word,deck) and btrim(file_version)='')
      or word is distinct from (select id from pursuit.artifacts where pursuit_id=pid and snapshot_id=sid
        and format='docx' order by ordinal desc limit 1)
      or deck is distinct from (select id from pursuit.artifacts where pursuit_id=pid and snapshot_id=sid
        and format='pptx' order by ordinal desc limit 1)
      or exists(select from pursuit.findings where pursuit_id=pid and snapshot_id=sid and status<>'resolved')
      then raise exception 'Review required'; end if;
  end if;
  if exists(select from pursuit.approvals where pursuit_id=pid and id=cmd and actor=me and stale_at is null
    and checkpoint=cp and snapshot_id=sid and word_id is not distinct from word and deck_id is not distinct from deck)
    then return; end if;
  insert into pursuit.approvals(pursuit_id,snapshot_id,id,actor,checkpoint,word_id,deck_id,strategy_id)
    values(pid,sid,cmd,me,cp,word,deck,strategy);
end $$;
revoke all on function pursuit.confirm_checkpoint from public;
grant execute on function pursuit.confirm_checkpoint to pursuit_runtime;
