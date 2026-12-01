import { daysBetween } from './gigs';
import type { Gig } from './schemas/gig';
import type { Performance } from './schemas/performance';
import type { Song } from './schemas/song';

/**
 * What the band's history says about each song (#29): pure functions over the performances
 * recorded when gigs are marked as played (#27).
 */
export interface SongStats {
  timesPlayed: number;
  /** Dates played, `YYYY-MM-DD`, oldest first, one per performance. */
  dates: string[];
  firstPlayed: string;
  lastPlayed: string;
  /** Average position within its set, from 1. */
  averagePosition: number;
  /** Times it opened a set, and closed one. */
  openers: number;
  closers: number;
  /** Times played at each venue, by venue ID. */
  byVenue: Map<string, number>;
}

type PerformanceLike = Pick<
  Performance,
  'gigId' | 'songId' | 'playedAt' | 'setName' | 'positionInSet' | 'deletedAt'
>;
type GigLike = Pick<Gig, 'id' | 'venueId'>;

/** Statistics for every song that has been played, by song ID. Deleted performances don't count. */
export function songStatistics(
  performances: readonly PerformanceLike[],
  gigs: readonly GigLike[],
): Map<string, SongStats> {
  const live = performances.filter((p) => !p.deletedAt);
  const venueOf = new Map(gigs.map((gig) => [gig.id, gig.venueId]));
  // The last position in each set, to tell closers.
  const setLength = new Map<string, number>();
  for (const p of live) {
    const set = `${p.gigId}\u0000${p.setName}`;
    setLength.set(set, Math.max(setLength.get(set) ?? 0, p.positionInSet));
  }

  const stats = new Map<string, SongStats>();
  for (const p of [...live].sort((a, b) => a.playedAt.localeCompare(b.playedAt))) {
    const s = stats.get(p.songId) ?? {
      timesPlayed: 0,
      dates: [],
      firstPlayed: p.playedAt,
      lastPlayed: p.playedAt,
      averagePosition: 0,
      openers: 0,
      closers: 0,
      byVenue: new Map<string, number>(),
    };
    s.averagePosition = (s.averagePosition * s.timesPlayed + p.positionInSet) / (s.timesPlayed + 1);
    s.timesPlayed += 1;
    s.dates.push(p.playedAt);
    s.lastPlayed = p.playedAt;
    if (p.positionInSet === 1) s.openers += 1;
    if (p.positionInSet === setLength.get(`${p.gigId}\u0000${p.setName}`) && p.positionInSet > 1) {
      s.closers += 1;
    }
    const venue = venueOf.get(p.gigId);
    if (venue) s.byVenue.set(venue, (s.byVenue.get(venue) ?? 0) + 1);
    stats.set(p.songId, s);
  }
  return stats;
}

/** Times played in the `days` up to and including `today`. */
export function timesPlayedWithin(
  stats: SongStats | undefined,
  today: string,
  days: number,
): number {
  if (!stats) return 0;
  return stats.dates.filter((date) => {
    const ago = daysBetween(date, today);
    return ago >= 0 && ago < days;
  }).length;
}

/** Days since the song was last played, or null if it never was. */
export function daysSinceLastPlayed(stats: SongStats | undefined, today: string): number | null {
  return stats ? daysBetween(stats.lastPlayed, today) : null;
}

/** Not played for this many days counts as "not played in a while" (#33). */
export const STALE_AFTER_DAYS = 90;

/**
 * When each song was last played, by song ID: at a gig marked as played, or on the date the band
 * set by hand for before the app (`lastPlayedOn`), whichever is later. Songs with neither are left
 * out, and so are deleted songs' dates.
 */
export function lastPlayedDates(
  stats: ReadonlyMap<string, SongStats>,
  songs: readonly Pick<Song, 'id' | 'lastPlayedOn' | 'deletedAt'>[],
): Map<string, string> {
  const dates = new Map([...stats].map(([id, s]) => [id, s.lastPlayed]));
  for (const song of songs) {
    if (song.deletedAt || !song.lastPlayedOn) continue;
    const atGigs = dates.get(song.id);
    if (!atGigs || song.lastPlayedOn > atGigs) dates.set(song.id, song.lastPlayedOn);
  }
  return dates;
}

/**
 * Songs played at the most recent earlier gig at the same venue, for "played here last time".
 * Empty when the gig has no venue or the band hasn't played there before.
 */
export function playedHereLastTime(
  gig: Pick<Gig, 'id' | 'venueId' | 'date'>,
  gigs: readonly Pick<Gig, 'id' | 'venueId' | 'date' | 'status' | 'deletedAt'>[],
  performances: readonly PerformanceLike[],
): Set<string> {
  if (!gig.venueId) return new Set();
  const previous = gigs
    .filter(
      (other) =>
        other.id !== gig.id &&
        !other.deletedAt &&
        other.status === 'played' &&
        other.venueId === gig.venueId &&
        other.date <= gig.date,
    )
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!previous) return new Set();
  return new Set(
    performances.filter((p) => p.gigId === previous.id && !p.deletedAt).map((p) => p.songId),
  );
}

