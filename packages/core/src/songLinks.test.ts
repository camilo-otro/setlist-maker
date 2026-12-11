import { describe, expect, it } from 'vitest';
import { SongSchema } from './schemas/song';
import { guessLinkKind, linkSearchUrl, linkSite, linkYoutubeId, readLinkUrl } from './songLinks';

describe('readLinkUrl', () => {
  it('takes web addresses, adding https:// when the scheme is missing', () => {
    expect(readLinkUrl(' https://www.cifraclub.com/la-gusana-ciega/basurita/ ')).toBe(
      'https://www.cifraclub.com/la-gusana-ciega/basurita/',
    );
    expect(readLinkUrl('http://lacuerda.net/x')).toBe('http://lacuerda.net/x');
    expect(readLinkUrl('genius.com/Basurita-lyrics')).toBe('https://genius.com/Basurita-lyrics');
    expect(readLinkUrl('youtu.be/dQw4w9WgXcQ?t=30')).toBe('https://youtu.be/dQw4w9WgXcQ?t=30');
  });

  it('refuses anything else', () => {
    for (const text of [
      '',
      'no es un enlace',
      'basurita',
      'javascript:alert(1)',
      'ftp://example.com/song',
      'https://',
      'https://localhost/x',
      `https://example.com/${'a'.repeat(2000)}`,
    ]) {
      expect(readLinkUrl(text), text).toBeNull();
    }
  });
});

describe('linkSite', () => {
  it('names the site without the scheme, www or the path', () => {
    expect(linkSite('https://www.cifraclub.com/la-gusana-ciega/basurita/')).toBe('cifraclub.com');
    expect(linkSite('https://m.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('youtube.com');
    expect(linkSite('https://tabs.ultimate-guitar.com/tab/x')).toBe('tabs.ultimate-guitar.com');
  });
});

describe('guessLinkKind', () => {
  it('knows the sites bands use for chords, lyrics and videos', () => {
    expect(guessLinkKind('https://www.cifraclub.com/x/y/')).toBe('chords');
    expect(guessLinkKind('https://tabs.ultimate-guitar.com/tab/x')).toBe('chords');
    expect(guessLinkKind('https://acordes.lacuerda.net/x/y.shtml')).toBe('chords');
    expect(guessLinkKind('https://genius.com/x-lyrics')).toBe('lyrics');
    expect(guessLinkKind('https://www.letras.com/x/y/')).toBe('lyrics');
    expect(guessLinkKind('https://youtu.be/dQw4w9WgXcQ')).toBe('video');
    expect(guessLinkKind('https://music.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('video');
  });

  it('leaves other sites to the band', () => {
    expect(guessLinkKind('https://drive.google.com/file/x')).toBeNull();
    // Only the site counts, not words in the path.
    expect(guessLinkKind('https://example.com/genius.com')).toBeNull();
  });
});

describe('linkSearchUrl', () => {
  const song = { title: 'Basurita', artist: 'La Gusana Ciega' };

  it('searches the web for lyrics and chords, and YouTube for videos', () => {
    expect(linkSearchUrl('lyrics', song)).toBe(
      'https://www.google.com/search?q=Basurita%20La%20Gusana%20Ciega%20letra',
    );
    expect(linkSearchUrl('chords', song)).toBe(
      'https://www.google.com/search?q=Basurita%20La%20Gusana%20Ciega%20acordes',
    );
    expect(linkSearchUrl('video', song)).toBe(
      'https://www.youtube.com/results?search_query=Basurita%20La%20Gusana%20Ciega',
    );
  });

  it('works without an artist', () => {
    expect(linkSearchUrl('lyrics', { title: 'Ours', artist: null })).toBe(
      'https://www.google.com/search?q=Ours%20letra',
    );
  });
});

describe('linkYoutubeId', () => {
  it('finds the video a link plays', () => {
    expect(linkYoutubeId({ kind: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' })).toBe(
      'dQw4w9WgXcQ',
    );
    expect(linkYoutubeId({ kind: 'video', url: 'https://vimeo.com/123' })).toBeNull();
  });
});

describe('song links', () => {
  const base = {
    id: '01900000-0000-7000-8000-000000000091',
    bandId: '01900000-0000-7000-8000-00000000000a',
    createdAt: '2026-12-11T12:00:00.000Z',
    updatedAt: '2026-12-11T12:00:00.000Z',
    version: 1,
    title: 'Basurita',
  };

  it('are empty by default', () => {
    expect(SongSchema.parse(base).links).toEqual([]);
  });

  it('are web addresses of a known kind, up to 20', () => {
    const link = { kind: 'chords', url: 'https://www.cifraclub.com/x/' };
    expect(SongSchema.parse({ ...base, links: [link] }).links).toEqual([link]);
    expect(() =>
      SongSchema.parse({ ...base, links: [{ kind: 'lyrics', url: 'javascript:alert(1)' }] }),
    ).toThrow();
    expect(() =>
      SongSchema.parse({ ...base, links: [{ kind: 'sheet', url: 'https://example.com' }] }),
    ).toThrow();
    expect(() =>
      SongSchema.parse({
        ...base,
        links: Array.from({ length: 21 }, (_, i) => ({
          kind: 'other',
          url: `https://example.com/${i}`,
        })),
      }),
    ).toThrow();
  });
});
