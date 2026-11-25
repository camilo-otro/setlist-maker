import { describe, expect, it } from 'vitest';
import { suggestionLink } from './links';

const ID = '0193a000-0000-7000-8000-000000000001';

describe('suggestionLink', () => {
  it('links the desktop app’s suggestions to the web app, next to the viewer', () => {
    const here = { origin: 'http://tauri.localhost', pathname: '/' };
    expect(suggestionLink(ID, 'desktop', here, 'https://setlist.rockthehouse.app/viewer/')).toBe(
      `https://setlist.rockthehouse.app/#/library/suggestions/${ID}`,
    );
  });

  it('links the web app and preview to wherever they run', () => {
    const here = { origin: 'http://localhost:1421', pathname: '/' };
    expect(suggestionLink(ID, 'web', here)).toBe(
      `http://localhost:1421/#/library/suggestions/${ID}`,
    );
    expect(suggestionLink(ID, undefined, here)).toBe(
      `http://localhost:1421/#/library/suggestions/${ID}`,
    );
  });
});
