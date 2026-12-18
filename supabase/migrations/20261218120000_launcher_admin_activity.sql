-- Keep existing validation, rate limits, grants and account tracking intact.
alter table public.user_app_activity
    drop constraint user_app_activity_product_check,
    add constraint user_app_activity_product_check check
    (product in ('convert', 'island', 'boost', 'ad-blocker', 'attendance', 'launcher'));

do $migration$
declare
    target regprocedure;
    definition text;
    platform_rule constant text := $rule$when 'island' then p_platform in ('windows', 'macos')$rule$;
    launcher_rule constant text := $rule$when 'launcher' then p_platform in ('windows', 'macos')$rule$;
begin
    foreach target in array array[
        'public.record_donut_analytics(text,text,text,text,uuid)'::regprocedure,
        'public.record_user_app_activity(text,text,text,text)'::regprocedure
    ] loop
        definition := pg_get_functiondef(target);
        if strpos(definition, launcher_rule) > 0 then continue; end if;
        if strpos(definition, platform_rule) = 0 then
            raise exception 'Review platform rules in % before applying this migration', target;
        end if;
        execute replace(definition, platform_rule, platform_rule || chr(10) || '            ' || launcher_rule);
    end loop;
end
$migration$;
