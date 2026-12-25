-- Enable Donut Games and Donut Watch signed-in user tracking in Donut Admin.
-- Safe and idempotent: run in Supabase Dashboard -> SQL Editor.

alter table public.user_app_activity
    drop constraint if exists user_app_activity_product_check,
    add constraint user_app_activity_product_check check
    (product in ('convert', 'island', 'boost', 'ad-blocker', 'attendance', 'launcher', 'games', 'watch'));

do $migration$
declare
    target regprocedure;
    definition text;
    attendance_rule constant text := $rule$when 'attendance' then p_platform in ('web', 'mobile-web')$rule$;
    games_rule constant text := $rule$when 'games' then p_platform in ('web', 'mobile-web')$rule$;
    watch_rule constant text := $rule$when 'watch' then p_platform in ('web', 'mobile-web')$rule$;
    patch text := '';
begin
    foreach target in array array[
        'public.record_donut_analytics(text,text,text,text,uuid)'::regprocedure,
        'public.record_user_app_activity(text,text,text,text)'::regprocedure
    ] loop
        definition := pg_get_functiondef(target);
        patch := attendance_rule;
        if strpos(definition, games_rule) = 0 then
            patch := patch || chr(10) || '            ' || games_rule;
        end if;
        if strpos(definition, watch_rule) = 0 then
            patch := patch || chr(10) || '            ' || watch_rule;
        end if;
        if patch <> attendance_rule then
            if strpos(definition, attendance_rule) = 0 then
                raise exception 'Review platform rules in % before applying this migration', target;
            end if;
            execute replace(definition, attendance_rule, patch);
        end if;
    end loop;
end
$migration$;

-- Backfill signed-in users who already synced Donut Watch or Donut Games data in user_metadata.donut_sync.
insert into public.user_app_activity (
    user_id, product, platform, active_sessions, download_clicks, last_version, first_seen_at, last_seen_at, tracking_mode
)
select
    u.id,
    'watch',
    'web',
    1,
    0,
    '1.0',
    coalesce(u.last_sign_in_at, u.created_at, now()),
    coalesce(u.last_sign_in_at, u.updated_at, now()),
    'live'
from auth.users u
where (
    jsonb_typeof(u.raw_user_meta_data->'donut_sync'->'watchContinueWatching') = 'array'
    and jsonb_array_length(u.raw_user_meta_data->'donut_sync'->'watchContinueWatching') > 0
) or (
    jsonb_typeof(u.raw_user_meta_data->'donut_sync'->'watchWatchlist') = 'array'
    and jsonb_array_length(u.raw_user_meta_data->'donut_sync'->'watchWatchlist') > 0
)
on conflict (user_id, product, platform) do nothing;

insert into public.user_app_activity (
    user_id, product, platform, active_sessions, download_clicks, last_version, first_seen_at, last_seen_at, tracking_mode
)
select
    u.id,
    'games',
    'web',
    1,
    0,
    '1.0',
    coalesce(u.last_sign_in_at, u.created_at, now()),
    coalesce(u.last_sign_in_at, u.updated_at, now()),
    'live'
from auth.users u
where (
    jsonb_typeof(u.raw_user_meta_data->'donut_sync'->'gamesRecent') = 'array'
    and jsonb_array_length(u.raw_user_meta_data->'donut_sync'->'gamesRecent') > 0
) or (
    jsonb_typeof(u.raw_user_meta_data->'donut_sync'->'gamesSaved') = 'array'
    and jsonb_array_length(u.raw_user_meta_data->'donut_sync'->'gamesSaved') > 0
)
on conflict (user_id, product, platform) do nothing;
