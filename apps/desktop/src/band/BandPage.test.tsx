// @vitest-environment jsdom
import type { MemberRole } from '@setlist/core';
import {
  createGig,
  createMemoryRepository,
  EmailCodeError,
  InviteError,
  type Identity,
  type InviteInfo,
  type Repository,
} from '@setlist/storage';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../AppRoutes';
import { MembershipProvider } from '../sharing/MembershipProvider';
import type { Sharing } from '../sharing/sharing';
import { SyncProvider } from '../sharing/SyncProvider';
import { WorkspaceContextProvider } from '../storage/WorkspaceProvider';
import { ensureBand, type Workspace } from '../storage/workspace';
import { openBand } from '../layout/reopen';
import { LogoTooBigError, readLogo } from './logoImage';

afterEach(cleanup);

// The real one draws on a canvas, which jsdom lacks; what it makes is tested in the browser.
vi.mock('./logoImage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./logoImage')>()),
  readLogo: vi.fn(async () => LOGO),
}));
const LOGO = 'data:image/png;base64,iVBORw0KGgo=';

// Opening another band reloads the app; the tests only check which band was asked for.
vi.mock('../layout/reopen', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../layout/reopen')>()),
  openBand: vi.fn(),
}));

const ME = '5f0c6d3a-8a52-4f37-9d55-3c0b7f2f6e11';
const DAVE = '6a1d7e4b-9b63-4048-8e66-4d1c8a3a7f22';
const VERA = '7b2e8f5c-ac74-4159-9f77-5e2d9b4b8a33';

/** The app on a band that's shared, with me (in `myRole`), Dave and Vera as members. */
async function setup(
  { myRole = 'owner', shared = true, path = '/band', overrides = {}, prepare } = {} as {
    myRole?: MemberRole;
    shared?: boolean;
    path?: string;
    overrides?: Partial<Sharing>;
    /** Adds data before the app shows, e.g. other bands. */
    prepare?: (repository: Repository) => Promise<void>;
  },
) {
  const repository = createMemoryRepository();
  const band = await ensureBand(repository);
  const members = await repository.bandMembers.createMany([
    { bandId: band.id, userId: ME, displayName: 'Camilo', role: myRole },
    { bandId: band.id, userId: DAVE, displayName: 'Dave', role: 'editor' },
    {
      bandId: band.id,
      userId: VERA,
      displayName: 'Vera',
      role: myRole === 'owner' ? 'viewer' : 'owner',
    },
  ]);
  const { gig } = await createGig(repository, {
    bandId: band.id,
    title: 'Friday',
    date: '2026-11-07',
  });
  if (shared) await repository.outbox.shareBand(band.id);
  await prepare?.(repository);

  const identity: Identity = {
    current: async () => ({ userId: ME, displayName: 'Camilo' }),
    ensure: async (displayName) => ({ userId: ME, displayName }),
    accessToken: async () => 't',
    linkSecret: async () => 's',
    email: async () => null,
    addEmail: async () => ({ confirmed: false }),
    confirmEmail: async () => {},
    requestSignIn: async () => {},
    confirmSignIn: async () => ({ userId: 'u', displayName: 'x', previous: null }),
  };
  const sharing: Sharing = {
    identity,
    links: {} as Sharing['links'],
    isShared: async () => shared,
    share: async () => {},
    push: async () => ({ sent: 0, rejected: [] }),
    pull: async () => ({ applied: 0, skipped: 0 }),
    playlists: { get: async () => null } as unknown as Sharing['playlists'],
    invites: {
      pending: async () => [],
      create: async () => ({}) as InviteInfo,
      revoke: async () => {},
    },
    previewInvite: async () => null,
    joinBand: async () => ({ bandId: '', role: 'editor' as const }),
    finishSignIn: async () => ({ bandIds: [], retired: 0 }),
    listen: () => () => {},
    ...overrides,
  };
  const workspace: Workspace = { repository, band, persistent: true, identity, sharing };
  render(
    <WorkspaceContextProvider workspace={workspace}>
      <SyncProvider>
        <MembershipProvider>
          <MemoryRouter initialEntries={[path.replace(':gig', gig.id)]}>
            <AppRoutes />
          </MemoryRouter>
        </MembershipProvider>
      </SyncProvider>
    </WorkspaceContextProvider>,
  );
  return { repository, band, members, user: userEvent.setup() };
}

