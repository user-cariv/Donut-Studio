-- Access only through the membership checks in donut_social.
create table public.donut_chat_reactions (
 dm uuid references public.donut_friend_messages on delete cascade,
 chat uuid references public.donut_party_chat on delete cascade,
 person uuid not null references auth.users on delete cascade,
 emoji text not null check(length(emoji) between 1 and 16),
 check(num_nonnulls(dm,chat)=1),
 unique(dm,person,emoji), unique(chat,person,emoji)
);
create table public.donut_chat_replies (
 dm uuid unique references public.donut_friend_messages on delete cascade,
 chat uuid unique references public.donut_party_chat on delete cascade,
 dm_parent uuid references public.donut_friend_messages on delete set null,
 chat_parent uuid references public.donut_party_chat on delete set null,
 check(num_nonnulls(dm,chat)=1)
);
create index donut_reply_dm_parent on public.donut_chat_replies(dm_parent);
create index donut_reply_chat_parent on public.donut_chat_replies(chat_parent);
create table public.donut_voice_secret (id boolean primary key check(id), secret bytea not null);
insert into public.donut_voice_secret values(true,extensions.gen_random_bytes(32));
alter table public.donut_voice_secret enable row level security;
alter table public.donut_chat_reactions enable row level security;
alter table public.donut_chat_replies enable row level security;
revoke all on public.donut_voice_secret,public.donut_chat_reactions,public.donut_chat_replies from public,anon,authenticated;

create function public.donut_voice_pair(a uuid,b uuid) returns text
language sql stable strict set search_path=pg_catalog as $$
 select encode(extensions.hmac(convert_to(least(a,b)::text||':'||greatest(a,b)::text,'UTF8'),secret,'sha256'),'base64')
 from public.donut_voice_secret;
$$;
revoke all on function public.donut_voice_pair(uuid,uuid) from public,anon,authenticated;

create function public.donut_chat_meta(mid uuid,is_dm boolean,viewer uuid) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select jsonb_build_object(
 'reactions',(select coalesce(jsonb_agg(to_jsonb(x) order by x.emoji),'[]') from (
   select emoji,count(*) as count,bool_or(person=viewer) as mine from public.donut_chat_reactions
   where (is_dm and dm=mid) or (not is_dm and chat=mid) group by emoji
 ) x),
 'reply',(select jsonb_build_object('id',coalesce(d.id,c.id),'senderId',coalesce(d.sender_id,c.sender),'body',left(coalesce(d.body,c.body),160))
   from public.donut_chat_replies r left join public.donut_friend_messages d on d.id=r.dm_parent
    left join public.donut_party_chat c on c.id=r.chat_parent
   where (is_dm and r.dm=mid) or (not is_dm and r.chat=mid))
 );
$$;
revoke all on function public.donut_chat_meta(uuid,boolean,uuid) from public,anon,authenticated;

