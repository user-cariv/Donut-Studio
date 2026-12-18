-- Cross-platform Donut Friends & Direct Messaging across Windows, macOS, and Donut Studio accounts.

create table if not exists public.donut_profiles (
    user_id uuid primary key references auth.users (id) on delete cascade,
    email_lower text not null default '',
    username text not null default '',
    display_name text not null default '',
    platform text not null default 'windows' check (platform in ('windows', 'macos', 'web')),
    current_game text not null default '',
    is_online boolean not null default true,
    last_seen timestamptz not null default now()
);

create index if not exists donut_profiles_email_lower_idx on public.donut_profiles (email_lower);
create index if not exists donut_profiles_username_lower_idx on public.donut_profiles (lower(username));

create table if not exists public.donut_friendships (
    id uuid primary key default gen_random_uuid(),
    requester_id uuid not null references auth.users (id) on delete cascade,
    addressee_id uuid not null references auth.users (id) on delete cascade,
    status text not null default 'pending' check (status in ('pending', 'accepted')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint donut_friendships_distinct_users check (requester_id <> addressee_id),
    constraint donut_friendships_unique_pair unique (requester_id, addressee_id)
);

create index if not exists donut_friendships_requester_idx on public.donut_friendships (requester_id, status);
create index if not exists donut_friendships_addressee_idx on public.donut_friendships (addressee_id, status);

create table if not exists public.donut_friend_messages (
    id uuid primary key default gen_random_uuid(),
    sender_id uuid not null references auth.users (id) on delete cascade,
    recipient_id uuid not null references auth.users (id) on delete cascade,
    body text not null check (char_length(btrim(body)) between 1 and 1000),
    created_at timestamptz not null default now(),
    read_at timestamptz
);

create index if not exists donut_friend_messages_pair_idx
    on public.donut_friend_messages (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at desc);
create index if not exists donut_friend_messages_unread_idx
    on public.donut_friend_messages (recipient_id, sender_id) where read_at is null;

alter table public.donut_profiles enable row level security;
alter table public.donut_friendships enable row level security;
alter table public.donut_friend_messages enable row level security;

revoke all on public.donut_profiles from public, anon, authenticated;
revoke all on public.donut_friendships from public, anon, authenticated;
revoke all on public.donut_friend_messages from public, anon, authenticated;


grant select, update(status, updated_at), delete on public.donut_friendships to authenticated;
grant select, insert(sender_id, recipient_id, body) on public.donut_friend_messages to authenticated;

drop policy if exists donut_profiles_select_visible on public.donut_profiles;
create policy donut_profiles_select_visible on public.donut_profiles
    for select to authenticated
    using (
        (select auth.uid()) = user_id
        or exists (
            select 1 from public.donut_friendships f
            where f.status = 'accepted'
              and (
                (f.requester_id = (select auth.uid()) and f.addressee_id = user_id)
                or (f.addressee_id = (select auth.uid()) and f.requester_id = user_id)
              )
        )
    );

drop policy if exists donut_profiles_write_own on public.donut_profiles;
create policy donut_profiles_write_own on public.donut_profiles
    for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

drop policy if exists donut_friendships_own on public.donut_friendships;
create policy donut_friendships_own on public.donut_friendships
    for select to authenticated using ((select auth.uid()) in (requester_id, addressee_id));
drop policy if exists donut_friendships_remove on public.donut_friendships;
create policy donut_friendships_remove on public.donut_friendships
    for delete to authenticated using ((select auth.uid()) in (requester_id, addressee_id));
drop policy if exists donut_friendships_accept on public.donut_friendships;
create policy donut_friendships_accept on public.donut_friendships
    for update to authenticated using ((select auth.uid()) = addressee_id and status = 'pending')
    with check ((select auth.uid()) = addressee_id and status = 'accepted');

drop policy if exists donut_friend_messages_read_own on public.donut_friend_messages;
create policy donut_friend_messages_read_own on public.donut_friend_messages
    for select to authenticated
    using ((select auth.uid()) in (sender_id, recipient_id));

drop policy if exists donut_friend_messages_send_friend on public.donut_friend_messages;
create policy donut_friend_messages_send_friend on public.donut_friend_messages
    for insert to authenticated
    with check (
        (select auth.uid()) = sender_id
        and exists (
            select 1 from public.donut_friendships f
            where f.status = 'accepted'
              and (
                (f.requester_id = sender_id and f.addressee_id = recipient_id)
                or (f.addressee_id = sender_id and f.requester_id = recipient_id)
              )
        )
    );

drop policy if exists donut_friend_messages_mark_read on public.donut_friend_messages;
create policy donut_friend_messages_mark_read on public.donut_friend_messages
    for update to authenticated
    using ((select auth.uid()) = recipient_id)
    with check ((select auth.uid()) = recipient_id);

create or replace function public.upsert_donut_presence(
    p_username text default '',
    p_display_name text default '',
    p_platform text default 'windows',
    p_current_game text default '',
    p_is_online boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_email text := '';
    v_meta jsonb := '{}'::jsonb;
    v_platform text;
    v_username text;
    v_display text;
begin
    if v_uid is null then
        raise exception 'Not authenticated';
    end if;

    select lower(coalesce(email, '')), coalesce(raw_user_meta_data, '{}'::jsonb)
      into v_email, v_meta
      from auth.users
     where id = v_uid;

    v_platform := case when p_platform in ('windows', 'macos', 'web') then p_platform else 'windows' end;
    v_username := left(btrim(coalesce(nullif(p_username, ''), nullif(v_meta->>'username', ''), split_part(v_email, '@', 1))), 48);
    v_display := left(btrim(coalesce(nullif(p_display_name, ''), nullif(v_meta->>'full_name', ''), nullif(v_meta->>'name', ''), v_username, 'Donut Player')), 80);

    insert into public.donut_profiles (user_id, email_lower, username, display_name, platform, current_game, is_online, last_seen)
    values (v_uid, v_email, v_username, v_display, v_platform, left(btrim(coalesce(p_current_game, '')), 120), coalesce(p_is_online, true), now())
    on conflict (user_id) do update set
        email_lower = excluded.email_lower,
        username = case when excluded.username <> '' then excluded.username else public.donut_profiles.username end,
        display_name = case when excluded.display_name <> '' then excluded.display_name else public.donut_profiles.display_name end,
        platform = excluded.platform,
        current_game = excluded.current_game,
        is_online = excluded.is_online,
        last_seen = now();

    return jsonb_build_object(
        'userId', v_uid,
        'username', v_username,
        'displayName', v_display,
        'platform', v_platform,
        'currentGame', left(btrim(coalesce(p_current_game, '')), 120),
        'isOnline', coalesce(p_is_online, true)
    );
end;
$$;

create or replace function public.find_donut_user(p_query text)
returns table (
    user_id uuid,
    username text,
    display_name text,
    platform text,
    is_online boolean,
    current_game text
)
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_q text := lower(btrim(coalesce(p_query, '')));
begin
    if v_uid is null then
        raise exception 'Not authenticated';
    end if;
    if char_length(v_q) not between 2 and 320 then
        return;
    end if;

    return query
    select
        u.id as user_id,
        left(coalesce(nullif(p.username, ''), nullif(u.raw_user_meta_data->>'username', ''), split_part(lower(coalesce(u.email, '')), '@', 1)), 48) as username,
        left(coalesce(nullif(p.display_name, ''), nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), split_part(coalesce(u.email, ''), '@', 1)), 80) as display_name,
        coalesce(p.platform, 'web') as platform,
        false as is_online,
        ''::text as current_game
    from auth.users u
    left join public.donut_profiles p on p.user_id = u.id
    where u.id <> v_uid
      and (
        lower(coalesce(u.email, '')) = v_q
        or lower(coalesce(p.username, '')) = v_q
        or lower(coalesce(u.raw_user_meta_data->>'username', '')) = v_q
      )
    order by
        (lower(coalesce(u.email, '')) = v_q or lower(coalesce(p.username, '')) = v_q) desc,
        coalesce(p.last_seen, u.created_at) desc
    limit 8;
end;
$$;

create or replace function public.send_donut_friend_request(p_target_query text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_q text := lower(btrim(coalesce(p_target_query, '')));
    v_target uuid;
    v_existing public.donut_friendships%rowtype;
begin
    if v_uid is null then
        raise exception 'Not authenticated';
    end if;
    if char_length(v_q) not between 2 and 320 then
        raise exception 'Enter a Donut username or email.';
    end if;

    select u.id into v_target
    from auth.users u
    left join public.donut_profiles p on p.user_id = u.id
    where u.id <> v_uid
      and (
        u.id::text = v_q
        or lower(coalesce(u.email, '')) = v_q
        or lower(coalesce(p.username, '')) = v_q
        or lower(coalesce(u.raw_user_meta_data->>'username', '')) = v_q
      )
    order by (u.id::text = v_q) desc, (lower(u.email) = v_q) desc nulls last, u.id
    limit 1;

    if v_target is null then
        raise exception 'No Donut Studio account found for "%".', p_target_query;
    end if;

    -- Serialize simultaneous and reciprocal requests for the same pair.
    perform pg_advisory_xact_lock(hashtextextended(least(v_uid, v_target)::text || greatest(v_uid, v_target)::text, 0));
    select * into v_existing
    from public.donut_friendships
    where (requester_id = v_uid and addressee_id = v_target)
       or (requester_id = v_target and addressee_id = v_uid)
    limit 1 for update;

    if found then
        if v_existing.status = 'accepted' then
            return jsonb_build_object('status', 'already_friends', 'friendshipId', v_existing.id);
        end if;
        if v_existing.addressee_id = v_uid then
            update public.donut_friendships
               set status = 'accepted', updated_at = now()
             where id = v_existing.id;
            return jsonb_build_object('status', 'accepted', 'friendshipId', v_existing.id);
        end if;
        return jsonb_build_object('status', 'pending', 'friendshipId', v_existing.id);
    end if;

    insert into public.donut_friendships (requester_id, addressee_id, status)
    values (v_uid, v_target, 'pending')
    returning * into v_existing;

    return jsonb_build_object('status', 'pending', 'friendshipId', v_existing.id);
end;
$$;

create or replace function public.get_donut_friends_bundle()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_friends jsonb := '[]'::jsonb;
    v_incoming jsonb := '[]'::jsonb;
    v_outgoing jsonb := '[]'::jsonb;
begin
    if v_uid is null then
        raise exception 'Not authenticated';
    end if;

    select coalesce(jsonb_agg(row_to_json(t) order by t."isOnline" desc, t."displayName" asc), '[]'::jsonb)
    into v_friends
    from (
        select
            f.id as "friendshipId",
            other_u.id as "userId",
            left(coalesce(nullif(op.username, ''), nullif(other_u.raw_user_meta_data->>'username', ''), split_part(lower(coalesce(other_u.email, '')), '@', 1)), 48) as "username",
            left(coalesce(nullif(op.display_name, ''), nullif(other_u.raw_user_meta_data->>'full_name', ''), nullif(other_u.raw_user_meta_data->>'name', ''), split_part(coalesce(other_u.email, ''), '@', 1)), 80) as "displayName",
            coalesce(op.platform, 'web') as "platform",
            coalesce(op.is_online and op.last_seen > now() - interval '3 minutes', false) as "isOnline",
            coalesce(op.current_game, '') as "currentGame",
            op.last_seen as "lastSeen",
            (
                select count(*)::int from public.donut_friend_messages m
                where m.sender_id = other_u.id and m.recipient_id = v_uid and m.read_at is null
            ) as "unreadCount",
            (
                select m.body from public.donut_friend_messages m
                where (m.sender_id = other_u.id and m.recipient_id = v_uid)
                   or (m.sender_id = v_uid and m.recipient_id = other_u.id)
                order by m.created_at desc
                limit 1
            ) as "lastMessage"
        from public.donut_friendships f
        join auth.users other_u on other_u.id = case when f.requester_id = v_uid then f.addressee_id else f.requester_id end
        left join public.donut_profiles op on op.user_id = other_u.id
        where f.status = 'accepted'
          and (f.requester_id = v_uid or f.addressee_id = v_uid)
    ) t;

    select coalesce(jsonb_agg(row_to_json(t) order by t.created_at desc), '[]'::jsonb)
    into v_incoming
    from (
        select
            f.id as "friendshipId",
            u.id as "userId",
            left(coalesce(nullif(p.username, ''), nullif(u.raw_user_meta_data->>'username', ''), split_part(lower(coalesce(u.email, '')), '@', 1)), 48) as "username",
            left(coalesce(nullif(p.display_name, ''), nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), split_part(coalesce(u.email, ''), '@', 1)), 80) as "displayName",
            coalesce(p.platform, 'web') as "platform",
            f.created_at
        from public.donut_friendships f
        join auth.users u on u.id = f.requester_id
        left join public.donut_profiles p on p.user_id = u.id
        where f.status = 'pending' and f.addressee_id = v_uid
    ) t;

    select coalesce(jsonb_agg(row_to_json(t) order by t.created_at desc), '[]'::jsonb)
    into v_outgoing
    from (
        select
            f.id as "friendshipId",
            u.id as "userId",
            left(coalesce(nullif(p.username, ''), nullif(u.raw_user_meta_data->>'username', ''), split_part(lower(coalesce(u.email, '')), '@', 1)), 48) as "username",
            left(coalesce(nullif(p.display_name, ''), nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), split_part(coalesce(u.email, ''), '@', 1)), 80) as "displayName",
            coalesce(p.platform, 'web') as "platform",
            f.created_at
        from public.donut_friendships f
        join auth.users u on u.id = f.addressee_id
        left join public.donut_profiles p on p.user_id = u.id
        where f.status = 'pending' and f.requester_id = v_uid
    ) t;

    return jsonb_build_object(
        'schemaReady', true,
        'friends', v_friends,
        'incoming', v_incoming,
        'outgoing', v_outgoing
    );
