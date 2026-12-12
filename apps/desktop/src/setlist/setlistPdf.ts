import { formatDate, type Gig, type Song } from '@setlist/core';
import type { BlockWithEntries } from './useGigSetlist';

/**
 * A gig's setlist as a PDF to print for the stage (#34): US Letter, one page per set, the band's
 * logo or name at the top and the set's song titles centred, with the details the band chose
 * (key, BPM) beside them. Titles are as large as the page allows: fewer songs and shorter lines
 * print larger. The layout is plain data worked out here, so it can be tested; `makeSetlistPdf`
 * draws it.
 */

/** US Letter in PDF points (1/72 inch). */
export const PAGE = { width: 612, height: 792, margin: 54 };

const BAND_SIZE = 30;
const SUBTITLE_SIZE = 11;
/** The logo's box: the page's width, and up to this tall (1.25 inches). */
const LOGO_HEIGHT = 90;
/** From the subtitle's baseline to the top of the songs. */
const SONGS_GAP = 34;
const LINE = 1.5;
const MAX_TITLE = 48;
const MIN_TITLE = 14;
/** The smallest a long title shrinks to on its own, to fit its line. */
const MIN_LONG_TITLE = 8;
/** Details print smaller than the title, after a gap. */
const DETAIL_SCALE = 0.45;
const DETAIL_GAP = 0.4;
/**
 * A page's titles share one size, unless the longest few would make it smaller than this share of
 * what the rest could have: then those shrink on their own instead.
 */
const KEEP_FOR_OUTLIERS = 0.8;
/** A title split in two keeps its lines closer than songs are to each other. */
const WRAP_LINE = 1.1;

/** Which details print beside each title. */
export interface PrintDetails {
  bpm: boolean;
  key: boolean;
}

export const DEFAULT_PRINT_DETAILS: PrintDetails = { bpm: true, key: false };

export interface PdfText {
  text: string;
  /** For centred text, its middle; otherwise its left edge. */
  x: number;
  /** The baseline, from the top of the page. */
  y: number;
  size: number;
  bold: boolean;
  muted: boolean;
  align: 'center' | 'left';
}