create or replace function public.donut_social(p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 me uuid := auth.uid();
 r uuid := (p_data->>'room')::uuid;
 other_id uuid := (p_data->>'peer')::uuid;
 owner_id uuid;
 v uuid;
 dest uuid;
 rec_id uuid;
 file_id uuid;
 msg text := btrim(coalesce(p_data->>'body',''));
 fname text;
 mime_type text;
 raw_file bytea;
 parent_id uuid;
 reaction text;
 result jsonb := '{}';
 rows_json jsonb;
 active boolean;
 friend boolean;
begin
 if me is null then raise exception 'Please sign in'; end if;
 if p_action='search' then
    return (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.find_donut_user(p_data->>'query') x);
 elsif p_action='add' then
    return public.send_donut_friend_request(p_data->>'query');
 elsif p_action='reply' then
    if (p_data->>'accept')::boolean then
      update public.donut_friendships set status='accepted',updated_at=now()
       where addressee_id=me and status='pending' and id=(p_data->>'id')::uuid;
    else
      delete from public.donut_friendships where addressee_id=me and status='pending' and id=(p_data->>'id')::uuid;
    end if;
    return result;
 elsif p_action='state' then
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'host',p.host,'joined',mine.joined,
     'members',(select jsonb_agg(jsonb_build_object('id',m.person,'joined',m.joined,
       'name',coalesce(nullif(d.display_name,''),nullif(d.username,''),'Donut friend'),
       'game',case when mine.joined and m.joined and d.is_online and d.last_seen>now()-interval '3 minutes' then d.current_game end,
       'voice',mine.joined and m.voice is not null and m.heard>now()-interval '45 seconds','muted',m.muted)
       order by m.person=p.host desc,m.person) from public.donut_party_members m
       left join public.donut_profiles d on d.user_id=m.person where m.room=p.id and (mine.joined or m.person in (me,p.host))))
     order by p.created_at desc),'[]') into rows_json
    from public.donut_parties p join public.donut_party_members mine on mine.room=p.id and mine.person=me;
    return public.get_donut_friends_bundle() || jsonb_build_object('me',me,'rooms',rows_json,
     'calls',(select coalesce(jsonb_agg(jsonb_build_object('peer',person,'session',session)),'[]') from public.donut_direct_voice where peer=me and heard>now()-interval '45 seconds'),
     'profile',(select jsonb_build_object('name',display_name,'game',current_game) from public.donut_profiles where user_id=me));
 elsif p_action='file' then
    select jsonb_build_object('mime',f.mime,'name',f.filename,'data',replace(encode(f.content,'base64'),chr(10),''))
     into result from public.donut_chat_files f
     left join public.donut_friend_messages d on d.id=f.dm
     left join public.donut_party_chat c on c.id=f.chat
     where f.id=(p_data->>'id')::uuid and
        (me in (d.sender_id,d.recipient_id) or exists(select 1 from public.donut_party_members m where m.room=c.room and m.person=me and m.joined));
    if result is null then raise exception 'Attachment unavailable'; end if;
    return result;
 end if;
 if other_id is not null then
    select exists(select 1 from public.donut_friendships where status='accepted' and
      ((requester_id=me and addressee_id=other_id) or (requester_id=other_id and addressee_id=me))) into friend;
 end if;
 if p_action='direct' then
   if friend is not true or other_id=me then raise exception 'Choose a friend'; end if;
   perform pg_advisory_xact_lock(hashtextextended(me::text,12));
   delete from public.donut_direct_voice where heard < now()-interval '45 seconds';
   update public.donut_party_members set voice=null,heard=null where person=me and voice is not null;
   insert into public.donut_direct_voice(person,peer) values(me,other_id)
     on conflict(person) do update set peer=excluded.peer,session=gen_random_uuid(),heard=now(),payload=null,target=null
     returning session into v;
   return jsonb_build_object('session',v);
 elsif p_action='declineDirect' then
   delete from public.donut_direct_voice where person=other_id and peer=me and session=(p_data->>'session')::uuid;
   return result;
 elsif r is null and p_action in ('pulse','signal','hangup') then
   select session into v from public.donut_direct_voice where person=me and peer=other_id and heard>now()-interval '45 seconds';
   if friend is not true or v is null or v is distinct from (p_data->>'session')::uuid then raise exception 'Voice session ended'; end if;
   if p_action='hangup' then
     delete from public.donut_direct_voice where person=me and session=v;
   elsif p_action='signal' then
     dest:=(p_data->>'to')::uuid;
     if not exists(select from public.donut_direct_voice where person=other_id and peer=me and session=dest)
       or length((p_data->'signal')::text)>32768 or (p_data->'signal'->>'type') not in ('offer','answer') then raise exception 'Peer unavailable'; end if;
     update public.donut_direct_voice set target=dest,payload=p_data->'signal' where person=me and session=v;
   else
     update public.donut_direct_voice set heard=clock_timestamp() where person=me and session=v;
     return (select coalesce(jsonb_agg(jsonb_build_object('id',person,'session',session,'relay',case when p_data->>'relay'='true' then public.donut_voice_pair(v,session) end,'signal',case when target=v then payload end)),'[]')
        from public.donut_direct_voice where person=other_id and peer=me and heard>now()-interval '45 seconds');
   end if;
   return result;
 end if;
 if p_action='create' then
    perform pg_advisory_xact_lock(hashtextextended(me::text,10));
    if (select count(*) from public.donut_parties where host=me)>=5 then raise exception 'End an existing party first'; end if;
    insert into public.donut_parties(host,name) values(me,nullif(btrim(p_data->>'name'),'')) returning id into r;
    insert into public.donut_party_members(room,person,joined) values(r,me,true);
    for dest in select value::uuid from jsonb_array_elements_text(p_data->'invitees') loop
      perform public.donut_social('invite',jsonb_build_object('room',r,'peer',dest));
    end loop;
    if other_id is null then return jsonb_build_object('room',r); end if;
    p_action:='invite';
 end if;
 if r is not null then
    select host into owner_id from public.donut_parties where id=r for update;
    if owner_id is null then raise exception 'Party ended'; end if;
    select joined into active from public.donut_party_members where room=r and person=me;
    if active is null then raise exception 'You are not in this party'; end if;
    if p_action='join' then
      update public.donut_party_members set joined=true where room=r and person=me;
      return result;
    elsif p_action='leave' then
      if owner_id=me then delete from public.donut_parties where id=r;
      else delete from public.donut_party_members where room=r and person=me; end if;
      return result;
    end if;
    if not active then raise exception 'Accept the invite first'; end if;
    if p_action='invite' then
      if owner_id<>me or friend is not true then raise exception 'Only the host can invite their friends'; end if;
      if (select count(*) from public.donut_party_members where room=r)>=5 then raise exception 'Party full (5 people)'; end if;
      insert into public.donut_party_members(room,person) values(r,other_id) on conflict do nothing;
      return jsonb_build_object('room',r);
    elsif p_action='remove' and owner_id=me and other_id<>me then
      delete from public.donut_party_members where room=r and person=other_id;
      return result;
    end if;
 elsif friend is not true or p_action not in ('send','messages','deleteMessage','react') then
    raise exception 'Choose a Donut friend or party';
 end if;
 if p_action='react' or (p_action='send' and p_data->>'replyTo' is not null) then
   parent_id:=(case when p_action='react' then p_data->>'id' else p_data->>'replyTo' end)::uuid;
   if r is null then
     perform 1 from public.donut_friend_messages where id=parent_id and
       ((sender_id=me and recipient_id=other_id) or (sender_id=other_id and recipient_id=me)) for update;
   else
     perform 1 from public.donut_party_chat where id=parent_id and room=r for update;
   end if;
   if not found then raise exception 'Message unavailable'; end if;
   if p_action='react' then
     reaction:=p_data->>'emoji';
     if reaction is null or length(reaction) not between 1 and 16 or reaction ~ '[[:cntrl:]]' then raise exception 'Invalid reaction'; end if;
     delete from public.donut_chat_reactions where person=me and (dm=parent_id or chat=parent_id) and emoji=reaction;
     if not found then
       if (select count(*) from public.donut_chat_reactions where person=me and (dm=parent_id or chat=parent_id))>=6 then raise exception 'Remove a reaction before adding another'; end if;
       insert into public.donut_chat_reactions(dm,chat,person,emoji)
         values(case when r is null then parent_id end,case when r is not null then parent_id end,me,reaction);
     end if;
     return result;
   end if;
 end if;
 if p_action='deleteMessage' then
   if r is null then
     delete from public.donut_friend_messages where id=(p_data->>'id')::uuid and sender_id=me and recipient_id=other_id;
   else
     delete from public.donut_party_chat where id=(p_data->>'id')::uuid and sender=me and room=r;
   end if;
   if not found then raise exception 'Message unavailable'; end if;
   return result;
 elsif p_action='send' then
   if p_data ? 'data' then
     perform pg_advisory_xact_lock(hashtextextended(me::text,11));
     if length(p_data->>'data')>4194304 then raise exception 'Maximum file size is 3 MB'; end if;
     raw_file:=decode(p_data->>'data','base64');
     mime_type:=case
      when substring(raw_file from 1 for 6) in (decode('474946383761','hex'),decode('474946383961','hex')) and octet_length(raw_file)>13 then 'image/gif'
      when substring(raw_file from 1 for 5)=decode('255044462d','hex') then 'application/pdf'
      when substring(raw_file from 1 for 8)=decode('89504e470d0a1a0a','hex') then 'image/png'
      when substring(raw_file from 1 for 3)=decode('ffd8ff','hex') then 'image/jpeg'
      when substring(raw_file from 1 for 4)=decode('52494646','hex') and substring(raw_file from 9 for 4)=decode('57454250','hex') then 'image/webp'
      end;
     if mime_type is null then raise exception 'Use a JPEG, PNG, GIF, WebP or PDF'; end if;
     if (select coalesce(sum(octet_length(content)),0) from public.donut_chat_files where uploader=me)+octet_length(raw_file)>31457280
       then raise exception '30 MB attachment limit reached'; end if;
     fname:=left(regexp_replace(coalesce(p_data->>'name','File'),'[^[:alnum:] _.-]','_','g'),100);
     msg:='📎 '||fname;
   end if;
   if length(msg) not between 1 and 1000 then raise exception 'Use 1 to 1000 characters'; end if;
   if r is null then
     insert into public.donut_friend_messages(sender_id,recipient_id,body) values(me,other_id,msg) returning id into rec_id;
   else
     insert into public.donut_party_chat(room,sender,body) values(r,me,msg) returning id into rec_id;
   end if;
   if parent_id is not null then
     insert into public.donut_chat_replies(dm,chat,dm_parent,chat_parent)
       values(case when r is null then rec_id end,case when r is not null then rec_id end,
         case when r is null then parent_id end,case when r is not null then parent_id end);
   end if;
   if raw_file is not null then
     insert into public.donut_chat_files(dm,chat,uploader,filename,mime,content)
     values(case when r is null then rec_id end,case when r is not null then rec_id end,me,fname,mime_type,raw_file);
   end if;
   return jsonb_build_object('id',rec_id);
 elsif p_action='messages' then
   if r is null then
     select coalesce(jsonb_agg(x.item || public.donut_chat_meta(d.id,true,me) || jsonb_build_object('seen',d.read_at is not null,'file',f.id,'mime',f.mime) order by x.n),'[]') into rows_json
     from jsonb_array_elements(public.get_donut_friend_messages(other_id,60)) with ordinality x(item,n)
     join public.donut_friend_messages d on d.id=(x.item->>'id')::uuid left join public.donut_chat_files f on f.dm=(x.item->>'id')::uuid;
   else
     update public.donut_party_members set seen_until=clock_timestamp() where person=me and room=r
       and exists(select from public.donut_party_chat where room=r and sender<>me and (seen_until is null or sent>seen_until));
     select coalesce(jsonb_agg(public.donut_chat_meta(c.id,false,me) || jsonb_build_object('seen',(select count(*) from public.donut_party_members m where m.room=r and m.joined and m.person<>c.sender and m.seen_until>=c.sent),'id',c.id,'senderId',c.sender,'body',c.body,'createdAt',c.sent,
       'file',f.id,'mime',f.mime) order by c.sent),'[]') into rows_json
       from (select * from public.donut_party_chat where room=r order by sent desc limit 60)c
       left join public.donut_chat_files f on f.chat=c.id;
   end if;
   return rows_json;
 end if;
 if r is null then raise exception 'Party required'; end if;
 if p_action='voice' then
   perform pg_advisory_xact_lock(hashtextextended(me::text,12));
   delete from public.donut_direct_voice where person=me;
   delete from public.donut_party_signals where sent < now()-interval '2 minutes';
   update public.donut_party_members set voice=null,heard=null where person=me and voice is not null;
   v:=gen_random_uuid();
   update public.donut_party_members set voice=v,heard=now(),muted=false where room=r and person=me;
   return jsonb_build_object('session',v);
 end if;
 select voice into v from public.donut_party_members where room=r and person=me and heard>now()-interval '45 seconds';
 if v is null or v is distinct from (p_data->>'session')::uuid then raise exception 'Voice session ended'; end if;
 if p_action='hangup' then
   update public.donut_party_members set voice=null,heard=null where room=r and person=me and voice=v;
   delete from public.donut_party_signals where room=r and v in (src,dst);
   return result;
 elsif p_action='signal' then
   dest:=(p_data->>'to')::uuid;
   if not exists(select 1 from public.donut_party_members where room=r and voice=dest and voice<>v and heard>now()-interval '45 seconds')
     or length((p_data->'signal')::text)>32768 or (p_data->'signal'->>'type') not in ('offer','answer') then raise exception 'Peer unavailable'; end if;
   insert into public.donut_party_signals(room,src,dst,payload) values(r,v,dest,p_data->'signal')
    on conflict(room,src,dst) do update set payload=excluded.payload,sent=excluded.sent;
   return result;
 elsif p_action='pulse' then
   update public.donut_party_members set heard=clock_timestamp(),muted=coalesce((p_data->>'muted')::boolean,false)
     where room=r and person=me and voice=v;
   select coalesce(jsonb_agg(jsonb_build_object('session',m.voice,'relay',case when p_data->>'relay'='true' then public.donut_voice_pair(v,m.voice) end,'id',m.person,'muted',m.muted,'signal',s.payload)),'[]')
     into rows_json from public.donut_party_members m left join public.donut_party_signals s
     on s.room=r and s.src=m.voice and s.dst=v and s.sent>now()-interval '90 seconds'
     where m.room=r and m.voice<>v and m.heard>now()-interval '45 seconds';
   return rows_json;
 end if;
 raise exception 'Unknown action';
end;
$$;
revoke all on function public.donut_social(text,jsonb) from public,anon;
grant execute on function public.donut_social(text,jsonb) to authenticated;
notify pgrst, 'reload schema';
