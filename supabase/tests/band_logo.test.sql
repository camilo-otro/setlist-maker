-- A band's logo: a checked PNG or JPEG that owners set, members read, and that syncs.
-- Run with: pnpm exec supabase test db
begin;
select plan(9);

\set alice '\'a0000000-0000-4000-8000-000000000001\''
\set bob   '\'b0000000-0000-4000-8000-000000000002\''
\set band  '\'01900000-0000-7000-8000-00000000000a\''

create function pg_temp.act_as(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- Alice owns the band; Bob is an editor in it.
select pg_temp.act_as(:alice);
select public.create_band(:band, 'The Alphas', now(), '01900000-0000-7000-8000-0000000000a1', 'Alice');
reset role;
insert into public.band_members (id, band_id, created_at, updated_at, version, user_id, display_name, role)
  values ('01900000-0000-7000-8000-0000000000b1', :band, now(), now(), 1, :bob, 'Bob', 'editor');

select pg_temp.act_as(:alice);
select is((select logo from public.bands where id = :band), null, 'A band starts without a logo');

select lives_ok(
  $$update public.bands set logo = 'data:image/png;base64,iVBORw0KGgo='
    where id = '01900000-0000-7000-8000-00000000000a'$$,
  'An owner sets a PNG logo');
select lives_ok(
  $$update public.bands set logo = 'data:image/jpeg;base64,/9j/4AAQ'
    where id = '01900000-0000-7000-8000-00000000000a'$$,
  'or a JPEG one');
select throws_ok(
  $$update public.bands set logo = 'data:image/svg+xml;base64,PHN2Zz4='
    where id = '01900000-0000-7000-8000-00000000000a'$$,
  '23514', null, 'Other image types are refused');
select throws_ok(
  $$update public.bands set logo = 'https://example.com/logo.png'
    where id = '01900000-0000-7000-8000-00000000000a'$$,
  '23514', null, 'A logo is the image itself, not a link to one');
select throws_ok(
  format($$update public.bands set logo = 'data:image/png;base64,%s'
    where id = '01900000-0000-7000-8000-00000000000a'$$, repeat('A', 400000)),
  '23514', null, 'Logos are at most 400,000 characters');

-- Editors read it, and can't change it.
select pg_temp.act_as(:bob);
select is((select logo from public.bands where id = :band), 'data:image/jpeg;base64,/9j/4AAQ',
  'Members see the logo');
update public.bands set logo = null where id = :band;
select pg_temp.act_as(:alice);
select is((select logo from public.bands where id = :band), 'data:image/jpeg;base64,/9j/4AAQ',
  'Editors can''t change it');

-- Owners push it like any other field.
select is(
  (select r ->> 'status' from jsonb_array_elements(public.sync_push(jsonb_build_array(jsonb_build_object(
     'id', '01900000-0000-7000-8000-000000000a98', 'table', 'bands',
     'row_id', :band, 'band_id', :band,
     'fields', jsonb_build_object('updated_at', now(), 'logo', null))), 1)) r),
  'applied', 'An owner''s app removes it by pushing');

select * from finish();
rollback;
