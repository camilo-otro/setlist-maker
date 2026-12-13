import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { sampleGig } from './sampleGig';
import { layoutSetlistPdf, makeSetlistPdf, PAGE, pdfFileName, type PdfMeasure } from './setlistPdf';

/** Every character 0.55 of the size wide, so the layout doesn't depend on fonts. */
const measure: PdfMeasure = (text, size) => text.length * size * 0.55;

/** The sample gig's first set, with `count` songs, the first with a BPM, all in A minor. */
async function setOf(count: number, title = (i: number) => `Song ${i + 1}`) {
  const sample = await sampleGig();
  const [first] = sample.blocks;
  const song = sample.songsById.get(first!.entries[0]!.songId!)!;
  const songsById = new Map(sample.songsById);
  const entries = Array.from({ length: count }, (_, i) => {
    songsById.set(`s${i}`, {
      ...song,
      id: `s${i}`,
      title: title(i),
      key: 'Am',
      tempoBpm: i === 0 ? 128 : null,
    });
    return { ...first!.entries[0]!, id: `e${i}`, songId: `s${i}` };
  });
  return { ...sample, songsById, blocks: [{ block: first!.block, entries }] };
}

describe('layoutSetlistPdf', () => {
  it('puts each set on a page: the band name, then its song titles centred', async () => {
    const pages = layoutSetlistPdf({
      ...(await sampleGig()),
      bandName: 'The Rock House',
      measure,
    });
    // The encore has no songs yet, so it gets no page.
    expect(pages).toHaveLength(1);
    const [band, subtitle, ...songs] = pages[0]!.items;
    expect(band).toMatchObject({ text: 'The Rock House', bold: true, align: 'center' });
    expect(subtitle!.text).toMatch(/^Set 1 · Rock Party at the Pub · 7 de nov de 2026$/);
    // The deleted song, the break and the note aren't printed.
    expect(songs.map((item) => item.text)).toEqual(['Basurita', 'Here Without You', 'Untimed']);
    expect(songs.every((item) => item.align === 'center' && item.x === PAGE.width / 2)).toBe(true);
  });

  it('fits a 16-song set on one page, large enough to read on stage', async () => {
    const pages = layoutSetlistPdf({ ...(await setOf(16)), bandName: 'Band', measure });
    expect(pages).toHaveLength(1);
    const titles = pages[0]!.items.filter((item) => item.text.startsWith('Song '));
    expect(titles).toHaveLength(16);
    expect(titles[0]!.size).toBeGreaterThan(22);
    expect(titles.at(-1)!.y).toBeLessThanOrEqual(PAGE.height - PAGE.margin);
  });

  it('shows BPM next to songs that have one', async () => {
    const pages = layoutSetlistPdf({ ...(await setOf(3)), bandName: 'Band', measure });
    const bpm = pages[0]!.items.filter((item) => item.text.endsWith('bpm'));
    expect(bpm).toHaveLength(1);
    const first = pages[0]!.items.find((item) => item.text === 'Song 1')!;
    expect(bpm[0]).toMatchObject({ text: '128 bpm', muted: true, y: first.y });
    expect(bpm[0]!.x).toBeGreaterThan(first.x + measure('Song 1', first.size, true) / 2);
  });

  it('prints the tempo set for this gig over the song’s usual one', async () => {
    const set = await setOf(2);
    const [first, second] = set.blocks[0]!.entries;
    const blocks = [
      {
        block: set.blocks[0]!.block,
        entries: [
          { ...first!, tempoOverride: 140 },
          { ...second!, tempoOverride: 96 },
        ],
      },
    ];
    const pages = layoutSetlistPdf({ ...set, blocks, bandName: 'Band', measure });
    expect(pages[0]!.items.filter((item) => item.text.endsWith('bpm')).map((i) => i.text)).toEqual([
      '140 bpm',
      '96 bpm',
    ]);
  });

  it('splits a long title onto two lines rather than shrinking it a lot', async () => {
    const long = 'Todo lo que tengo es tuyo esta noche y para siempre (versión acústica)';
    const pages = layoutSetlistPdf({
      ...(await setOf(4, (i) => (i === 2 ? long : `Song ${i + 1}`))),
      bandName: 'Band',
      measure,
    });
    const items = pages[0]!.items;
    const first = items.find((item) => item.text.startsWith('Todo lo que'))!;
    const second = items[items.indexOf(first) + 1]!;
    expect(`${first.text} ${second.text}`).toBe(long);
    const normal = items.find((item) => item.text === 'Song 2')!;
    expect(second.size).toBe(first.size);
    // Closer together than songs are, so they read as one.
    const next = items.find((item) => item.text === 'Song 4')!;
    expect(second.y - first.y).toBeLessThan(next.y - second.y);
    expect(first.size).toBeLessThanOrEqual(normal.size);
    expect(measure(first.text, first.size, true)).toBeLessThanOrEqual(
      PAGE.width - PAGE.margin * 2 + 0.01,
    );
  });

  it('shrinks a long title with no spaces to fit its line instead of cutting it', async () => {
    const long = 'Supercalifragilisticexpialidocious'.repeat(2);
    const pages = layoutSetlistPdf({
      ...(await setOf(4, (i) => (i === 2 ? long : `Song ${i + 1}`))),
      bandName: 'Band',
      measure,
    });
    const items = pages[0]!.items;
    const title = items.find((item) => item.text === long)!;
    const normal = items.find((item) => item.text === 'Song 2')!;
    expect(title.size).toBeLessThan(normal.size);
    expect(measure(long, title.size, true)).toBeLessThanOrEqual(PAGE.width - PAGE.margin * 2);
  });

  it('prints titles larger when there are fewer songs and shorter titles', async () => {
    const titleSize = async (count: number, title?: (i: number) => string) => {
      const pages = layoutSetlistPdf({ ...(await setOf(count, title)), bandName: 'Band', measure });
      return pages[0]!.items.find((item) => item.bold && item.text !== 'Band')!.size;
    };
    // Few short titles reach the largest size; more songs, or longer titles, print smaller.
    expect(await titleSize(4)).toBe(48);
    expect(await titleSize(16)).toBeLessThan(await titleSize(8));
    expect(await titleSize(4, (i) => `A longer song title ${i + 1}`)).toBeLessThan(48);
  });

  it('gives a page one size, unless a single long title would shrink the rest', async () => {
    const long = 'Averylongsongtitlethatgoesonandonandonandonandonandon';
    const pages = layoutSetlistPdf({
      ...(await setOf(10, (i) => (i === 4 ? long : `Song ${i + 1}`))),
      bandName: 'Band',
      measure,
    });
    const titles = pages[0]!.items.filter((item) => item.bold && item.text !== 'Band');
    const others = titles.filter((item) => item.text !== long);
    expect(new Set(others.map((item) => item.size)).size).toBe(1);
    expect(titles.find((item) => item.text === long)!.size).toBeLessThan(others[0]!.size);
  });

  it('keeps every line, title and details, inside the margins', async () => {
    const pages = layoutSetlistPdf({
      ...(await setOf(12, (i) => 'Title '.repeat(i + 1).trim())),
      bandName: 'Band',
      measure,
      details: { key: true, bpm: true },
    });
    for (const item of pages[0]!.items) {
      const width = measure(item.text, item.size, item.bold);
      const left = item.align === 'center' ? item.x - width / 2 : item.x;
      expect(left, item.text).toBeGreaterThanOrEqual(PAGE.margin - 0.01);
      expect(left + width, item.text).toBeLessThanOrEqual(PAGE.width - PAGE.margin + 0.01);
    }
  });

  it('keeps key and BPM readable beside long titles, splitting the titles instead', async () => {
    const long = (i: number) =>
      `Una canción con un título bastante largo para el escenario ${i + 1}`;
    const pages = layoutSetlistPdf({
      ...(await setOf(8, long)),
      bandName: 'Band',
      measure,
      details: { key: true, bpm: true },
    });
    const items = pages[0]!.items;
    const details = items.filter((item) => item.muted && item.align === 'left');
    expect(details).toHaveLength(8);
    expect(Math.min(...details.map((item) => item.size))).toBeGreaterThanOrEqual(11);
    // Every title is split: none prints whole.
    expect(items.some((item) => item.text === long(0))).toBe(false);
    const titles = items.filter((item) => item.bold && item.text !== 'Band');
    expect(titles).toHaveLength(16);
    expect(Math.min(...titles.map((item) => item.size))).toBeGreaterThan(14);
    expect(titles.at(-1)!.y).toBeLessThanOrEqual(PAGE.height - PAGE.margin);
  });

  it('prints the details chosen, and makes room for them', async () => {
    const set = await setOf(3, (i) => `A song with a fairly long title ${i + 1}`);
    const layout = (details: { key: boolean; bpm: boolean }) =>
      layoutSetlistPdf({ ...set, bandName: 'Band', measure, details })[0]!.items;
    const muted = (items: ReturnType<typeof layout>) =>
      items.filter((item) => item.muted && item.align === 'left').map((item) => item.text);
    const size = (items: ReturnType<typeof layout>) =>
      items.find((item) => item.text.endsWith(' 2'))!.size;

    expect(muted(layout({ key: true, bpm: true }))).toEqual(['Am · 128 bpm', 'Am', 'Am']);
    expect(muted(layout({ key: false, bpm: true }))).toEqual(['128 bpm']);
    expect(muted(layout({ key: false, bpm: false }))).toEqual([]);
    expect(size(layout({ key: true, bpm: true }))).toBeLessThan(
      size(layout({ key: false, bpm: false })),
    );
  });

  it('prints the key set for this gig over the song’s usual one', async () => {
    const set = await setOf(1);
    const blocks = [
      {
        block: set.blocks[0]!.block,
        entries: [{ ...set.blocks[0]!.entries[0]!, keyOverride: 'C' }],
      },
    ];
    const items = layoutSetlistPdf({
      ...set,
      blocks,
      bandName: 'Band',
      measure,
      details: { key: true, bpm: false },
    })[0]!.items;
    expect(items.some((item) => item.text === 'C')).toBe(true);
  });

  it('puts the band’s logo at the top instead of its name, half the page wide', async () => {
    const set = await setOf(3);
    const layout = (logo?: { width: number; height: number }) =>
      layoutSetlistPdf({ ...set, bandName: 'Band', measure, logo })[0]!;
    const withName = layout();
    const withLogo = layout({ width: 1964, height: 1155 });
    expect(withName.logo).toBeUndefined();
    expect(withLogo.items.some((item) => item.text === 'Band')).toBe(false);
    // Centred, close to the top edge, without stretching.
    expect(withLogo.logo).toMatchObject({ x: PAGE.width / 4, y: PAGE.top, width: PAGE.width / 2 });
    expect(withLogo.logo!.height).toBeCloseTo((PAGE.width / 2) * (1155 / 1964));
    // A square logo would be too tall at that width: it's capped at 2.5 inches.
    expect(layout({ width: 1000, height: 1000 }).logo).toMatchObject({ width: 180, height: 180 });
    // The songs start below it.
    const firstSong = (page: typeof withName) => page.items.find((item) => item.text === 'Song 1')!;
    expect(firstSong(withLogo).y).toBeGreaterThan(withLogo.logo!.y + withLogo.logo!.height);
  });

  it('keeps the header close to the top edge', async () => {
    const [band] = layoutSetlistPdf({ ...(await setOf(3)), bandName: 'Band', measure })[0]!.items;
    expect(band!.y).toBe(PAGE.top + 30);
    expect(PAGE.top).toBeLessThan(PAGE.margin);
  });

  it('carries a very long set on to another page', async () => {
    const pages = layoutSetlistPdf({ ...(await setOf(40)), bandName: 'Band', measure });
    expect(pages.length).toBe(2);
    expect(pages[1]!.items[1]!.text).toMatch(/^Set 1 \(continuación\)/);
    const count = (page: (typeof pages)[number]) =>
      page.items.filter((item) => item.text.startsWith('Song ')).length;
    expect(count(pages[0]!) + count(pages[1]!)).toBe(40);
  });
});

