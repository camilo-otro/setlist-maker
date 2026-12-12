-- A band's logo, for the top of printed setlists: a PNG or JPEG as a data URL. The apps shrink
-- an image before saving it, so it syncs with the band row and works offline like the rest of
-- the band's data. Owners change it, as they change the name ("Owners can rename"); every member
-- reads it.
--
-- Null by default, so installed apps that don't know the field keep syncing: their bands have no
-- logo, and their changes never send one.
alter table public.bands
  add column logo text
    constraint bands_logo_valid check (
      length(logo) <= 400000
      and logo ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$'
    );
