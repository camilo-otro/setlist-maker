// @vitest-environment jsdom
import { createMemoryRepository } from '@setlist/storage';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reopenOnGigs } from '../layout/reopen';
import { useWorkspace, WorkspaceProvider } from './WorkspaceProvider';
import type { Workspace } from './workspace';

afterEach(cleanup);

function BandName() {
  const { band } = useWorkspace();
  return (
    <>
      <h1>{band.name}</h1>
      <button type="button" onClick={reopenOnGigs}>
        Reabrir
      </button>
    </>
  );
}

describe('WorkspaceProvider', () => {
  it('reopens on the band joined without reloading, which would lose data kept in memory', async () => {
    const repository = createMemoryRepository();
    const solo = await repository.bands.create({ name: 'Solo' });
    const joined = await repository.bands.create({ name: 'Joined' });
    const workspace = (band: typeof solo): Workspace => ({ repository, band, persistent: false });
    const open = vi.fn(async () => workspace(solo));
    const reopen = vi.fn(async () => workspace(joined));
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, hash: '', reload });

    try {
      render(
        <WorkspaceProvider open={open} reopen={reopen}>
          <BandName />
        </WorkspaceProvider>,
      );
      expect((await screen.findByRole('heading')).textContent).toBe('Solo');

      await userEvent.click(screen.getByRole('button', { name: 'Reabrir' }));
      expect((await screen.findByRole('heading', { name: 'Joined' })).textContent).toBe('Joined');
      expect(window.location.hash).toBe('#/gigs');
      expect(reload).not.toHaveBeenCalled();
      expect(open).toHaveBeenCalledTimes(1);
      expect(reopen).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
