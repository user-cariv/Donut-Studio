-- One shared call clock per room. Direct calls never enter this path.
alter table public.donut_parties add column call_starter uuid,
 add column ringing_at timestamptz, add column answered_at timestamptz;

create function public.donut_party_clock() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 p public.donut_parties%rowtype;
 participants integer;
 first_person uuid;
 elapsed integer;
 label text;
begin
 if tg_op='UPDATE' and new.voice is not distinct from old.voice then return null; end if;
 select * into p from public.donut_parties where id=old.room for update;
 if not found then return null; end if;
 select count(*),(array_agg(person order by heard,person))[1] into participants,first_person
 from public.donut_party_members where room=old.room and joined and voice is not null
 and heard>now()-interval '45 seconds';
 if participants=0 and p.call_starter is not null then
   if p.answered_at is null then
     label:='📵 Missed party call';
   else
     elapsed:=greatest(0,floor(extract(epoch from (least(clock_timestamp(),coalesce(old.heard+interval '45 seconds',clock_timestamp()))-p.answered_at)))::integer);
     label:='📞 Party call ended · '||
       case when elapsed>=3600 then (elapsed/3600)::text||':' else '' end||
       lpad((elapsed/60%60)::text,2,'0')||':'||lpad((elapsed%60)::text,2,'0');
   end if;
   insert into public.donut_party_chat(room,sender,body)
     select p.id,p.call_starter,label where exists(select 1 from auth.users where id=p.call_starter);
   update public.donut_parties set call_starter=null,ringing_at=null,answered_at=null where id=p.id;
 elsif participants>0 then
   update public.donut_parties set call_starter=coalesce(call_starter,first_person),
    ringing_at=coalesce(ringing_at,clock_timestamp()),
    answered_at=case when participants>=2 then coalesce(answered_at,clock_timestamp()) else answered_at end
   where id=p.id;
 end if;
 return null;
end;
$$;
revoke all on function public.donut_party_clock() from public,anon,authenticated;
create trigger party_clock after update of voice or delete on public.donut_party_members
 for each row execute function public.donut_party_clock();

-- Preserve existing attachment and signaling logic when extending the state response.
do $migration$
declare
 src text:=pg_get_functiondef('public.donut_social(text,jsonb)'::regprocedure);
 marker text:=$mark$'joined',mine.joined,$mark$;
begin
 if position(marker in src)=0 or position($mark$if p_action='state' then$mark$ in src)=0 then
   raise exception 'Review changed donut_social state handling';
 end if;
 src:=replace(src,marker,marker||$fields$
   'partyCall',case when mine.joined and p.ringing_at is not null then
    jsonb_build_object('starter',p.call_starter,'answered',p.answered_at is not null,
     'elapsed',greatest(0,extract(epoch from (clock_timestamp()-coalesce(p.answered_at,p.ringing_at))))) end,
 $fields$);
 src:=replace(src,$voice$if p_action='voice' then$voice$,$voice$if p_action='voice' then
   update public.donut_party_members set voice=null,heard=null where room=r and voice is not null and heard<=now()-interval '45 seconds';
 $voice$);
 execute replace(src,$mark$if p_action='state' then$mark$,$cleanup$if p_action='state' then
   update public.donut_party_members m set voice=null,heard=null
   where m.voice is not null and m.heard<=now()-interval '45 seconds'
    and exists(select 1 from public.donut_party_members mine where mine.room=m.room and mine.person=me and mine.joined);
 $cleanup$);
end;
$migration$;
notify pgrst,'reload schema';
