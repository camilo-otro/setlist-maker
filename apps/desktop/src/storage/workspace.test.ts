// @vitest-environment jsdom
import { createGig, createMemoryRepository } from '@setlist/storage';
import { describe, expect, it } from 'vitest';
import { chooseBand } from './chosenBand';
import {
  DEFAULT_BAND_NAME,
  ensureBand,
  openWorkspace,
  reopenWorkspace,
  switchableBands,
} from './workspace';

describe('ensureBand', () => {
  it('creates a band on first launch and reuses it afterwards', async () => {
    const repository = createMemoryRepository();
    const first = await ensureBand(repository);
    const second = await ensureBand(repository);

    expect(first.name).toBe(DEFAULT_BAND_NAME);
    expect(second).toEqual(first);
    expect(await repository.bands.list()).toHaveLength(1);
  });

  it('opens on the band most recently shared or joined', async () => {
    const repository = createMemoryRepository();
    const solo = await ensureBand(repository);
    const joined = await repository.bands.create({ name: 'Joined band' });
    expect((await ensureBand(repository)).id).toBe(solo.id);

    await repository.outbox.shareBand(joined.id);
    expect((await ensureBand(repository)).id).toBe(joined.id);
    await repository.outbox.shareBand(solo.id);
    expect((await ensureBand(repository)).id).toBe(solo.id);
  });

  it('opens on the band chosen in the switcher, if it is still on the device', async () => {
    const repository = createMemoryRepository();
    const solo = await ensureBand(repository);
    const joined = await repository.bands.create({ name: 'Joined band' });
    await repository.outbox.shareBand(joined.id);

    expect((await ensureBand(repository, solo.id)).id).toBe(solo.id);
    expect((await ensureBand(repository, 'gone')).id).toBe(joined.id);
    expect((await ensureBand(repository, null)).id).toBe(joined.id);
  });

  it('never creates two bands when called at the same time', async () => {
    const repository = createMemoryRepository();
    const [a, b] = await Promise.all([ensureBand(repository), ensureBand(repository)]);
    expect(a.id).toBe(b.id);
    expect(await repository.bands.list()).toHaveLength(1);
  });
});

describe('switchableBands', () => {
  it('lists the bands by name, leaving out empty ones but never the open one', async () => {
    const repository = createMemoryRepository();
    const empty = await ensureBand(repository);
    const zebra = await repository.bands.create({ name: 'Zebra' });
    const alpha = await repository.bands.create({ name: 'alpha' });
    await repository.outbox.shareBand(zebra.id);
    await createGig(repository, { bandId: alpha.id, title: 'Friday', date: '2026-11-07' });

    const names = async (openId: string) =>
      (await switchableBands(repository, openId)).map((band) => band.name);
    expect(await names(zebra.id)).toEqual(['alpha', 'Zebra']);
    expect(await names(empty.id)).toEqual(['alpha', DEFAULT_BAND_NAME, 'Zebra']);
  });
});

describe('openWorkspace', () => {
  it('uses in-memory storage outside Tauri and opens only once', async () => {
    const workspace = await openWorkspace();
    expect(workspace.persistent).toBe(false);
    expect(workspace.band.name).toBe(DEFAULT_BAND_NAME);
    expect(await openWorkspace()).toBe(workspace);
  });

  it('reopens on another band without losing what storage holds in memory', async () => {
    const first = await openWorkspace();
    const joined = await first.repository.bands.create({ name: 'Joined band' });
    await first.repository.outbox.shareBand(joined.id);

    const reopened = await reopenWorkspace();
    expect(reopened.repository).toBe(first.repository);
    expect(reopened.band.id).toBe(joined.id);
    expect(reopened.fresh).toBe(false);
    expect(await openWorkspace()).toBe(reopened);

    // A band chosen in the switcher wins.
    chooseBand(first.band.id);
    try {
      expect((await reopenWorkspace()).band.id).toBe(first.band.id);
    } finally {
      chooseBand(null);
    }
  });
});
