// @vitest-environment jsdom
import {
  createMemoryRepository,
  type Identity,
  type InviteInfo,
  type InvitePreview,
} from '@setlist/storage';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../AppRoutes';
import { MembershipProvider } from '../sharing/MembershipProvider';
import type { Sharing } from '../sharing/sharing';
import { SyncProvider } from '../sharing/SyncProvider';
import { WorkspaceContextProvider } from '../storage/WorkspaceProvider';
import { ensureBand, isFresh, type Workspace } from '../storage/workspace';
import { Welcome } from './Welcome';

afterEach(cleanup);
beforeEach(() => localStorage.clear());

const ME = '5f0c6d3a-8a52-4f37-9d55-3c0b7f2f6e11';
const INVITE: InviteInfo = {
  id: 'i1',
  role: 'editor',
  expiresAt: '2026-12-08T12:00:00.000Z',
  maxUses: 10,
  useCount: 0,
  url: 'https://setlist.rockthehouse.app/viewer/#join=abcdefghijklmnopqrstuvwxyz',
};
const PREVIEW: InvitePreview = {
  band: 'The Rock House',
  role: 'editor',
  invitedBy: 'Camilo',
  status: 'open',
  expiresAt: '2026-12-08T12:00:00.000Z',
};

/** A first launch: a new device, never signed in, with an empty band. */
async function setup({
  path = '/library',
  overrides = {},
  identityOverrides = {},
  inLayout = true,
  storageNote,
}: {
  path?: string;
  overrides?: Partial<Sharing>;
  identityOverrides?: Partial<Identity>;
  inLayout?: boolean;
  /** Set when the browser keeps the data only in memory. */
  storageNote?: string;
} = {}) {
  const repository = createMemoryRepository();
  const band = await ensureBand(repository);
  const calls: string[] = [];
  let signedIn: { userId: string; displayName: string } | null = null;
  const identity: Identity = {
    current: async () => signedIn,
    ensure: async (displayName) => (signedIn = { userId: ME, displayName }),
    accessToken: async () => 't',
    linkSecret: async () => 's',
    email: async () => null,
    addEmail: async (email) => {
      calls.push(`add ${email}`);
      return { confirmed: false };
    },
    confirmEmail: async (email, code) => void calls.push(`confirm ${email} ${code}`),
    requestSignIn: async (email) => void calls.push(`request ${email}`),
    confirmSignIn: async () => ({ userId: ME, displayName: 'Camilo', previous: null }),
    ...identityOverrides,
  };
  const sharing: Sharing = {
    identity,
    links: {} as Sharing['links'],
    isShared: async () => false,
    share: async (displayName) => {
      await identity.ensure(displayName);
      await repository.outbox.shareBand(band.id);
      calls.push(`share ${(await repository.bands.get(band.id))?.name} as ${displayName}`);
    },
    push: async () => ({ sent: 0, rejected: [] }),
    pull: async () => ({ applied: 0, skipped: 0 }),
    playlists: { get: async () => null } as unknown as Sharing['playlists'],
    invites: {
      pending: async () => [],
      create: async (_bandId, options) => {
        calls.push(`invite ${JSON.stringify(options)}`);
        return INVITE;
      },
      revoke: async () => {},
    },
    previewInvite: async () => PREVIEW,
    joinBand: async (token, displayName) => {
      calls.push(`join ${token} as ${displayName}`);
      return { bandId: 'b2', role: 'editor' as const };
    },
    finishSignIn: async () => ({ bandIds: ['b2'], retired: 0 }),
    listen: () => () => {},
    ...overrides,
  };
  const workspace: Workspace = {
    repository,
    band,
    persistent: !storageNote,
    storageNote,
    identity,
    sharing,
    fresh: await isFresh(repository, band),
  };
  const reopen = vi.fn();
  render(
    <WorkspaceContextProvider workspace={workspace}>
      <SyncProvider>
        <MembershipProvider>
          <MemoryRouter initialEntries={[path]}>
            {inLayout ? (
              <AppRoutes />
            ) : (
              <Welcome
                joinLink={path.startsWith('/join/') ? path.slice(6) : undefined}
                onFinish={() => calls.push('finish')}
                onSkip={() => calls.push('skip')}
                reopen={reopen}
              />
            )}
          </MemoryRouter>
        </MembershipProvider>
      </SyncProvider>
    </WorkspaceContextProvider>,
  );
  return { repository, band, calls, reopen, user: userEvent.setup() };
}

