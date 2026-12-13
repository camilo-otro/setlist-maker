import type { Gig, Song, Venue } from '@setlist/core';
import { Link2, ListMusic } from 'lucide-react';
import { useState } from 'react';
import { Modal } from '../components/Modal';
import type { Sharing } from '../sharing/sharing';
import { CopyForWhatsApp } from './CopyForWhatsApp';
import { PrintSetlist } from './PrintSetlist';
import { DEFAULT_PRINT_DETAILS, type PrintDetails } from './setlistPdf';
import { ShareImage } from './ShareImage';
import { ShareTile } from './ShareTile';
import type { BlockWithEntries } from './useGigSetlist';

const DETAILS_KEY = 'setlist-maker:print-details';

/** The details this device prints beside each song, as chosen last time. Storage may be off. */
function savedDetails(): PrintDetails {
  try {
    const saved = JSON.parse(localStorage.getItem(DETAILS_KEY) ?? 'null') as Partial<PrintDetails>;
    return {
      bpm: typeof saved?.bpm === 'boolean' ? saved.bpm : DEFAULT_PRINT_DETAILS.bpm,
      key: typeof saved?.key === 'boolean' ? saved.key : DEFAULT_PRINT_DETAILS.key,
    };
  } catch {
    return DEFAULT_PRINT_DETAILS;
  }
}

/**
 * Every way to get the gig's setlist out, in one place: the share link, WhatsApp text, the
 * image, printing and the Spotify playlist. On a phone it rises from the bottom like the phone's
 * own share sheet. Each person only sees what they can do: viewers can't make links, and only
 * see the playlist once the gig has one. From the rehearsal order, `blocks` is that order as one
 * set: the text, image and PDF follow it, while the link and playlist keep the gig's order.
 */
export function ShareSetlistDialog({
  bandName,
  bandLogo,
  gig,
  venue,
  blocks,
  songsById,
  sharing,
  canMakeLink,
  showPlaylist,
  rehearsal = false,
  onOpenLink,
  onOpenPlaylist,
  onClose,
}: {
  bandName: string;
  /** Prints at the top of the PDF instead of the band's name. */
  bandLogo?: string | null;
  gig: Gig;
  venue: Venue | null;
  blocks: readonly BlockWithEntries[];
  songsById: ReadonlyMap<string, Song>;
  sharing: Sharing | null | undefined;
  canMakeLink: boolean;
  showPlaylist: boolean;
  /** Shared from the rehearsal order (Orden de ensayo). */
  rehearsal?: boolean;
  onOpenLink: () => void;
  onOpenPlaylist: () => void;
  onClose: () => void;
}) {
  const [details, setDetails] = useState(savedDetails);
  const choose = (change: Partial<PrintDetails>) => {
    const next = { ...details, ...change };
    setDetails(next);
    try {
      localStorage.setItem(DETAILS_KEY, JSON.stringify(next));
    } catch {
      // Without storage the choice lasts until the dialog closes.
    }
  };

  return (
    <Modal
      title={rehearsal ? 'Compartir el orden de ensayo' : 'Compartir el setlist'}
      onClose={onClose}
    >
      {rehearsal && (
        <p className="muted share-sheet__note">
          WhatsApp, la imagen y la impresión van en orden de ensayo. El enlace y la playlist siguen
          el orden del toque.
        </p>
      )}
      <div className="share-sheet">
        {canMakeLink && (
          <ShareTile
            icon={<Link2 size={22} aria-hidden="true" />}
            label="Enlace"
            title="Un enlace para ver el setlist en vivo, sin instalar nada"
            onClick={onOpenLink}
          />
        )}
        <CopyForWhatsApp
          gig={gig}
          venue={venue}
          blocks={blocks}
          songsById={songsById}
          sharing={sharing}
        />
        <ShareImage
          gig={gig}
          venue={venue}
          blocks={blocks}
          songsById={songsById}
          rehearsal={rehearsal}
        />
        <PrintSetlist
          bandName={bandName}
          logo={bandLogo}
          details={details}
          gig={gig}
          blocks={blocks}
          songsById={songsById}
          rehearsal={rehearsal}
        />
        {showPlaylist && (
          <ShareTile
            icon={<ListMusic size={22} aria-hidden="true" />}
            label="Playlist de Spotify"
            title="Las canciones del setlist como playlist de Spotify"
            onClick={onOpenPlaylist}
          />
        )}
      </div>
      <fieldset className="print-details">
        <legend>Al imprimir, junto a cada canción:</legend>
        <label>
          <input
            type="checkbox"
            checked={details.key}
            onChange={(e) => choose({ key: e.target.checked })}
          />
          Tono
        </label>
        <label>
          <input
            type="checkbox"
            checked={details.bpm}
            onChange={(e) => choose({ bpm: e.target.checked })}
          />
          BPM
        </label>
      </fieldset>
      <div className="modal__actions">
        <button type="button" className="sm-button" onClick={onClose}>
          Cerrar
        </button>
      </div>
    </Modal>
  );
}
