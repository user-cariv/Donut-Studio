-- Public-read Supabase Storage bucket for Donut Watch self-hosted Comics & Manga chapters.
-- Folder layout:
--   watch-comics/<cmId>/manifest.json
--     { "chapters": [ { "num": 1, "title": "Chapter 1", "pages": ["ch-1/001.webp", "ch-1/002.webp"] } ] }
--   watch-comics/<cmId>/ch-1/001.webp
--
-- Uploads/updates/deletes are restricted to service_role (admin/CLI only).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'watch-comics',
  'watch-comics',
  true,
  15728640,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'application/json']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "watch_comics_public_read" on storage.objects;
create policy "watch_comics_public_read"
  on storage.objects
  for select
  to anon, authenticated, service_role
  using (bucket_id = 'watch-comics');

drop policy if exists "watch_comics_service_insert" on storage.objects;
create policy "watch_comics_service_insert"
  on storage.objects
  for insert
  to service_role
  with check (bucket_id = 'watch-comics');

drop policy if exists "watch_comics_service_update" on storage.objects;
create policy "watch_comics_service_update"
  on storage.objects
  for update
  to service_role
  using (bucket_id = 'watch-comics')
  with check (bucket_id = 'watch-comics');

drop policy if exists "watch_comics_service_delete" on storage.objects;
create policy "watch_comics_service_delete"
  on storage.objects
  for delete
  to service_role
  using (bucket_id = 'watch-comics');
