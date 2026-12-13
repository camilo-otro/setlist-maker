import { MAX_LOGO_LENGTH } from '@setlist/core';

/**
 * The largest a logo is kept: about 400 dpi at its printed size (up to 1.25 in tall), for sharp
 * prints. Flat logos stay well under `MAX_LOGO_LENGTH` at this size; busier ones are made smaller.
 */
export const LOGO_BOX = { width: 2000, height: 500 };

/** A picture's size scaled down, never up, to fit `box`, keeping its shape. */
export function fitWithin(
  size: { width: number; height: number },
  box: { width: number; height: number } = LOGO_BOX,
): { width: number; height: number } {
  const scale = Math.min(1, box.width / size.width, box.height / size.height);
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

/** The file isn't a picture the device can open. */
export class NotAnImageError extends Error {
  override name = 'NotAnImageError';
}

/** Even shrunk, the picture is too big to keep (a photo rather than a logo, say). */
export class LogoTooBigError extends Error {
  override name = 'LogoTooBigError';
}

/** The file as a data URL. */
function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new NotAnImageError());
    reader.readAsDataURL(file);
  });
}

/**
 * Opens the picture from a data URL, not a `blob:` one: the app's Content-Security-Policy (the
 * website's `_headers` and Tauri's config) allows images from `data:` but not `blob:`.
 */
async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = await readAsDataUrl(file);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new NotAnImageError());
    image.src = url;
  });
}

/**
 * A picture as a band logo: scaled down to fit `LOGO_BOX` and saved as a PNG, which keeps a
 * transparent background, as a data URL small enough to sync with the band. A picture still too
 * big at that size is made smaller, and then tried as a JPEG on white.
 */
/** A part of a picture, in its pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How far a channel may stray from the background's colour and still count as background. */
const BACKGROUND_TOLERANCE = 24;

/**
 * Where a picture's content is, in RGBA pixels: everything that isn't its background, taken from
 * its top-left corner (a plain colour, often white, or transparent). Null when the picture is
 * all background.
 */
export function contentBounds(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Box | null {
  const [r, g, b, a] = [pixels[0]!, pixels[1]!, pixels[2]!, pixels[3]!];
  const transparent = a < 16;
  const isContent = (i: number) =>
    transparent
      ? pixels[i + 3]! >= 16
      : pixels[i + 3]! >= 16 &&
        (Math.abs(pixels[i]! - r) > BACKGROUND_TOLERANCE ||
          Math.abs(pixels[i + 1]! - g) > BACKGROUND_TOLERANCE ||
          Math.abs(pixels[i + 2]! - b) > BACKGROUND_TOLERANCE);
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isContent((y * width + x) * 4)) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** The picture without its plain margins, with a sliver of them kept so edges aren't cut. */
function trimmedBox(image: HTMLImageElement, context: CanvasRenderingContext2D): Box {
  const whole = { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight };
  // Looked for at a small size: margins don't need every pixel.
  const small = fitWithin(whole, { width: 400, height: 400 });
  context.canvas.width = small.width;
  context.canvas.height = small.height;
  context.clearRect(0, 0, small.width, small.height);
  context.drawImage(image, 0, 0, small.width, small.height);
  let found: Box | null;
  try {
    found = contentBounds(
      context.getImageData(0, 0, small.width, small.height).data,
      small.width,
      small.height,
    );
  } catch {
    // Some pictures can't be read back (an SVG with outside images, say): keep them whole.
    return whole;
  }
  if (!found) return whole;
  const scale = whole.width / small.width;
  const pad = 1;
  const x = Math.max(0, (found.x - pad) * scale);
  const y = Math.max(0, (found.y - pad) * scale);
  return {
    x,
    y,
    width: Math.min(whole.width, (found.x + found.width + pad) * scale) - x,
    height: Math.min(whole.height, (found.y + found.height + pad) * scale) - y,
  };
}

/**
 * A picture as a band logo: its plain margins trimmed, so the logo itself fills the space it
 * prints in, then scaled down to fit `LOGO_BOX` and saved as a PNG, which keeps a transparent
 * background, as a data URL small enough to sync with the band. A picture still too big at that
 * size is made smaller, and then tried as a JPEG on white.
 */
export async function readLogo(file: Blob): Promise<string> {
  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight) throw new NotAnImageError();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new NotAnImageError();
  const crop = trimmedBox(image, context);

  const draw = (scale: number, background?: string) => {
    const size = fitWithin(crop, {
      width: LOGO_BOX.width * scale,
      height: LOGO_BOX.height * scale,
    });
    canvas.width = size.width;
    canvas.height = size.height;
    context.clearRect(0, 0, size.width, size.height);
    if (background) {
      context.fillStyle = background;
      context.fillRect(0, 0, size.width, size.height);
    }
    context.drawImage(
      image,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      size.width,
      size.height,
    );
  };

  for (const scale of [1, 0.75, 0.5]) {
    draw(scale);
    const png = canvas.toDataURL('image/png');
    if (png.startsWith('data:image/png') && png.length <= MAX_LOGO_LENGTH) return png;
  }
  draw(0.75, '#ffffff');
  const jpeg = canvas.toDataURL('image/jpeg', 0.85);
  if (jpeg.startsWith('data:image/jpeg') && jpeg.length <= MAX_LOGO_LENGTH) return jpeg;
  throw new LogoTooBigError();
}
