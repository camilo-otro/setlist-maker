import { DEFAULT_VIEWER_URL } from '../sharing/sharing';
import type { Platform } from '../storage/workspace';

/** The app's address for a suggestion, inside the app (the router's path). */
export const suggestionPath = (id: string) => `/library/suggestions/${id}`;

/**
 * A link to one suggestion that bandmates can open from WhatsApp: the web app at that
 * suggestion. The web app and dev preview link to wherever they're running; the desktop app's
 * own address only works on its computer, so it links to the web app, which sits next to the
 * viewer (`…/viewer/` → `…/`).
 */
export function suggestionLink(
  id: string,
  platform: Platform | undefined,
  here: Pick<Location, 'origin' | 'pathname'> = location,
  viewerUrl: string = import.meta.env.VITE_VIEWER_URL || DEFAULT_VIEWER_URL,
): string {
  const app =
    platform === 'desktop' ? new URL('../', viewerUrl).href : `${here.origin}${here.pathname}`;
  return `${app}#${suggestionPath(id)}`;
}
