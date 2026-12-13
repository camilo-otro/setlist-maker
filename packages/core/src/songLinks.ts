import type { SongLink, SongLinkKind } from './schemas/song';
import { readYoutubeId } from './youtube';

/** What each kind of link is called, in the order the app offers them. */
export const SONG_LINK_KINDS: Readonly<Record<SongLinkKind, string>> = {
  lyrics: 'Letra',
  chords: 'Acordes',
  video: 'Video',
  other: 'Otro',
};

/**
 * A link as typed or pasted, ready to save: trimmed, with `https://` added when there's no
 * scheme ("cifraclub.com/…" from a phone's address bar). Null when it isn't a web address.
 */
export function readLinkUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const url = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  // Read with a pattern rather than URL: core has no web platform types (it runs anywhere).
  const parts = /^(https?):\/\/([^/?#:@]+)(?::\d+)?(?:[/?#]\S*)?$/i.exec(url);
  if (!parts || !/^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u.test(parts[2]!)) return null;
  return url.length <= 2000 ? url : null;
}

/** The site a link is on, as people say it: `cifraclub.com`, not `https://www.cifraclub.com/…`. */
export function linkSite(url: string): string {
  const host = /^https?:\/\/([^/?#:@]+)/i.exec(url)?.[1] ?? url;
  return host.toLowerCase().replace(/^(?:www|m)\./, '');
}

// Sites bands use for each kind, to pick the kind for a pasted link. Anything else is "Otro",
// which the band can change.
const SITES: readonly [SongLinkKind, RegExp][] = [
  [
    'chords',
    /(?:^|\.)(?:cifraclub\.com(?:\.br)?|ultimate-guitar\.com|lacuerda\.net|acordesweb\.com|songsterr\.com|e-chords\.com|chordify\.net|cifras\.com\.br)$/,
  ],
  [
    'lyrics',
    /(?:^|\.)(?:genius\.com|musixmatch\.com|letras\.com|letras\.mus\.br|azlyrics\.com|lyrics\.com|letras\.com\.br)$/,
  ],
  ['video', /(?:^|\.)(?:youtube\.com|youtu\.be|vimeo\.com|tiktok\.com)$/],
];

/** The kind a link probably is, from its site: Cifra Club is chords, Genius lyrics, YouTube video. */
export function guessLinkKind(url: string): SongLinkKind | null {
  const site = linkSite(url);
  return SITES.find(([, pattern]) => pattern.test(site))?.[0] ?? null;
}

/**
 * Where to look for a song's link of each kind, so the band can pick the version it likes and
 * paste it back. A web search for lyrics and chords finds the sites people use in their language;
 * videos are searched on YouTube.
 */
export function linkSearchUrl(
  kind: SongLinkKind,
  song: { title: string; artist?: string | null },
): string {
  const words = [song.title, song.artist].filter(Boolean).join(' ').trim();
  if (kind === 'video') {
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(words)}`;
  }
  const extra = kind === 'lyrics' ? ' letra' : kind === 'chords' ? ' acordes' : '';
  return `https://www.google.com/search?q=${encodeURIComponent(words + extra)}`;
}

/** The YouTube video a link plays, if it's one, for playing it inside the app. */
export function linkYoutubeId(link: SongLink): string | null {
  return readYoutubeId(link.url);
}