/** The band's logo on a page: its box, from the top-left corner. */
export interface PdfImage {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfPage {
  items: PdfText[];
  logo?: PdfImage;
}

/** Width of `text` at `size` points, in the regular or bold face. */
export type PdfMeasure = (text: string, size: number, bold: boolean) => number;

/** The largest size, down to `min`, at which `text` fits `width`. */
function sizeToFit(
  text: string,
  size: number,
  min: number,
  width: number,
  bold: boolean,
  measure: PdfMeasure,
) {
  const at = measure(text, size, bold);
  return at <= width ? size : Math.max(min, (size * width) / at);
}

/** A song as printed: its title and the details beside it ("Am · 120 bpm"), or none. */
interface PrintedSong {
  title: string;
  details: string;
}

/**
 * The largest size at which a song's line fits the page: its title centred, and its details after
 * it without passing the margin. Text widths grow with the size, so this is worked out at 1 pt.
 */
function largestFit(song: PrintedSong, width: number, measure: PdfMeasure): number {
  const title = measure(song.title, 1, true);
  if (!song.details) return width / title;
  const details = DETAIL_GAP + measure(song.details, DETAIL_SCALE, false);
  return width / 2 / (title / 2 + details);
}

/**
 * The size for a page's titles: as large as the page's height and the longest line allow, up to
 * `MAX_TITLE`. A few very long titles (one, or a fifth of the page) don't make the rest small:
 * they shrink on their own instead (see `KEEP_FOR_OUTLIERS`).
 */
function pageSize(fits: readonly number[], height: number, rows = fits.length): number {
  const cap = Math.min(MAX_TITLE, Math.max(MIN_TITLE, height / (rows * LINE)));
  const sorted = [...fits].sort((a, b) => a - b);
  const outliers = Math.min(fits.length - 1, Math.max(1, Math.floor(fits.length / 5)));
  const all = Math.min(cap, sorted[0]!);
  const mostly = Math.min(cap, sorted[outliers]!);
  return Math.max(MIN_TITLE, all >= mostly * KEEP_FOR_OUTLIERS ? all : mostly);
}

/** A title split in two at the space nearest its middle, or null for a single word. */
function splitTitle(title: string, measure: PdfMeasure): [string, string] | null {
  const half = measure(title, 1, true) / 2;
  let best: [string, string] | null = null;
  let bestOff = Infinity;
  for (const match of title.matchAll(/\s+/g)) {
    const off = Math.abs(measure(title.slice(0, match.index), 1, true) - half);
    if (off < bestOff) {
      bestOff = off;
      best = [title.slice(0, match.index), title.slice(match.index + match[0].length)];
    }
  }
  return best;
}

/** A song on a page: one line, or its title on two with the details after the second. */
interface PlacedSong {
  lines: PrintedSong[];
  size: number;
}

/** Rows of the page a song takes, in units of the gap between songs. */
const rowsOf = (song: PlacedSong) => 1 + ((song.lines.length - 1) * WRAP_LINE) / LINE;

/**
 * A song at a page's size: as it is if it fits, or close; a title that would shrink much more is
 * split onto two lines, if that lets it print larger.
 */
function placeSong(
  song: PrintedSong,
  fit: number,
  size: number,
  width: number,
  measure: PdfMeasure,
): PlacedSong {
  const alone = { lines: [song], size: Math.max(MIN_LONG_TITLE, Math.min(size, fit)) };
  if (fit >= size * KEEP_FOR_OUTLIERS) return alone;
  const halves = splitTitle(song.title, measure);
  if (!halves) return alone;
  const lines = [
    { title: halves[0], details: '' },
    { title: halves[1], details: song.details },
  ];
  const split = Math.min(...lines.map((line) => largestFit(line, width, measure)));
  return split > fit ? { lines, size: Math.max(MIN_LONG_TITLE, Math.min(size, split)) } : alone;
}

/**
 * A page's songs, at one size as large as fits (see `pageSize`), long titles split in two where
 * that helps. Splitting takes rows, so the size is worked out again until it settles; a split
 * that would push the page past what it holds at the smallest size isn't made.
 */
function placeSongs(
  songs: readonly PrintedSong[],
  width: number,
  height: number,
  measure: PdfMeasure,
): { size: number; placed: PlacedSong[] } {
  const fits = songs.map((song) => largestFit(song, width, measure));
  const single = (size: number) =>
    songs.map((song, index) => ({
      lines: [song],
      size: Math.max(MIN_LONG_TITLE, Math.min(size, fits[index]!)),
    }));
  let rows = songs.length;
  let size = pageSize(fits, height, rows);
  let placed = songs.map((song, index) => placeSong(song, fits[index]!, size, width, measure));
  for (let pass = 0; pass < 3; pass += 1) {
    const needed = placed.reduce((sum, song) => sum + rowsOf(song), 0);
    if (needed * MIN_TITLE * LINE > height) return { size, placed: single(size) };
    if (Math.abs(needed - rows) < 0.01) break;
    rows = needed;
    size = pageSize(fits, height, rows);
    placed = songs.map((song, index) => placeSong(song, fits[index]!, size, width, measure));
  }
  return { size, placed };
}

export function layoutSetlistPdf({
  bandName,
  gig,
  blocks,
  songsById,
  measure,
  details = DEFAULT_PRINT_DETAILS,
  logo,
}: {
  bandName: string;
  gig: Gig;
  blocks: readonly BlockWithEntries[];
  songsById: ReadonlyMap<string, Song>;
  measure: PdfMeasure;
  details?: PrintDetails;
  /** The band's logo, by its size in pixels: it prints instead of the band's name. */
  logo?: { width: number; height: number };
}): PdfPage[] {
  const width = PAGE.width - PAGE.margin * 2;
  const centre = PAGE.width / 2;
  const date = formatDate(gig.date);

  // The logo fills its box without stretching, centred; without one, the band's name.
  const logoBox = logo && {
    width: Math.min(width, (LOGO_HEIGHT * logo.width) / logo.height),
    height: Math.min(LOGO_HEIGHT, (width * logo.height) / logo.width),
  };
  const subtitleY = PAGE.margin + (logoBox ? logoBox.height : BAND_SIZE) + 22;
  const songsTop = subtitleY + SONGS_GAP;
  const songsHeight = PAGE.height - PAGE.margin - songsTop;
  /** Songs a page holds at the smallest size; a longer set goes on as many pages as it needs. */
  const songsPerPage = Math.floor(songsHeight / (MIN_TITLE * LINE));

  const header = (subtitle: string): PdfPage => ({
    items: [
      ...(logoBox
        ? []
        : [
            {
              text: bandName,
              x: centre,
              y: PAGE.margin + BAND_SIZE,
              size: sizeToFit(bandName, BAND_SIZE, 16, width, true, measure),
              bold: true,
              muted: false,
              align: 'center' as const,
            },
          ]),
      {
        text: subtitle,
        x: centre,
        y: subtitleY,
        size: sizeToFit(subtitle, SUBTITLE_SIZE, 7, width, false, measure),
        bold: false,
        muted: true,
        align: 'center',
      },
    ],
    ...(logoBox && { logo: { x: centre - logoBox.width / 2, y: PAGE.margin, ...logoBox } }),
  });

  // Each set's songs, leaving out deleted ones, with this gig's key and tempo where it has its
  // own; breaks and notes aren't printed.
  const sets = blocks
    .map(({ block, entries }) => ({
      name: block.name,
      songs: entries.flatMap((entry): PrintedSong[] => {
        const song = entry.kind === 'song' && entry.songId ? songsById.get(entry.songId) : null;
        if (!song || song.deletedAt) return [];
        const key = entry.keyOverride ?? song.key;
        const tempo = entry.tempoOverride ?? song.tempoBpm;
        return [
          {
            title: song.title,
            details: [details.key && key, details.bpm && tempo !== null && `${tempo} bpm`]
              .filter(Boolean)
              .join(' · '),
          },
        ];
      }),
    }))
    .filter((set) => set.songs.length > 0);

  if (sets.length === 0) {
    const page = header(`${gig.title} · ${date}`);
    page.items.push({
      text: 'Aún sin canciones',
      x: centre,
      y: songsTop + MAX_TITLE,
      size: 18,
      bold: false,
      muted: true,
      align: 'center',
    });
    return [page];
  }

  const pages: PdfPage[] = [];
  for (const set of sets) {
    for (let start = 0; start < set.songs.length; start += songsPerPage) {
      const songs = set.songs.slice(start, start + songsPerPage);
      const name = start === 0 ? set.name : `${set.name} (continuación)`;
      const page = header(`${name} · ${gig.title} · ${date}`);
      const { size, placed } = placeSongs(songs, width, songsHeight, measure);
      let top = songsTop;
      for (const song of placed) {
        song.lines.forEach((line, index) => {
          const y = top + 0.75 * size * LINE + index * song.size * WRAP_LINE;
          page.items.push({
            text: line.title,
            x: centre,
            y,
            size: song.size,
            bold: true,
            muted: false,
            align: 'center',
          });
          if (line.details) {
            // After the centred title, so the titles line up down the page.
            page.items.push({
              text: line.details,
              x: centre + measure(line.title, song.size, true) / 2 + DETAIL_GAP * song.size,
              y,
              size: song.size * DETAIL_SCALE,
              bold: false,
              muted: true,
              align: 'left',
            });
          }
        });
        top += size * LINE + (song.lines.length - 1) * song.size * WRAP_LINE;
      }
      pages.push(page);
    }
  }
  return pages;
}

/** The PDF itself. pdf-lib is loaded only when someone prints. */
export async function makeSetlistPdf({
  logo: logoUrl,
  ...input
}: Omit<Parameters<typeof layoutSetlistPdf>[0], 'measure' | 'logo'> & {
  /** The band's logo, as stored: a PNG or JPEG data URL. */
  logo?: string | null;
}): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  // A logo that won't load leaves the band's name in its place rather than failing the PDF.
  const logo = logoUrl
    ? await (
        logoUrl.startsWith('data:image/png') ? doc.embedPng(logoUrl) : doc.embedJpg(logoUrl)
      ).catch(() => null)
    : null;