const rows = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent);

describe('Band page', () => {
  it('lists the members, owners first, and marks you', async () => {
    await setup();
    await waitFor(() =>
      expect(rows()).toEqual(['CamiloTúAdministrador', 'DaveEditor', 'VeraSolo lectura']),
    );
  });

  it("lets an owner change someone's role, queued for upload", async () => {
    const { repository, members, user } = await setup();
    await user.click(await screen.findByRole('button', { name: 'Dave' }));
    await user.selectOptions(screen.getByLabelText('Rol'), 'viewer');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(rows()).toContain('DaveSolo lectura'));
    expect((await repository.outbox.pending(10)).map((op) => [op.rowId, op.fields.role])).toEqual([
      [members[1]!.id, 'viewer'],
    ]);
  });

  it('hands over ownership: the new owner first, then you step down', async () => {
    const { repository, members, user } = await setup();
    await user.click(await screen.findByRole('button', { name: 'Dave' }));
    await user.click(screen.getByRole('button', { name: 'Hacer administrador' }));
    expect(screen.getByRole('alert').textContent).toMatch(/pasarás a ser editor/);
    await user.click(
      within(screen.getByRole('alert')).getByRole('button', { name: 'Hacer administrador' }),
    );

    await waitFor(() =>
      expect(rows()).toEqual(['DaveAdministrador', 'CamiloTúEditor', 'VeraSolo lectura']),
    );
    expect((await repository.outbox.pending(10)).map((op) => [op.rowId, op.fields.role])).toEqual([
      [members[1]!.id, 'owner'],
      [members[0]!.id, 'editor'],
    ]);
  });

  it('removes a member after confirming', async () => {
    const { user } = await setup();
    await user.click(await screen.findByRole('button', { name: 'Vera' }));
    await user.click(screen.getByRole('button', { name: 'Quitar' }));
    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Quitar' }));
    await waitFor(() => expect(rows()).toEqual(['CamiloTúAdministrador', 'DaveEditor']));
  });

  it('lets anyone change their own name, and nothing else when not an owner', async () => {
    const { user } = await setup({ myRole: 'editor' });
    expect(await screen.findByRole('button', { name: 'Camilo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Dave' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cambiar nombre' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Camilo' }));
    await user.clear(screen.getByLabelText('Tu nombre'));
    await user.type(screen.getByLabelText('Tu nombre'), 'Cami');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(rows()).toContain('CamiTúEditor'));
  });

  it('explains that a band that isn’t shared is just you', async () => {
    await setup({ shared: false });
    expect(await screen.findByText('Por ahora solo estás tú')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cambiar nombre' })).toBeTruthy();
  });
});

describe('Band logo', () => {
  it('lets an owner add a logo for printed setlists, synced, and remove it', async () => {
    const { repository, band, user } = await setup();
    expect(await screen.findByText(/saldrá arriba en los setlists impresos/)).toBeTruthy();
    const file = new File(['x'], 'logo.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Imagen del logo'), file);

    const image = await screen.findByRole('img', { name: `Logo de ${band.name}` });
    expect(image.getAttribute('src')).toBe(LOGO);
    expect(vi.mocked(readLogo)).toHaveBeenCalledWith(file);
    expect((await repository.bands.get(band.id))!.logo).toBe(LOGO);
    expect((await repository.outbox.pending(10)).map((op) => op.fields.logo)).toEqual([LOGO]);

    await user.click(screen.getByRole('button', { name: 'Quitar logo' }));
    await waitFor(() => expect(screen.queryByRole('img', { name: /^Logo de/ })).toBeNull());
    expect((await repository.bands.get(band.id))!.logo).toBeNull();
  });

  it('says when a picture is too big to keep', async () => {
    const { user } = await setup();
    vi.mocked(readLogo).mockRejectedValueOnce(new LogoTooBigError());
    await user.upload(
      await screen.findByLabelText('Imagen del logo'),
      new File(['x'], 'photo.jpg', { type: 'image/jpeg' }),
    );
    expect((await screen.findByRole('alert')).textContent).toMatch(/pesa demasiado/);
  });

  it("isn't offered to editors", async () => {
    await setup({ myRole: 'editor' });
    await screen.findByRole('button', { name: 'Camilo' });
    expect(screen.queryByLabelText('Imagen del logo')).toBeNull();
  });
});

