import { chooseBand } from '../storage/chosenBand';

/**
 * Opens the app again on its gigs, after joining a band or signing in: the band the app shows is
 * picked when it opens (see `ensureBand`), so switching to another one means opening it again.
 */
export function reopenOnGigs() {
  window.location.hash = '#/gigs';
  window.location.reload();
}

/** Opens the app on another band on this device, from the band switcher. */
export function openBand(bandId: string) {
  chooseBand(bandId);
  reopenOnGigs();
}