describe('makeSetlistPdf', () => {
  it('makes a Letter-size PDF with a page per set, even with characters the fonts lack', async () => {
    const sample = await setOf(5, (i) => (i === 0 ? 'Canción ñandú 🎸' : `Song ${i + 1}`));
    const bytes = await makeSetlistPdf({ ...sample, bandName: 'The Rock House ⚡' });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
    expect(doc.getTitle()).toBe('Setlist de Rock Party at the Pub');
  });

  it('draws the band’s logo, and leaves it out if it won’t load', async () => {
    const sample = await setOf(3);
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const images = async (logo: string) => {
      const doc = await PDFDocument.load(await makeSetlistPdf({ ...sample, bandName: 'B', logo }));
      return doc.context
        .enumerateIndirectObjects()
        .filter(([, object]) => String(object.toString()).includes('/Subtype /Image')).length;
    };
    // Its transparency is a second image, a mask.
    expect(await images(png)).toBeGreaterThan(0);
    expect(await images('data:image/png;base64,AAAA')).toBe(0);
  });

  it('names the file after the gig', () => {
    expect(pdfFileName({ title: 'Rock Party at the Pub!', date: '2026-11-07' })).toBe(
      'rock-party-at-the-pub-2026-11-07.pdf',
    );
  });
});
