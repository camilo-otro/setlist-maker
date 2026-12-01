-- A setlist song flagged to rehearse first: songs only, and it syncs.
-- Run with: pnpm exec supabase test db
begin;
select plan(6);

\set alice '\'a0000000-0000-4000-8000-000000000001\''
\set band  '\'01900000-0000-7000-8000-00000000000a\''
\set block '\'01900000-0000-7000-8000-000000000081\''
\set song  '\'01900000-0000-7000-8000-000000000091\''
\set entry '\'01900000-0000-7000-8000-0000000000e1\''

create function pg_temp.act_as(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

create function pg_temp.push(op uuid, version int, fields jsonb) returns text language sql as $$
  select r ->> 'status' from jsonb_array_elements(public.sync_push(jsonb_build_array(jsonb_build_object(
    'id', op, 'table', 'set_entries', 'row_id', '01900000-0000-7000-8000-0000000000e1',
    'band_id', '01900000-0000-7000-8000-00000000000a',
    'fields', jsonb_build_object('updated_at', now(), 'version', version) || fields)), 1)) r
$$;

select pg_temp.act_as(:alice);
select public.create_band(:band, 'The Alphas', now(), '01900000-0000-7000-8000-0000000000a1', 'Alice');
insert into public.setlists (id, band_id, created_at, updated_at, version, name, is_template)
values ('01900000-0000-7000-8000-000000000071', :band, now(), now(), 1, 'Friday', false);
insert into public.set_blocks (id, band_id, created_at, updated_at, version, setlist_id, name, position)
values (:block, :band, now(), now(), 1, '01900000-0000-7000-8000-000000000071', 'Set 1', 'a0');
insert into public.songs (id, band_id, created_at, updated_at, version, title, is_original, tags, status)
values (:song, :band, now(), now(), 1, 'Basurita', false, '{}', 'active');
insert into public.set_entries (id, band_id, created_at, updated_at, version, set_block_id,
  position, kind, song_id, segue_to_next)
values (:entry, :band, now(), now(), 1, :block, 'a0', 'song', :song, false);

select is((select rehearse_first from public.set_entries where id = :entry), false,
  'Songs start without the flag');

-- Each check reads in its own statement, which sees the push's change.
select is(pg_temp.push('01900000-0000-7000-8000-000000000a01', 2,
  jsonb_build_object('rehearse_first', true)), 'applied', 'A newer app flags a song');
select is((select rehearse_first from public.set_entries where id = :entry), true, 'and it sticks');

-- Installed apps that don't know the field still push entries, and leave it alone.
select is(pg_temp.push('01900000-0000-7000-8000-000000000a02', 3,
  jsonb_build_object('segue_to_next', true)), 'applied', 'An older app''s change applies');
select is((select rehearse_first from public.set_entries where id = :entry), true,
  'and keeps the flag');

select throws_ok(
  $$insert into public.set_entries (id, band_id, created_at, updated_at, version, set_block_id,
      position, kind, label, segue_to_next, rehearse_first)
    values ('01900000-0000-7000-8000-0000000000e2', '01900000-0000-7000-8000-00000000000a', now(),
      now(), 1, '01900000-0000-7000-8000-000000000081', 'a1', 'break', '15 min', false, true)$$,
  '23514', null, 'Only songs can be flagged');

select * from finish();
rollback;
