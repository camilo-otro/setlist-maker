import { chooseBand } from '../storage/chosenBand';

let reopenWorkspace: (() => void) | null = null;

/**
 * Set by WorkspaceProvider while it's showing the app: opens the workspace again on the band to
 * show, without reloading the page (see `reopenWorkspace` for why).
 */
export function setReopenHandler(handler: (() => void) | null) {
  reopenWorkspace = handler;
}

/**
 * Opens the app again on its gigs, after joining a band or signing in: the band the app shows is
 * picked when it opens (see `ensureBand`), so switching to another one means opening it again.
 */
export function reopenOnGigs() {
  window.location.hash = '#/gigs';
  if (reopenWorkspace) reopenWorkspace();
  else window.location.reload();
}

/** Opens the app on another band on this device, from the band switcher. */
export function openBand(bandId: string) {
  chooseBand(bandId);
  reopenOnGigs();
}
