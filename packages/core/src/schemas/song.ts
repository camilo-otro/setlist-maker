import { z } from 'zod';
import { IsrcSchema, SpotifyIdSchema } from './catalog';
import {
  BandScopedSchema,
  DurationSecSchema,
  HttpsUrlSchema,
  IdSchema,
  LocalDateSchema,
  MusicalKeySchema,
  nullable,
  optionalText,
  TagsSchema,
  TempoBpmSchema,
  text,
} from './common';

export const SongStatusSchema = z.enum(['active', 'learning', 'retired']);

/** What a song's link is to: its lyrics, chords or tabs, a reference video, or anything else. */
export const SongLinkKindSchema = z.enum(['lyrics', 'chords', 'video', 'other']);

/** A web page or video the band picked for a song, to rehearse with. */
export const SongLinkSchema = z.object({
  kind: SongLinkKindSchema,
  url: z.url({ protocol: /^https?$/ }).max(2000),
});

/**
 * A song in the band's repertoire. Display fields are copied from the catalog when the song is
 * added, so it works offline and the band can edit them. Key and tempo are the band's own.
 */
export const SongSchema = BandScopedSchema.extend({
  catalogTrackId: nullable(IdSchema),
  spotifyId: nullable(SpotifyIdSchema),
  isrc: nullable(IsrcSchema),
  artworkUrl: nullable(HttpsUrlSchema),
  title: text(300),
  artist: optionalText(200),
  isOriginal: z.boolean().default(false),
  key: nullable(MusicalKeySchema),
  tempoBpm: nullable(TempoBpmSchema),
  durationSec: nullable(DurationSecSchema),
  tuning: optionalText(50),
  tags: TagsSchema.default([]),
  notes: optionalText(5000),
  status: SongStatusSchema.default('active'),
  /**
   * When the band last played it before recording gigs in the app, set by hand. Gigs marked as
   * played count on their own; whichever is later is the song's last time.
   */
  lastPlayedOn: nullable(LocalDateSchema),
  /**
   * Pages the band picked for rehearsing it: lyrics, chords or tabs, and reference videos. Only
   * links: the app doesn't copy lyrics or tabs, which belong to their authors.
   */
  links: z.array(SongLinkSchema).max(20).default([]),
});

export type SongStatus = z.infer<typeof SongStatusSchema>;
export type SongLinkKind = z.infer<typeof SongLinkKindSchema>;
export type SongLink = z.infer<typeof SongLinkSchema>;
export type Song = z.infer<typeof SongSchema>;
export type SongInput = z.input<typeof SongSchema>;
