-- Extend the current attachment detector without replacing newer call logic.
do $migration$
declare
  source_sql text := pg_get_functiondef('public.donut_social(text,jsonb)'::regprocedure);
  marker constant text := 'mime_type:=case';
begin
  if position('audio/webm' in source_sql)>0 then return; end if;
  if position(marker in source_sql)=0 then
    raise exception 'Review changed donut_social attachment handling';
  end if;
  execute replace(source_sql,marker,marker || $audio$
      when substring(raw_file from 1 for 4)=decode('1a45dfa3','hex')
       and position(convert_to('webm','UTF8') in substring(raw_file from 1 for 128))>0
       and position(convert_to('A_OPUS','UTF8') in substring(raw_file from 1 for 4096))>0
       and position(convert_to('OpusHead','UTF8') in substring(raw_file from 1 for 4096))>0
      then 'audio/webm'
  $audio$);
end;
$migration$;