describe('Welcome', () => {
  it('warns when this browser can’t keep the band, as inside WhatsApp on iPhone', async () => {
    await setup({ storageNote: 'Este navegador no puede guardar los datos de la app.' });
    expect((await screen.findByRole('status')).textContent).toBe(
      'Este navegador no puede guardar los datos de la app.',
    );
    cleanup();
    await setup();
    await screen.findByRole('button', { name: /Voy a crear la banda/ });
    expect(screen.queryByText(/no puede guardar/)).toBeNull();
  });

  it('walks the leader through naming the band, adding an email and inviting everyone', async () => {
    const { calls, repository, band, user } = await setup();
    await user.click(await screen.findByRole('button', { name: /Voy a crear la banda/ }));

    await user.click(screen.getByRole('button', { name: 'Crear banda' }));
    expect(screen.getByText('Ponle un nombre a la banda')).toBeTruthy();
    await user.type(screen.getByLabelText('Nombre de la banda'), 'The Rock House');
    await user.type(screen.getByLabelText('Tu nombre'), 'Camilo');
    await user.click(screen.getByRole('button', { name: 'Crear banda' }));

    expect(await screen.findByRole('heading', { name: 'Agrega tu correo' })).toBeTruthy();
    expect(screen.getByText(/Administras/).textContent).toMatch(/The Rock House/);
    await user.type(screen.getByLabelText('Correo'), 'camilo@example.com');
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    await user.type(await screen.findByLabelText('Código'), '123456');
    await user.click(screen.getByRole('button', { name: 'Agregar correo' }));

    // The invite: one link for the whole band.
    expect(await screen.findByRole('heading', { name: 'Invita a The Rock House' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLSelectElement>('Se puede usar').value).toBe('10');
    await user.click(screen.getByRole('button', { name: 'Crear enlace' }));
    expect((await screen.findByLabelText<HTMLInputElement>('Enlace de invitación')).value).toBe(
      INVITE.url,
    );
    const whatsapp = screen.getByRole('link', { name: 'Enviar por WhatsApp' });
    expect(decodeURIComponent(whatsapp.getAttribute('href')!)).toBe(
      `https://wa.me/?text=Únete a The Rock House en Setlist Maker: ${INVITE.url}`,
    );
    await user.click(screen.getByRole('button', { name: 'Listo' }));

    expect(await screen.findByRole('heading', { name: 'Repertorio' })).toBeTruthy();
    expect((await repository.bands.get(band.id))?.name).toBe('The Rock House');
    expect(calls).toEqual([
      'share The Rock House as Camilo',
      'add camilo@example.com',
      'confirm camilo@example.com 123456',
      'invite {"role":"editor","days":7,"maxUses":10}',
    ]);
  });

  it('lets the leader leave the email and the invite for later', async () => {
    const { user } = await setup();
    await user.click(await screen.findByRole('button', { name: /Voy a crear la banda/ }));
    await user.type(screen.getByLabelText('Nombre de la banda'), 'The Rock House');
    await user.type(screen.getByLabelText('Tu nombre'), 'Camilo');
    await user.click(screen.getByRole('button', { name: 'Crear banda' }));
    await user.click(await screen.findByRole('button', { name: 'Ahora no' }));
    await user.click(await screen.findByRole('button', { name: 'Invitar después' }));
    expect(await screen.findByRole('heading', { name: 'Repertorio' })).toBeTruthy();
  });

  it('says what went wrong when the band can’t go online', async () => {
    const { user } = await setup({
      overrides: {
        share: async () => {
          throw new Error('offline');
        },
      },
    });
    await user.click(await screen.findByRole('button', { name: /Voy a crear la banda/ }));
    await user.type(screen.getByLabelText('Nombre de la banda'), 'The Rock House');
    await user.type(screen.getByLabelText('Tu nombre'), 'Camilo');
    await user.click(screen.getByRole('button', { name: 'Crear banda' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/No se pudo conectar/);
  });

  it('joins from an invite opened on this device, then asks for an email', async () => {
    const { calls, reopen, user } = await setup({
      path: '/join/abcdefghijklmnopqrstuvwxyz',
      inLayout: false,
    });
    await user.type(await screen.findByLabelText('Tu nombre'), 'Dave');
    expect(screen.queryByText(/no se borra/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Unirse a The Rock House' }));

    expect(await screen.findByRole('heading', { name: 'Agrega tu correo' })).toBeTruthy();
    expect(reopen).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Ahora no' }));
    expect(reopen).toHaveBeenCalled();
    expect(calls).toEqual(['join abcdefghijklmnopqrstuvwxyz as Dave']);
  });

  it('opens the welcome on an invite link, already joining', async () => {
    await setup({ path: '/join/abcdefghijklmnopqrstuvwxyz' });
    expect(await screen.findByRole('button', { name: 'Unirse a The Rock House' })).toBeTruthy();
  });

  it('joins from a pasted link, skipping the email when the sign-in has one', async () => {
    const { reopen, user } = await setup({
      inLayout: false,
      identityOverrides: { email: async () => 'dave@example.com' },
    });
    await user.click(await screen.findByRole('button', { name: /Me invitaron a una banda/ }));
    await user.type(
      screen.getByLabelText('Enlace de invitación'),
      'https://setlist.rockthehouse.app/viewer/#join=abcdefghijklmnopqrstuvwxyz',
    );
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.type(await screen.findByLabelText('Tu nombre'), 'Dave');
    await user.click(screen.getByRole('button', { name: 'Unirse a The Rock House' }));
    await waitFor(() => expect(reopen).toHaveBeenCalled());
  });

  it('signs in on a new device and opens the account’s band', async () => {
    const { calls, reopen, user } = await setup({ inLayout: false });
    await user.click(
      await screen.findByRole('button', { name: /Ya uso Setlist Maker en otro dispositivo/ }),
    );
    await user.type(screen.getByLabelText('Correo'), 'camilo@example.com');
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    await user.type(await screen.findByLabelText('Código'), '654321');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    await waitFor(() => expect(reopen).toHaveBeenCalled());
    expect(calls).toEqual(['request camilo@example.com']);
  });

  it('explains an account with no bands yet, and offers creating or joining one', async () => {
    const { reopen, user } = await setup({
      inLayout: false,
      overrides: { finishSignIn: async () => ({ bandIds: [], retired: 0 }) },
    });
    await user.click(
      await screen.findByRole('button', { name: /Ya uso Setlist Maker en otro dispositivo/ }),
    );
    await user.type(screen.getByLabelText('Correo'), 'camilo@example.com');
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    await user.type(await screen.findByLabelText('Código'), '654321');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(
      await screen.findByRole('heading', { name: 'Tu cuenta aún no tiene bandas' }),
    ).toBeTruthy();
    expect(reopen).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Crear mi banda' }));
    expect(screen.getByRole('heading', { name: 'Crea tu banda' })).toBeTruthy();
  });

  it('can be skipped, and stays skipped on this device', async () => {
    const { user } = await setup();
    await user.click(await screen.findByRole('button', { name: 'Usar sin cuenta por ahora' }));
    expect(await screen.findByRole('heading', { name: 'Repertorio' })).toBeTruthy();
    cleanup();

    await setup();
    expect(await screen.findByRole('heading', { name: 'Repertorio' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Voy a crear la banda/ })).toBeNull();
  });

  it('isn’t shown once the band has songs', async () => {
    const repository = createMemoryRepository();
    const band = await ensureBand(repository);
    expect(await isFresh(repository, band)).toBe(true);
    await repository.songs.create({ bandId: band.id, title: 'Basurita' });
    expect(await isFresh(repository, band)).toBe(false);
  });
});
