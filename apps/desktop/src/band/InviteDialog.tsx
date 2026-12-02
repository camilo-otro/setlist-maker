import type { InviteInfo, InviteRole } from '@setlist/storage';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Check, Copy, MessageCircle, Share2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Field, inputProps } from '../components/forms';
import { canShareSheet } from '../setlist/shareSheet';
import { shareFailureMessage } from '../sharing/ShareDialog';
import type { Sharing } from '../sharing/sharing';
import { useSync } from '../sharing/SyncProvider';
import { currentPlatform } from '../storage/workspace';
import { modalFrame, type Frame } from './frame';

/**
 * One link for the whole band by default: it goes to the band's WhatsApp group, and everyone
 * joins from it. Single-use links are still there for inviting one person.
 */
export const DEFAULT_INVITE = { role: 'editor', days: 7, maxUses: 10 } as const;

/**
 * Makes an invite link for the band: who it's for (editor or viewer), how long, how many uses.
 * A band that isn't online yet goes online first, so inviting doesn't wait for sharing a gig;
 * a device that has never shared also asks for the owner's name, as the members will see it.
 */
export function InviteForm({
  sharing,
  bandId,
  bandName,
  shared,
  frame,
  onCreated,
  onDone,
  onCancel,
  cancelLabel = 'Cancelar',
}: {
  sharing: Sharing;
  bandId: string;
  bandName: string;
  /** Whether the band is online already. */
  shared: boolean;
  frame: Frame;
  onCreated: () => void;
  /** After the link is made and shared: "Listo". */
  onDone: () => void;
  onCancel: () => void;
  cancelLabel?: string;
}) {
  const [role, setRole] = useState<InviteRole>(DEFAULT_INVITE.role);
  const [days, setDays] = useState<number>(DEFAULT_INVITE.days);
  const [maxUses, setMaxUses] = useState<number>(DEFAULT_INVITE.maxUses);
  // Undefined while loading; null when this device has never shared, so it needs a name.
  const [myName, setMyName] = useState<string | null>();
  const [name, setName] = useState('');
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const requestSync = useSync()?.requestSync;

  useEffect(() => {
    let current = true;
    void sharing.identity.current().then(
      (me) => current && setMyName(me?.displayName ?? null),
      () => current && setMyName(null),
    );
    return () => {
      current = false;
    };
  }, [sharing]);

  const needsName = !shared && myName === null;

  async function create(event: FormEvent) {
    event.preventDefault();
    if (needsName && !name.trim()) {
      setError('Escribe el nombre con el que te conocen en la banda');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      if (!shared) {
        await sharing.share(myName ?? name.trim());
        // Start syncing (and listening for the members who join) now, not at the next tick.
        requestSync?.();
      }
      setInvite(await sharing.invites.create(bandId, { role, days, maxUses }));
      onCreated();
    } catch (failure) {
      setError(shareFailureMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  if (invite?.url) {
    return frame({
      title: `Invita a ${bandName}`,
      busy: false,
      children: (
        <div className="share-dialog">
          <p>
            {maxUses === 1
              ? 'Envía este enlace a quien quieras invitar. Lo abre y se une a la banda desde el navegador o la app.'
              : 'Envía este enlace al grupo de la banda. Cada integrante lo abre y se une desde el navegador o la app.'}{' '}
            Funciona {maxUses === 1 ? 'una vez' : `${maxUses} veces`}, durante {days}{' '}
            {days === 1 ? 'día' : 'días'}.
          </p>
          <InviteLink url={invite.url} bandName={bandName} />
          <div className="modal__actions">
            <button type="button" className="sm-button" onClick={onDone}>
              Listo
            </button>
          </div>
        </div>
      ),
    });
  }

  return frame({
    title: `Invita a ${bandName}`,
    busy,
    children: (
      <form className="form-grid" onSubmit={create} noValidate>
        <p className="muted form-grid__wide">
          Crea un enlace y mándalo al grupo de la banda: cada integrante lo abre y se une.
          {!shared &&
            ` Así ${bandName} queda en línea, y lo que cambie cualquiera le llega a todos.`}
        </p>
        {needsName && (
          <Field id="invite-my-name" label="Tu nombre" wide>
            <input
              {...inputProps('invite-my-name', undefined)}
              autoFocus
              maxLength={50}
              autoComplete="nickname"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
        )}
        <Field id="invite-role" label="Podrán" wide>
          <select
            id="invite-role"
            className="sm-input"
            value={role}
            onChange={(e) => setRole(e.target.value as InviteRole)}
          >
            <option value="editor">Editar canciones, toques y setlists</option>
            <option value="viewer">Solo ver</option>
          </select>
        </Field>
        <Field id="invite-days" label="El enlace dura">
          <select
            id="invite-days"
            className="sm-input"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value={1}>1 día</option>
            <option value={7}>7 días</option>
            <option value={30}>30 días</option>
          </select>
        </Field>
        <Field id="invite-uses" label="Se puede usar">
          <select
            id="invite-uses"
            className="sm-input"
            value={maxUses}
            onChange={(e) => setMaxUses(Number(e.target.value))}
          >
            <option value={1}>Una vez</option>
            <option value={5}>5 veces</option>
            <option value={10}>10 veces</option>
            <option value={20}>20 veces</option>
          </select>
        </Field>
        {error && (
          <p className="sm-field__error form-grid__wide" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions form-grid__wide">
          <button type="button" className="sm-button" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="submit" className="sm-button sm-button--primary" disabled={busy}>
            {busy ? (shared ? 'Creando…' : 'Poniendo la banda en línea…') : 'Crear enlace'}
          </button>
        </div>
      </form>
    ),
  });
}

/** The invite link, with ways to get it to the band: the share sheet or WhatsApp, and copying. */
function InviteLink({ url, bandName }: { url: string; bandName: string }) {
  const [copied, setCopied] = useState(false);
  const text = `Únete a ${bandName} en Setlist Maker: ${url}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(text)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      (document.getElementById('invite-link') as HTMLInputElement | null)?.select();
    }
  }

  return (
    <>
      <div className="share-dialog__link">
        <input
          id="invite-link"
          className="sm-input"
          readOnly
          aria-label="Enlace de invitación"
          value={url}
          onFocus={(e) => e.target.select()}
        />
        <button type="button" className="sm-button" onClick={() => void copy()}>
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          {copied ? 'Copiado' : 'Copiar enlace'}
        </button>
      </div>
      <div className="invite-share">
        {canShareSheet() ? (
          <button
            type="button"
            className="sm-button sm-button--primary"
            // A cancelled share sheet rejects; there's nothing to tell the user then.
            onClick={() => void navigator.share({ text }).catch(() => {})}
          >
            <Share2 size={16} aria-hidden="true" />
            Compartir
          </button>
        ) : (
          <a
            className="sm-button sm-button--primary"
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              if (currentPlatform() !== 'desktop') return;
              event.preventDefault();
              void openUrl(whatsapp);
            }}
          >
            <MessageCircle size={16} aria-hidden="true" />
            Enviar por WhatsApp
          </a>
        )}
      </div>
    </>
  );
}

export function InviteDialog({
  onClose,
  ...props
}: Omit<Parameters<typeof InviteForm>[0], 'frame' | 'onDone' | 'onCancel' | 'cancelLabel'> & {
  onClose: () => void;
}) {
  return <InviteForm {...props} frame={modalFrame(onClose)} onDone={onClose} onCancel={onClose} />;
}
