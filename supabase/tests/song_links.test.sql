-- A song's links to lyrics, chords and videos: a checked list, and it syncs.
-- Run with: pnpm exec supabase test db
begin;
select plan(10);

\set alice '\'a0000000-0000-4000-8000-000000000001\''
\set band  '\'01900000-0000-7000-8000-00000000000a\''
\set song  '\'01900000-0000-7000-8000-000000000091\''

create function pg_temp.act_as(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

select pg_temp.act_as(:alice);
select public.create_band(:band, 'The Alphas', now(), '01900000-0000-7000-8000-0000000000a1', 'Alice');

select lives_ok(
  $$insert into public.songs (id, band_id, created_at, updated_at, version, title, is_original, tags, status)
    values ('01900000-0000-7000-8000-000000000091', '01900000-0000-7000-8000-00000000000a', now(), now(), 1,
      'Basurita', false, '{}', 'active')$$,
  'A song can be added without links');
select is((select links from public.songs where id = :song), '[]'::jsonb, 'and has none');

select lives_ok(
  $$update public.songs set links = '[{"kind": "chords", "url": "https://www.cifraclub.com/la-gusana-ciega/basurita/"},
                                      {"kind": "video", "url": "https://youtu.be/dQw4w9WgXcQ"}]'
    where id = '01900000-0000-7000-8000-000000000091'$$,
  'A song can have links');
select throws_ok(
  $$update public.songs set links = '[{"kind": "lyrics", "url": "javascript:alert(1)"}]'
    where id = '01900000-0000-7000-8000-000000000091'$$,
  '23514', null, 'Links are web addresses');
select throws_ok(
  $$update public.songs set links = '[{"kind": "sheet", "url": "https://example.com"}]'
    where id = '01900000-0000-7000-8000-000000000091'$$,
  '23514', null, 'Links have a known kind');
select throws_ok(
  $$update public.songs set links = '{"kind": "video", "url": "https://example.com"}'
    where id = '01900000-0000-7000-8000-000000000091'$$,
  '23514', null, 'Links are a list');
select throws_ok(
  $$update public.songs set links = (select jsonb_agg(jsonb_build_object('kind', 'other', 'url', 'https://example.com/' || i))
                                     from generate_series(1, 21) i)
    where id = '01900000-0000-7000-8000-000000000091'$$,
  '23514', null, 'A song has up to 20 links');

-- Installed apps that don't know the field still push songs, and leave it alone. Each check
-- reads in its own statement, which sees the push's change.
select is(
  (select r ->> 'status' from jsonb_array_elements(public.sync_push(jsonb_build_array(jsonb_build_object(
     'id', '01900000-0000-7000-8000-000000000a99', 'table', 'songs',
     'row_id', :song, 'band_id', :band,
     'fields', jsonb_build_object('updated_at', now(), 'version', 2, 'tempo_bpm', 120))), 1)) r),
  'applied', 'An older app''s change applies');
select is(jsonb_array_length((select links from public.songs where id = :song)), 2,
  'and keeps the links');

-- Newer apps push them like any other field.
select is(
  (select r ->> 'status' from jsonb_array_elements(public.sync_push(jsonb_build_array(jsonb_build_object(
     'id', '01900000-0000-7000-8000-000000000a98', 'table', 'songs',
     'row_id', :song, 'band_id', :band,
     'fields', jsonb_build_object('updated_at', now(), 'version', 3,
       'links', '[{"kind": "lyrics", "url": "https://genius.com/basurita"}]'::jsonb))), 1)) r),
  'applied', 'A newer app pushes the links');

select * from finish();
rollback;
