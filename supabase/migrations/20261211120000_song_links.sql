-- Links the band picked for rehearsing a song: its lyrics, chords or tabs, and reference videos.
-- A JSON list of {"kind": "lyrics" | "chords" | "video" | "other", "url": "https://…"}. Only
-- links: the app doesn't copy lyrics or tabs, which belong to their authors.
--
-- An empty list by default, so installed apps that don't know the field keep syncing: their new
-- songs have no links, and their changes never send them.

/*
 * Whether a song's links are a list the apps can read: at most 20, each with a known kind and a
 * web address of up to 2000 characters. Checked here too, since one bad row pushed by a modified
 * client would otherwise stop every other member's app from reading the band's songs.
 */
create function public.song_links_valid(links jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  link jsonb;
begin
  if jsonb_typeof(links) is distinct from 'array' or jsonb_array_length(links) > 20 then
    return false;
  end if;
  for link in select value from jsonb_array_elements(links)
  loop
    if jsonb_typeof(link) is distinct from 'object'
       or jsonb_typeof(link -> 'kind') is distinct from 'string'
       or (link ->> 'kind') not in ('lyrics', 'chords', 'video', 'other')
       or jsonb_typeof(link -> 'url') is distinct from 'string'
       or (link ->> 'url') !~* '^https?://[^\s/?#]+\.[^\s]*$'
       or length(link ->> 'url') > 2000
    then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

alter table public.songs
  add column links jsonb not null default '[]'
    constraint songs_links_valid check (public.song_links_valid(links));