describe('Viewers', () => {
  it('see the library without ways to change it', async () => {
    await setup({ myRole: 'viewer', path: '/library' });
    await screen.findByRole('heading', { name: 'Repertorio' });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Agregar canción' })).toBeNull(),
    );
    expect(screen.queryByRole('button', { name: 'Importar CSV' })).toBeNull();
  });

  it('see a setlist without ways to change it', async () => {
    await setup({ myRole: 'viewer', path: '/gigs/:gig' });
    await screen.findByRole('heading', { name: 'Friday' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Agregar set' })).toBeNull());
    expect(screen.queryByRole('button', { name: 'Editar detalles' })).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'Repertorio' })).toBeNull();
    expect(document.querySelector('.setlist-editor--readonly')).toBeTruthy();
  });

  it('can’t rename the band from the sidebar', async () => {
    await setup({ myRole: 'viewer', path: '/gigs' });
    await screen.findByRole('heading', { name: 'Toques' });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Cambiar nombre/ })).toBeNull(),
    );
  });
});

const INVITE: InviteInfo = {
  id: 'i1',
  role: 'editor',
  expiresAt: '2026-10-26T12:00:00.000Z',
  maxUses: 5,
  useCount: 1,
  url: 'https://setlist.rockthehouse.app/#join=abcdefghijklmnopqrstuvwxyz',
};