  // The built-in fonts cover Western European letters (á, ñ, ü…); anything else (emoji, other
  // scripts) is left out rather than failing the whole PDF.
  const covered = new Set(regular.getCharacterSet());
  const clean = (text: string) =>
    [...text]
      .filter((ch) => covered.has(ch.codePointAt(0)!))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  const cleanSongs = new Map(
    [...input.songsById].map(([id, song]) => [id, { ...song, title: clean(song.title) || '?' }]),
  );
  const pages = layoutSetlistPdf({
    ...input,
    bandName: clean(input.bandName) || 'Setlist',
    gig: { ...input.gig, title: clean(input.gig.title) },
    blocks: input.blocks.map(({ block, entries }) => ({
      block: { ...block, name: clean(block.name) },
      entries,
    })),
    songsById: cleanSongs,
    measure: (text, size, isBold) => (isBold ? bold : regular).widthOfTextAtSize(text, size),
    logo: logo ? { width: logo.width, height: logo.height } : undefined,
  });

  for (const { items, logo: box } of pages) {
    const page = doc.addPage([PAGE.width, PAGE.height]);
    if (logo && box) {
      page.drawImage(logo, {
        x: box.x,
        y: PAGE.height - box.y - box.height,
        width: box.width,
        height: box.height,
      });
    }
    for (const item of items) {
      const font = item.bold ? bold : regular;
      const textWidth = font.widthOfTextAtSize(item.text, item.size);
      page.drawText(item.text, {
        x: item.align === 'center' ? item.x - textWidth / 2 : item.x,
        y: PAGE.height - item.y,
        size: item.size,
        font,
        color: item.muted ? rgb(0.37, 0.37, 0.41) : rgb(0, 0, 0),
      });
    }
  }
  doc.setTitle(`Setlist de ${clean(input.gig.title)}`);
  doc.setCreator('Setlist Maker');
  return doc.save();
}

/** A file name for the PDF: the gig's title and date, like the picture's. */
export function pdfFileName(gig: Pick<Gig, 'title' | 'date'>, rehearsal = false): string {
  const slug = gig.title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return `${slug || 'setlist'}${rehearsal ? '-ensayo' : ''}-${gig.date}.pdf`;
}
