// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { chooseBand, chosenBand } from './chosenBand';

afterEach(() => localStorage.clear());

describe('chosenBand', () => {
  it('remembers the band to open, and forgets it', () => {
    expect(chosenBand()).toBeNull();
    chooseBand('b2');
    expect(chosenBand()).toBe('b2');
    chooseBand(null);
    expect(chosenBand()).toBeNull();
  });
});
