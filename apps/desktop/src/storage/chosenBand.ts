/**
 * The band this device last chose to open, for people in more than one band. Kept in
 * localStorage, which the desktop app's webview has too. It's only a preference: if that band
 * isn't on the device, the app opens on `ensureBand`'s own pick.
 */
const KEY = 'setlist-maker:band';

// Through `window`: outside a browser (unit tests), touching Node's own localStorage warns.
const storage = () => (typeof window === 'undefined' ? undefined : window.localStorage);

export function chosenBand(): string | null {
  try {
    return storage()?.getItem(KEY) ?? null;
  } catch {
    // Storage can be blocked (private modes); the app then opens on its own pick.
    return null;
  }
}

/** Remembers the band to open next time, or forgets the choice with null. */
export function chooseBand(bandId: string | null): void {
  try {
    if (bandId) storage()?.setItem(KEY, bandId);
    else storage()?.removeItem(KEY);
  } catch {
    // As above: without storage the choice lasts only until the app reopens.
  }
}