end;
$$;

create or replace function public.get_donut_friend_messages(p_friend_id uuid, p_limit integer default 60)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_rows jsonb := '[]'::jsonb;
begin
    if v_uid is null then
        raise exception 'Not authenticated';
    end if;

    if not exists (
        select 1 from public.donut_friendships f where f.status = 'accepted'
        and ((f.requester_id = v_uid and f.addressee_id = p_friend_id)
          or (f.addressee_id = v_uid and f.requester_id = p_friend_id))
    ) then
        return v_rows;
    end if;

    update public.donut_friend_messages
       set read_at = now()
     where recipient_id = v_uid
       and sender_id = p_friend_id
       and read_at is null;

    select coalesce(jsonb_agg(row_to_json(m) order by m."createdAt" asc), '[]'::jsonb)
    into v_rows
    from (
        select id, sender_id as "senderId", recipient_id as "recipientId", body, created_at as "createdAt"
        from public.donut_friend_messages
        where (sender_id = v_uid and recipient_id = p_friend_id)
           or (sender_id = p_friend_id and recipient_id = v_uid)
        order by created_at desc
        limit least(greatest(coalesce(p_limit, 60), 1), 150)
    ) m;

    return v_rows;
end;
$$;

revoke all on function public.upsert_donut_presence(text, text, text, text, boolean) from public, anon;
revoke all on function public.find_donut_user(text) from public, anon;
revoke all on function public.send_donut_friend_request(text) from public, anon;
revoke all on function public.get_donut_friends_bundle() from public, anon;
revoke all on function public.get_donut_friend_messages(uuid, integer) from public, anon;

grant execute on function public.upsert_donut_presence(text, text, text, text, boolean) to authenticated;
grant execute on function public.find_donut_user(text) to authenticated;
grant execute on function public.send_donut_friend_request(text) to authenticated;
grant execute on function public.get_donut_friends_bundle() to authenticated;
grant execute on function public.get_donut_friend_messages(uuid, integer) to authenticated;

do $$
begin
    alter publication supabase_realtime add table public.donut_friendships;
exception when duplicate_object then null;
end $$;

do $$
begin
    alter publication supabase_realtime add table public.donut_friend_messages;
exception when duplicate_object then null;
end $$;

do $$
begin
    alter publication supabase_realtime add table public.donut_profiles;
exception when duplicate_object then null;
end $$;
