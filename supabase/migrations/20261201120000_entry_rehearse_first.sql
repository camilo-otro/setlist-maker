-- A setlist song flagged to the top of the gig's rehearsal order, for songs that need the most
-- practice. It belongs to this gig's setlist only: the next gig starts without flags.
--
-- False by default, so installed apps that don't know the field keep syncing: their entries
-- aren't flagged, and their changes never send it.
alter table public.set_entries
  add column rehearse_first boolean not null default false,
  add constraint set_entries_rehearse_first_only_songs check (kind = 'song' or not rehearse_first);
