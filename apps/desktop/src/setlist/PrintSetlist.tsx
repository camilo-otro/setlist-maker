import type { Gig, Song } from '@setlist/core';
import { Check, Printer } from 'lucide-react';
import { useState } from 'react';
import { saveFile } from './saveFile';
import { makeSetlistPdf, pdfFileName, type PrintDetails } from './setlistPdf';
import { canShareSheet } from './shareSheet';
import { ShareTile } from './ShareTile';
import type { BlockWithEntries } from './useGigSetlist';

type Status =
  { kind: 'idle' } | { kind: 'busy' } | { kind: 'done'; message: string } | { kind: 'failed' };

/**
 * Print (#34): the setlist as a PDF for the stage, a page per set. The desktop app saves it to
 * Downloads and opens it, ready to print; phones get the share sheet, which can print or send
 * it; browsers download it. Read-only, so viewers get it too. A tile in the share sheet.
 */
export function PrintSetlist({
  bandName,
  logo,
  details,
  gig,
  blocks,
  songsById,
  rehearsal = false,
}: {
  bandName: string;
  /** The band's logo, printed instead of its name. */
  logo?: string | null;
  /** What prints beside each title; BPM only, by default. */
  details?: PrintDetails;
  gig: Gig;
  blocks: readonly BlockWithEntries[];
  songsById: ReadonlyMap<string, Song>;
  /** The blocks are the rehearsal order: the file says so. */
  rehearsal?: boolean;
}) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function print() {
    setStatus({ kind: 'busy' });
    try {
      const bytes = await makeSetlistPdf({ bandName, logo, details, gig, blocks, songsById });
      const name = pdfFileName(gig, rehearsal);
      const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
      const file = new File([blob], name, { type: 'application/pdf' });
      if (canShareSheet() && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        setStatus({ kind: 'idle' });
        return;
      }
      const message = await saveFile(name, blob, { open: true });
      setStatus({ kind: 'done', message });
      setTimeout(() => setStatus({ kind: 'idle' }), 2500);
    } catch (error) {
      // Closing the share sheet isn't a failure.
      if (error instanceof DOMException && error.name === 'AbortError') setStatus({ kind: 'idle' });
      else setStatus({ kind: 'failed' });
    }
  }

  return (
    <ShareTile
      icon={
        status.kind === 'done' ? (
          <Check size={22} aria-hidden="true" />
        ) : (
          <Printer size={22} aria-hidden="true" />
        )
      }
      label={
        status.kind === 'done'
          ? status.message
          : status.kind === 'failed'
            ? 'Intenta de nuevo'
            : status.kind === 'busy'
              ? 'Creando PDF…'
              : 'Imprimir'
      }
      title={
        status.kind === 'failed'
          ? 'No se pudo crear el PDF'
          : 'Un PDF del setlist para imprimir: el logo o el nombre de la banda y las canciones, una página por set'
      }
      disabled={status.kind === 'busy'}
      onClick={() => void print()}
    />
  );
}
