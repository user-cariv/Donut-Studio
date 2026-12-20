begin;
do $$
declare
 ids uuid[]:=array(select gen_random_uuid() from generate_series(1,6));
 r uuid; n int; a uuid; b uuid; file_id uuid; data jsonb;
begin
 if has_function_privilege('anon','public.donut_social(text,jsonb)','execute') or has_table_privilege('authenticated','public.donut_chat_files','select') then raise exception 'Invalid grants'; end if;
 insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest(ids)t(id);
 insert into public.donut_friendships(requester_id,addressee_id,status) select ids[1],id,'accepted' from unnest(ids[2:6])t(id);
 perform set_config('request.jwt.claim.sub',ids[1]::text,true);
 begin
   perform public.donut_social('send',jsonb_build_object('peer',ids[2],'data','YWJj','name','fake.pdf'));
   raise exception 'Invalid file accepted';
 exception when others then if sqlerrm not like 'Use a JPEG%' then raise; end if; end;
 data:=jsonb_build_object('peer',ids[2]);
 a:=(public.donut_social('direct',data)->>'session')::uuid;
 b:=(public.donut_social('send',data||'{"body":"test"}')->>'id')::uuid;
 if public.donut_social('state')->'rooms'<>'[]'::jsonb then raise exception 'Unexpected party'; end if;
 perform set_config('request.jwt.claim.sub',ids[2]::text,true);
 if public.donut_social('state')->'calls'->0->>'session' is distinct from a::text then raise exception 'No incoming call'; end if;
 perform public.donut_social('direct',jsonb_build_object('peer',ids[1]));
 perform public.donut_social('messages',jsonb_build_object('peer',ids[1]));
 begin
  perform public.donut_social('deleteMessage',jsonb_build_object('peer',ids[1],'id',b));
  raise exception 'Deleted another sender message';
 exception when others then if sqlerrm<>'Message unavailable' then raise; end if;end;
 perform set_config('request.jwt.claim.sub',ids[1]::text,true);
 if jsonb_array_length(public.donut_social('pulse',data||jsonb_build_object('session',a)))<>1 then raise exception 'Missing peer';end if;
 if public.donut_social('messages',data)->0->>'seen' is distinct from 'true' then raise exception 'Missing receipt';end if;
 perform public.donut_social('react',data||jsonb_build_object('id',b,'emoji','🇮🇳'));
 if public.donut_social('messages',data)->0->'reactions'->0->>'mine' is distinct from 'true' then raise exception 'Reaction missing'; end if;
 perform public.donut_social('react',data||jsonb_build_object('id',b,'emoji','🇮🇳'));
 if public.donut_social('messages',data)->0->'reactions' is distinct from '[]'::jsonb then raise exception 'Toggle failed'; end if;
 begin
   perform public.donut_social('send',jsonb_build_object('peer',ids[3],'replyTo',b,'body','Wrong chat'));
   raise exception 'Cross-chat reply';
 exception when others then if sqlerrm<>'Message unavailable' then raise;end if;end;
 perform public.donut_social('send',data||jsonb_build_object('replyTo',b,'data','R0lGODlhAQABAAAAACwAAAAAAQABAAA=','name','gif.gif'));
 if not exists(select 1 from jsonb_array_elements(public.donut_social('messages',data)) m where m->'reply'->>'id'=b::text and m->>'mime'='image/gif') then raise exception 'Reply missing';end if;
 if length(public.donut_social('pulse',data||jsonb_build_object('session',a,'relay',true))->0->>'relay') is distinct from 44 then raise exception 'Missing voice pair';end if;
 if has_function_privilege('authenticated','public.donut_voice_pair(uuid,uuid)','execute') or has_table_privilege('authenticated','public.donut_chat_reactions','select') then raise exception 'Grants';end if;
 perform public.donut_social('deleteMessage',data||jsonb_build_object('id',b));
 if public.donut_social('messages',data)->0->'reply'->>'body' is not null then raise exception 'Deleted parent leaked';end if;
 b:=(public.donut_social('messages',data)->0->>'id')::uuid;
 perform public.donut_social('deleteMessage',data||jsonb_build_object('id',b));
 perform public.donut_social('hangup',data||jsonb_build_object('session',a));
 r:=(public.donut_social('create',jsonb_build_object('name','Squad','invitees',ids[2:5]))->>'room')::uuid;
 if public.donut_social('state')->'rooms'->0->>'name' is distinct from 'Squad' then raise exception 'Missing name';end if;
 perform public.donut_social('leave',jsonb_build_object('room',r));
 r:=(public.donut_social('create')->>'room')::uuid;
 for n in 2..5 loop perform public.donut_social('invite',jsonb_build_object('peer',ids[n],'room',r)); end loop;
 begin
  perform public.donut_social('invite',jsonb_build_object('peer',ids[6],'room',r));
  raise exception 'Exceeded capacity';
 exception when others then if sqlerrm not like 'Party full%' then raise; end if; end;
 data:=jsonb_build_object('room',r);
 if jsonb_array_length(public.donut_social('state')->'rooms'->0->'members')<>5 then raise exception 'Roster missing'; end if;
 perform public.donut_social('send',data||jsonb_build_object('body','Hi 🍩'));
 perform public.donut_social('send',data||jsonb_build_object('name','test.pdf','data','JVBERi0='));
 file_id:=(public.donut_social('messages',data)->1->>'file')::uuid;
 if file_id is null then raise exception 'Missing file'; end if;
 perform public.donut_social('send',jsonb_build_object('peer',ids[2],'name','sample.png','data','iVBORw0KGgo='));
 if public.donut_social('messages',jsonb_build_object('peer',ids[2]))->0->>'mime' is distinct from 'image/png' then raise exception 'DM attachment missing'; end if;
 a:=(public.donut_social('voice',data)->>'session')::uuid;
 perform set_config('request.jwt.claim.sub',ids[2]::text,true);
 begin
  perform public.donut_social('messages',data);
  raise exception 'Pending invite leaked history';
 exception when others then if sqlerrm<>'Accept the invite first' then raise; end if; end;
 if public.donut_social('state')->'rooms'->0->>'unread' is distinct from 'true' then raise exception 'Invite missing badge';end if;
 perform public.donut_social('join',data);
 perform public.donut_social('messages',data);
 if public.donut_social('state')->'rooms'->0->>'unread' is distinct from 'false' then raise exception 'Read badge stuck';end if;
 b:=(public.donut_social('messages',data)->1->>'id')::uuid;
 perform public.donut_social('react',data||jsonb_build_object('id',b,'emoji','👍'));
 perform public.donut_social('send',data||jsonb_build_object('replyTo',b,'body','Received'));
 if not exists(select from jsonb_array_elements(public.donut_social('messages',data)) m where m->'reply'->>'id'=b::text) then raise exception 'No group quote';end if;
 if public.donut_social('file',jsonb_build_object('id',file_id))->>'mime' is distinct from 'application/pdf' then raise exception 'Missing PDF'; end if;
 b:=(public.donut_social('voice',data)->>'session')::uuid;
 perform public.donut_social('signal',data||jsonb_build_object('session',b,'to',a,'signal',jsonb_build_object('type','offer','sdp','test')));
 perform set_config('request.jwt.claim.sub',ids[1]::text,true);
 if public.donut_social('pulse',data||jsonb_build_object('session',a))->0->'signal'->>'sdp' is distinct from 'test' then raise exception 'Offer failed'; end if;
 if public.donut_social('state')->'rooms'->0->>'unread' is distinct from 'true' then raise exception 'Party message missing badge';end if;
 if public.donut_social('messages',data)->1->'reactions'->0->>'mine' is distinct from 'false' then raise exception 'Group reaction missing';end if;
 if public.donut_social('pulse',data||jsonb_build_object('session',a,'relay',true))->0->>'relay' is distinct from public.donut_voice_pair(b,a) then raise exception 'Invalid relay credential';end if;
 perform public.donut_social('remove',data||jsonb_build_object('peer',ids[2]));
 perform set_config('request.jwt.claim.sub',ids[2]::text,true);
 begin
  perform public.donut_social('file',jsonb_build_object('id',file_id));
  raise exception 'Removed user read file';
 exception when others then if sqlerrm<>'Attachment unavailable' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',ids[1]::text,true);
 perform public.donut_social('leave',data);
 if exists(select 1 from public.donut_chat_files where id=file_id) then raise exception 'Orphaned attachment'; end if;
 perform set_config('test.user',ids[1]::text,true);
end;
$$;
set local role authenticated;
do $$
begin
 perform set_config('request.jwt.claim.sub',current_setting('test.user'),true);
 if public.donut_social('state')->>'me' is distinct from current_setting('test.user') then raise exception 'Authenticated API failed'; end if;
end;
$$;
rollback;
