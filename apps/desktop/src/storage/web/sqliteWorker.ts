/// <reference lib="webworker" />
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { handleSqlRequest, type SqlRequest, type WasmDb, type WebStorage } from './sqlProtocol';

/**
 * The web app's SQLite database, in a Web Worker. It lives in the origin private file system
 * through sqlite-wasm's "opfs-sahpool" storage, which survives reloads and needs no special
 * server headers. That storage allows one tab at a time; a second tab, or a browser without it,
 * gets a database in memory and is told so.
 */
const isBusy = (error: unknown) =>
  /lock|access handle|NoModificationAllowed|InvalidState/i.test(String(error));

/**
 * How long to wait for the storage to come free: just after a reload, the page before it can
 * still hold it for a moment (Safari on iPhone holds it longer), and giving up at once would open
 * the app empty, in memory.
 */
const BUSY_RETRIES = [250, 500, 750, 1000, 1500];

const POOL_OPTIONS = {
  name: 'setlist-maker',
  // A failed attempt is remembered, so without this a retry only repeats its error. sqlite-wasm
  // supports it, but its types leave it out.
  forceReinitIfPreviouslyFailed: true,
};

const opened: Promise<{ db: WasmDb; storage: WebStorage }> = (async () => {
  const sqlite3 = await sqlite3InitModule();
  for (let attempt = 0; ; attempt++) {
    try {
      const pool = await sqlite3.installOpfsSAHPoolVfs(POOL_OPTIONS);
      return {
        db: new pool.OpfsSAHPoolDb('/setlist-maker.db') as unknown as WasmDb,
        storage: { persistent: true },
      };
    } catch (error) {
      const wait = BUSY_RETRIES[attempt];
      if (isBusy(error) && wait !== undefined) {
        await new Promise((resolve) => setTimeout(resolve, wait));
        continue;
      }
      return {
        db: new sqlite3.oo1.DB(':memory:', 'c') as unknown as WasmDb,
        storage: { persistent: false, reason: isBusy(error) ? 'other-tab' : 'unsupported' },
      };
    }
  }
})();

self.onmessage = async (event: MessageEvent<SqlRequest>) => {
  const { db, storage } = await opened;
  self.postMessage(handleSqlRequest(db, storage, event.data));
};
