create table public.donut_ratings (
  voter uuid primary key,
  stars smallint not null check (stars between 1 and 5)
);
alter table public.donut_ratings enable row level security;
revoke all on public.donut_ratings from public, anon, authenticated;

-- Each client keeps a random voting key. Never return the keys or individual rows.
create function public.donut_rating(p_voter uuid, p_stars integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_voter is null then raise exception 'Missing voting key'; end if;
  if p_stars is not null then
    insert into public.donut_ratings values (p_voter, p_stars)
    on conflict (voter) do update set stars = excluded.stars;
  end if;
  return (select jsonb_build_object(
    'average', coalesce(round(avg(stars), 1), 0),
    'votes', count(*),
    'mine', coalesce(max(stars) filter (where voter = p_voter), 0)
  ) from public.donut_ratings);
end;
$$;
revoke all on function public.donut_rating(uuid, integer) from public;
grant execute on function public.donut_rating(uuid, integer) to anon, authenticated;