/**
 * How to order songs by their history in the setlist builder. `to-review` puts first what's worth
 * rehearsing: songs never played, then ones not played in a while, oldest first, then the rest,
 * least played at gigs first.
 */
export type HistorySort = 'to-review' | 'most-played' | 'least-played' | 'longest-ago';

/**
 * Songs ordered by history. Never-played songs count as least played and longest ago. Ties keep
 * the order they came in (alphabetical, when the list is already sorted by title). `today`
 * (`YYYY-MM-DD`) says what "a while" counts from, for `to-review`. `lastPlayed`, from
 * `lastPlayedDates`, counts the dates set by hand for before the app in how long ago songs were
 * played; without it, only gigs count.
 */
export function sortByHistory<T extends { id: string }>(
  songs: readonly T[],
  stats: ReadonlyMap<string, SongStats>,
  sort: HistorySort,
  today?: string,
  lastPlayed?: ReadonlyMap<string, string>,
): T[] {
  const times = (song: T) => stats.get(song.id)?.timesPlayed ?? 0;
  // Never played sorts as the oldest.
  const last = (song: T) =>
    (lastPlayed ? lastPlayed.get(song.id) : stats.get(song.id)?.lastPlayed) ?? '';
  // Never played, then not played in a while, then the rest as they came.
  const review = (song: T) => {
    const date = last(song);
    if (!date) return 0;
    return today && daysBetween(date, today) >= STALE_AFTER_DAYS ? 1 : 2;
  };
  return [...songs].sort((a, b) => {
    if (sort === 'most-played') return times(b) - times(a);
    if (sort === 'least-played') return times(a) - times(b);
    if (sort === 'to-review') {
      const group = review(a) - review(b);
      if (group !== 0) return group;
      // Not played in a while: longest ago first. The rest: least played at gigs first.
      if (review(a) === 1) return last(a).localeCompare(last(b));
      return review(a) === 2 ? times(a) - times(b) : 0;
    }
    return last(a).localeCompare(last(b));
  });
}

/** One song's performances, most recent first, for its history timeline (#30). */
export function performancesOf<T extends PerformanceLike>(
  songId: string,
  performances: readonly T[],
): T[] {
  return performances
    .filter((p) => p.songId === songId && !p.deletedAt)
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt));
}

type PlayedGigLike = Pick<Gig, 'id' | 'date' | 'status' | 'deletedAt'>;

/** Gigs marked as played, leaving out deleted ones. */
export function playedGigs<T extends PlayedGigLike>(gigs: readonly T[]): T[] {
  return gigs.filter((gig) => gig.status === 'played' && !gig.deletedAt);
}

/**
 * How many played gigs there have been since each song was last played, for "not played in N
 * gigs" (#31). A song never played counts every played gig. Another gig on the day it was last
 * played doesn't count, since performances only know their date.
 */
export function gigsSinceLastPlayed(
  songIds: readonly string[],
  stats: ReadonlyMap<string, SongStats>,
  gigs: readonly PlayedGigLike[],
): Map<string, number> {
  const dates = playedGigs(gigs).map((gig) => gig.date);
  return new Map(
    songIds.map((id) => {
      const last = stats.get(id)?.lastPlayed ?? '';
      return [id, dates.filter((date) => date > last).length];
    }),
  );
}

/** Played gigs in each of the `months` calendar months up to and including today's, oldest first. */
export function gigsPerMonth(
  gigs: readonly PlayedGigLike[],
  today: string,
  months = 12,
): { month: string; gigs: number }[] {
  const counts = new Map<string, number>();
  for (const gig of playedGigs(gigs)) {
    const month = gig.date.slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  const [year, month] = today.split('-').map(Number);
  return Array.from({ length: months }, (_, i) => {
    // Months counted from year 0, so stepping back wraps the year.
    const index = year! * 12 + month! - 1 - (months - 1 - i);
    const key = `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
    return { month: key, gigs: counts.get(key) ?? 0 };
  });
}

/**
 * Originals against covers (#31): how many of each are in the repertoire (songs not archived) and
 * how many times each kind has been played.
 */
export function originalsAndCovers(
  songs: readonly Pick<Song, 'id' | 'isOriginal' | 'status' | 'deletedAt'>[],
  stats: ReadonlyMap<string, SongStats>,
): Record<'originals' | 'covers', { songs: number; plays: number }> {
  const result = { originals: { songs: 0, plays: 0 }, covers: { songs: 0, plays: 0 } };
  for (const song of songs) {
    if (song.deletedAt) continue;
    const kind = song.isOriginal ? result.originals : result.covers;
    if (song.status !== 'retired') kind.songs += 1;
    kind.plays += stats.get(song.id)?.timesPlayed ?? 0;
  }
  return result;
}