describe('Invites', () => {
  it('lets an owner make an invite link and see it among the pending ones', async () => {
    const pending: InviteInfo[] = [];
    const create = vi.fn(async () => {
      pending.push(INVITE);
      return INVITE;
    });
    const { band, user } = await setup({
      overrides: {
        invites: { pending: async () => [...pending], create, revoke: async () => {} },
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Invitar' }));
    await user.selectOptions(screen.getByLabelText('El enlace dura'), '30');
    await user.selectOptions(screen.getByLabelText('Se puede usar'), '5');
    await user.click(screen.getByRole('button', { name: 'Crear enlace' }));

    expect((await screen.findByLabelText<HTMLInputElement>('Enlace de invitación')).value).toBe(
      INVITE.url,
    );
    expect(create).toHaveBeenCalledWith(band.id, { role: 'editor', days: 30, maxUses: 5 });
    await user.click(screen.getByRole('button', { name: 'Listo' }));
    const list = within(await screen.findByRole('region', { name: 'Invitaciones pendientes' }));
    expect(list.getByText(/Editor · 1 de 5 usos · hasta el 26 de oct de 2026/)).toBeTruthy();
  });

  it('turns a pending invite off', async () => {
    let pending = [INVITE];
    const revoke = vi.fn(async () => {
      pending = [];
    });
    const { user } = await setup({
      overrides: { invites: { pending: async () => pending, create: async () => INVITE, revoke } },
    });
    const list = within(await screen.findByRole('region', { name: 'Invitaciones pendientes' }));
    await user.click(list.getByRole('button', { name: 'Desactivar' }));
    expect(revoke).toHaveBeenCalledWith('i1');
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Invitaciones pendientes' })).toBeNull(),
    );
  });

  it("isn't offered to editors", async () => {
    await setup({ myRole: 'editor' });
    await screen.findByText('Dave');
    expect(screen.queryByRole('button', { name: 'Invitar' })).toBeNull();
  });

  it('puts a band that isn’t online yet online first, asking for your name', async () => {
    const calls: string[] = [];
    let signedIn: { userId: string; displayName: string } | null = null;
    const { identity } = accountIdentity({ email: null });
    const { band, user } = await setup({
      shared: false,
      overrides: {
        identity: { ...identity, current: async () => signedIn },
        share: async (displayName) => {
          signedIn = { userId: ME, displayName };
          calls.push(`share as ${displayName}`);
        },
        invites: {
          pending: async () => [],
          create: async (bandId, options) => {
            calls.push(`invite ${bandId} ${JSON.stringify(options)}`);
            return INVITE;
          },
          revoke: async () => {},
        },
      },
    });
    expect(await screen.findByText(/Usa Invitar para mandarle a la banda un enlace/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Invitar' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Se puede usar').value).toBe('10');
    await user.type(await screen.findByLabelText('Tu nombre'), 'Camilo');
    await user.click(screen.getByRole('button', { name: 'Crear enlace' }));

    expect((await screen.findByLabelText<HTMLInputElement>('Enlace de invitación')).value).toBe(
      INVITE.url,
    );
    expect(calls).toEqual([
      'share as Camilo',
      `invite ${band.id} {"role":"editor","days":7,"maxUses":10}`,
    ]);
  });
});

describe('Joining a band', () => {
  const preview = {
    band: 'The Rock House',
    role: 'viewer' as const,
    invitedBy: 'Juan',
    expiresAt: '2026-10-26T12:00:00Z',
    status: 'open' as const,
  };

  it('shows what the invite offers, then joins with your name and reopens on the band', async () => {
    const joinBand = vi.fn(async () => ({ bandId: 'b2', role: 'viewer' as const }));
    const { user } = await setup({
      shared: false,
      overrides: { previewInvite: async () => preview, joinBand },
    });
    await user.click(await screen.findByRole('button', { name: 'Unirse a una banda' }));
    await user.type(
      screen.getByLabelText('Enlace de invitación'),
      'https://setlist.rockthehouse.app/#join=abcdefghijklmnopqrstuvwxyz',
    );
    await user.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByText(/Juan te invitó a unirte/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Tu nombre').value).toBe('Camilo');
    await user.click(screen.getByRole('button', { name: 'Unirse a The Rock House' }));
    expect(joinBand).toHaveBeenCalledWith('abcdefghijklmnopqrstuvwxyz', 'Camilo');
    expect(await screen.findByText('Abriendo la banda…')).toBeTruthy();
  });

  it('starts from an invite opened on the phone, without pasting', async () => {
    const previewInvite = vi.fn(async () => preview);
    await setup({
      shared: false,
      path: '/join/abcdefghijklmnopqrstuvwxyz',
      overrides: { previewInvite },
    });
    expect(await screen.findByText(/Juan te invitó a unirte/)).toBeTruthy();
    expect(previewInvite).toHaveBeenCalledWith('abcdefghijklmnopqrstuvwxyz');
    expect(screen.getByRole('button', { name: 'Unirse a The Rock House' })).toBeTruthy();
  });

  it('explains links that are wrong, closed or refused', async () => {
    let status: 'open' | 'expired' = 'expired';
    const { user } = await setup({
      shared: false,
      overrides: {
        previewInvite: async () => ({ ...preview, status }),
        joinBand: async () => {
          throw new InviteError(
            'Esta invitación ya se usó todas las veces posibles. Pide una nueva.',
          );
        },
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Unirse a una banda' }));
    await user.type(screen.getByLabelText('Enlace de invitación'), 'not a link');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByText('Pega el enlace de invitación que te enviaron')).toBeTruthy();

    await user.clear(screen.getByLabelText('Enlace de invitación'));
    await user.type(screen.getByLabelText('Enlace de invitación'), 'abcdefghijklmnopqrstuvwxyz');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Esta invitación ya venció. Pide una nueva.')).toBeTruthy();

    status = 'open';
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(await screen.findByRole('button', { name: 'Unirse a The Rock House' }));
    expect(
      await screen.findByText(
        'Esta invitación ya se usó todas las veces posibles. Pide una nueva.',
      ),
    ).toBeTruthy();
  });
});

/** An identity whose email can be added, like the real one, and that records what it was asked. */
function accountIdentity(start: { email: string | null }) {
  let email = start.email;
  const calls: string[] = [];
  const identity: Identity = {
    current: async () => ({ userId: ME, displayName: 'Camilo' }),
    ensure: async (displayName) => ({ userId: ME, displayName }),
    accessToken: async () => 't',
    linkSecret: async () => 's',
    email: async () => email,
    addEmail: async (to) => {
      calls.push(`add ${to}`);
      return { confirmed: false };
    },
    confirmEmail: async (to, code) => {
      if (code !== '123456') throw new EmailCodeError('Ese código no es correcto o ya venció.');
      calls.push(`confirm ${to}`);
      email = to;
    },
    requestSignIn: async (to) => void calls.push(`request ${to}`),
    confirmSignIn: async (to) => {
      calls.push(`sign in ${to}`);
      return { userId: ME, displayName: 'Camilo', previous: { userId: VERA, accessToken: 'old' } };
    },
  };
  return { identity, calls };
}

describe('Your account', () => {
  it('adds an email to this sign-in with a code, and then says who is signed in', async () => {
    const { identity, calls } = accountIdentity({ email: null });
    const { user } = await setup({ overrides: { identity } });
    const account = within(await screen.findByRole('region', { name: 'Tu cuenta' }));
    expect(account.getByText(/solo funciona en este dispositivo/)).toBeTruthy();
    // The band's only owner hears what's at stake.
    expect((await account.findByText(/eres el único administrador/)).textContent).toMatch(
      /nadie podrá administrar la banda/,
    );

    await user.click(account.getByRole('button', { name: 'Agregar tu correo' }));
    await user.type(screen.getByLabelText('Correo'), 'camilo@example.com');
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    expect(await screen.findByText(/Enviamos un código de 6 dígitos a/)).toBeTruthy();

    await user.type(screen.getByLabelText('Código'), '000000');
    await user.click(screen.getByRole('button', { name: 'Agregar correo' }));
    expect(await screen.findByText(/no es correcto/)).toBeTruthy();

    await user.clear(screen.getByLabelText('Código'));
    await user.type(screen.getByLabelText('Código'), '123 456');
    await user.click(screen.getByRole('button', { name: 'Agregar correo' }));
    expect(await account.findByText('camilo@example.com')).toBeTruthy();
    expect(calls).toEqual(['add camilo@example.com', 'confirm camilo@example.com']);
    expect(account.queryByRole('button', { name: 'Agregar tu correo' })).toBeNull();
  });

  it('signs this device in with an email, then cleans up and fetches the bands', async () => {
    const { identity, calls } = accountIdentity({ email: null });
    const finishSignIn = vi.fn(async () => ({ bandIds: ['b1'], retired: 1 }));
    const { user } = await setup({ overrides: { identity, finishSignIn } });
    const account = within(await screen.findByRole('region', { name: 'Tu cuenta' }));

    await user.click(account.getByRole('button', { name: 'Iniciar sesión con correo' }));
    await user.type(screen.getByLabelText('Correo'), 'camilo@example.com');
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    await user.type(await screen.findByLabelText('Código'), '654321');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    await waitFor(() =>
      expect(finishSignIn).toHaveBeenCalledWith({ userId: VERA, accessToken: 'old' }),
    );
    expect(calls).toEqual(['request camilo@example.com', 'sign in camilo@example.com']);
  });

  it('checks the email before sending anything', async () => {
    const { identity, calls } = accountIdentity({ email: null });
    const { user } = await setup({ overrides: { identity } });
    await user.click(await screen.findByRole('button', { name: 'Agregar tu correo' }));
    await user.type(screen.getByLabelText('Correo'), 'not an email');
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    expect(screen.getByText('Eso no parece un correo electrónico.')).toBeTruthy();
    expect(calls).toEqual([]);
  });
});

describe('Band switcher', () => {
  it('lists the bands on this device and opens another one', async () => {
    let otherId = '';
    const { band, user } = await setup({
      prepare: async (repository) => {
        const other = await repository.bands.create({ name: 'Los Otros' });
        await repository.outbox.shareBand(other.id);
        otherId = other.id;
        // An empty band nobody started on, like the one made on first launch, isn't offered.
        await repository.bands.create({ name: 'Mi banda vacía' });
      },
    });

    const list = within(await screen.findByRole('region', { name: 'Tus bandas' }));
    expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Los OtrosAbrir',
      `${band.name}Abierta`,
    ]);
    await user.click(list.getByRole('button', { name: 'Abrir Los Otros' }));
    expect(vi.mocked(openBand)).toHaveBeenCalledWith(otherId);
  });

  it('stays out of the way with only one band', async () => {
    await setup();
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.queryByRole('region', { name: 'Tus bandas' })).toBeNull();
  });
});
