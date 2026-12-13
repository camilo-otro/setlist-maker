import { describe, expect, it } from 'vitest';
import { contentBounds, fitWithin, padBox } from './logoImage';

/** A `width`×`height` picture of `background`, with `content` painted over the box `at`. */
function picture(
  width: number,
  height: number,
  background: number[],
  content: number[],
  at: { x: number; y: number; width: number; height: number },
) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const inside = x >= at.x && x < at.x + at.width && y >= at.y && y < at.y + at.height;
      pixels.set(inside ? content : background, (y * width + x) * 4);
    }
  }
  return pixels;
}

describe('contentBounds', () => {
  it('finds a logo inside wide white margins', () => {
    const at = { x: 3, y: 6, width: 10, height: 4 };
    expect(
      contentBounds(picture(16, 16, [255, 255, 255, 255], [51, 77, 102, 255], at), 16, 16),
    ).toEqual(at);
  });

  it('finds a logo on a transparent background', () => {
    const at = { x: 0, y: 2, width: 5, height: 3 };
    expect(contentBounds(picture(8, 8, [0, 0, 0, 0], [0, 0, 0, 255], at), 8, 8)).toEqual(at);
  });

  it('treats off-white specks from compression as margin', () => {
    const pixels = picture(8, 8, [255, 255, 255, 255], [0, 0, 0, 255], {
      x: 2,
      y: 2,
      width: 2,
      height: 2,
    });
    pixels.set([250, 248, 252, 255], (7 * 8 + 7) * 4);
    expect(contentBounds(pixels, 8, 8)).toEqual({ x: 2, y: 2, width: 2, height: 2 });
  });

  it('finds nothing in a blank picture', () => {
    expect(
      contentBounds(
        picture(4, 4, [255, 255, 255, 255], [], { x: 0, y: 0, width: 0, height: 0 }),
        4,
        4,
      ),
    ).toBeNull();
  });
});

describe('fitWithin', () => {
  it('keeps a logo’s own resolution, scaling only very large pictures down', () => {
    expect(fitWithin({ width: 1964, height: 1155 })).toEqual({ width: 1964, height: 1155 });
    expect(fitWithin({ width: 8000, height: 6000 })).toEqual({ width: 4000, height: 3000 });
    expect(fitWithin({ width: 2000, height: 1000 }, { width: 500, height: 500 })).toEqual({
      width: 500,
      height: 250,
    });
  });
});

describe('padBox', () => {
  it('grows a box by a few pixels, staying inside the picture', () => {
    expect(padBox({ x: 5, y: 5, width: 10, height: 10 }, 1, 100, 100)).toEqual({
      x: 4,
      y: 4,
      width: 12,
      height: 12,
    });
    expect(padBox({ x: 0, y: 2, width: 100, height: 8 }, 1, 100, 10)).toEqual({
      x: 0,
      y: 1,
      width: 100,
      height: 9,
    });
  });
});
