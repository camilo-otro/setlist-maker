import { formatDate, type BandMember, type MemberRole } from '@setlist/core';
import type { InviteInfo } from '@setlist/storage';
import { EmptyState, PageHeader } from '@setlist/ui';
import { LogIn, Pencil, UserPlus, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AccountSection } from '../band/AccountSection';
import { BandLogo } from '../band/BandLogo';
import { BandSwitcher } from '../band/BandSwitcher';
import { InviteDialog } from '../band/InviteDialog';
import { JoinDialog } from '../band/JoinDialog';
import { MemberDialog } from '../band/MemberDialog';
import { BandNameDialog } from '../layout/BandNameDialog';
import { reopenOnGigs } from '../layout/reopen';
import { useMembership } from '../sharing/MembershipProvider';
import { useSync } from '../sharing/SyncProvider';
import { useWorkspace } from '../storage/WorkspaceProvider';

const ROLE_LABELS: Record<MemberRole, string> = {
  owner: 'Administrador',
  editor: 'Editor',
  viewer: 'Solo lectura',
};

/** The band: its name, and once shared, who's in it and what they can do. */
export function BandPage({
  joinLink,
  reopen = reopenOnGigs,
}: {
  /** An invite to start joining straight away (the /join/<token> route). */
  joinLink?: string;
  /** Opens the app again after joining a band, so it shows that band. */
  reopen?: () => void;
}) {
  const { band, renameBand, notifyRemoteChanges, sharing } = useWorkspace();
  const shared = useSync()?.shared ?? false;
  const { members, me, isOwner } = useMembership();
  const [renaming, setRenaming] = useState(false);
  const [opened, setOpened] = useState<BandMember | null>(null);
  const [inviting, setInviting] = useState(false);
  const [joining, setJoining] = useState(Boolean(joinLink));
  const [invites, setInvites] = useState<InviteInfo[] | null>(null);
  const [inviteGeneration, setInviteGeneration] = useState(0);
  // Owners invite whether or not the band is online yet: inviting puts it online.
  const canInvite = Boolean(sharing && isOwner);
  const soleOwner =
    shared && isOwner && members.filter((member) => member.role === 'owner').length === 1;

  useEffect(() => {
    if (!sharing || !canInvite || !shared) return;
    let current = true;
    sharing.invites.pending(band.id).then(
      (pending) => current && setInvites(pending),
      () => current && setInvites(null),
    );
    return () => {
      current = false;
    };
  }, [sharing, canInvite, shared, band.id, inviteGeneration]);
  const reloadInvites = useCallback(() => setInviteGeneration((n) => n + 1), []);

  return (
    <>
      <PageHeader
        title={band.name}
        actions={
          <>
            {isOwner && (
              <button type="button" className="sm-button" onClick={() => setRenaming(true)}>
                <Pencil size={14} aria-hidden="true" />
                Cambiar nombre
              </button>
            )}
            {sharing && !shared && (
              <button type="button" className="sm-button" onClick={() => setJoining(true)}>
                <LogIn size={14} aria-hidden="true" />
                Unirse a una banda
              </button>
            )}
            {canInvite && (
              <button
                type="button"
                className="sm-button sm-button--primary"
                onClick={() => setInviting(true)}
              >
                <UserPlus size={14} aria-hidden="true" />
                Invitar
              </button>
            )}
          </>
        }
      />
      <BandSwitcher />
      {isOwner && <BandLogo />}
      {sharing && (
        <AccountSection
          sharing={sharing}
          reopen={reopen}
          soleOwnerOf={soleOwner ? band.name : undefined}
        />
      )}
      {!shared ? (
        <EmptyState icon={<Users size={24} />} title="Por ahora solo estás tú">
          {sharing
            ? 'Usa Invitar para mandarle a la banda un enlace: cada integrante lo abre y se une. ¿Te invitaron a otra banda? Usa Unirse a una banda.'
            : 'Esta copia de la app no se conecta con el servidor, así que la banda queda solo en este dispositivo.'}
        </EmptyState>
      ) : (
        <table className="song-table member-table">
          <thead>
            <tr>
              <th scope="col">Integrante</th>
              <th scope="col">Rol</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => {
              const isMe = member.id === me?.id;
              const canOpen = isMe || isOwner;
              return (
                <tr key={member.id}>
                  <td>
                    {canOpen ? (
                      <button
                        type="button"
                        className="song-table__title"
                        onClick={() => setOpened(member)}
                      >
                        {member.displayName}
                      </button>
                    ) : (
                      member.displayName
                    )}
                    {isMe && <span className="badge">Tú</span>}
                  </td>
                  <td>{ROLE_LABELS[member.role]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {canInvite && invites && invites.length > 0 && (
        <section className="pending-invites" aria-label="Invitaciones pendientes">
          <h2 className="pending-invites__title">Invitaciones pendientes</h2>
          <ul>
            {invites.map((invite) => (
              <li key={invite.id}>
                <span>
                  {ROLE_LABELS[invite.role]} ·{' '}
                  {invite.maxUses === 1
                    ? 'un solo uso'
                    : `${invite.useCount} de ${invite.maxUses} usos`}{' '}
                  · hasta el {formatDate(new Date(invite.expiresAt))}
                </span>
                {invite.url && (
                  <button
                    type="button"
                    className="sm-button"
                    onClick={() => void navigator.clipboard?.writeText(invite.url!)}
                  >
                    Copiar enlace
                  </button>
                )}
                <button
                  type="button"
                  className="sm-button"
                  onClick={() => void sharing!.invites.revoke(invite.id).then(reloadInvites)}
                >
                  Desactivar
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sharing && shared && (
        <p className="muted band-page__join">
          ¿Te invitaron a otra banda?{' '}
          <button type="button" className="text-button" onClick={() => setJoining(true)}>
            Unirse a una banda
          </button>
        </p>
      )}

      {inviting && sharing && (
        <InviteDialog
          sharing={sharing}
          bandId={band.id}
          bandName={band.name}
          shared={shared}
          onClose={() => setInviting(false)}
          onCreated={reloadInvites}
        />
      )}
      {joining && sharing && (
        <JoinDialog
          sharing={sharing}
          initialLink={joinLink}
          onClose={() => setJoining(false)}
          onJoined={() => reopen()}
        />
      )}
      {renaming && (
        <BandNameDialog name={band.name} onClose={() => setRenaming(false)} onSave={renameBand} />
      )}
      {opened && (
        <MemberDialog
          member={opened}
          me={me}
          isOwner={isOwner}
          onClose={() => setOpened(null)}
          onChanged={notifyRemoteChanges}
        />
      )}
    </>
  );
}
