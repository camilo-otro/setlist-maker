/**
 * Opens the app again on its gigs, after joining a band or signing in: the band the app shows is
 * picked when it opens (see `ensureBand`), so switching to another one means opening it again.
 */
export function reopenOnGigs() {
  window.location.hash = '#/gigs';
  window.location.reload();
}
