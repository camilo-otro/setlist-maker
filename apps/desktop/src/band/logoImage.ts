import { MAX_LOGO_LENGTH } from '@setlist/core';

/**
 * The longest side a logo is worked on at. Logos keep their own resolution up to this; larger
 * pictures (a camera photo, say) are scaled down first, so trimming and saving stay quick.
 */
export const MAX_SIDE = 4000;

/** SVGs have no pixels of their own: they're drawn this large on their longest side. */
export const SVG_SIDE = 2000;

/** A picture's size scaled down, never up, to fit `box`, keeping its shape. */
export function fitWithin(
  size: { width: number; height: number },
  box: { width: number; height: number } = { width: MAX_SIDE, height: MAX_SIDE },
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

/** A part of a picture, in its pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How far a channel may stray from the background's colour and still count as background. */
const BACKGROUND_TOLERANCE = 24;
/** Below this opacity a pixel is background: the faint haze some exports leave around a logo. */
const MIN_ALPHA = 8;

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
  const transparent = a < MIN_ALPHA;
  const isContent = (i: number) =>
    transparent
      ? pixels[i + 3]! >= MIN_ALPHA
      : pixels[i + 3]! >= MIN_ALPHA &&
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

/** `box` grown by `pad` pixels on each side, inside a `width`×`height` picture. */
export function padBox(box: Box, pad: number, width: number, height: number): Box {
  const x = Math.max(0, box.x - pad);
  const y = Math.max(0, box.y - pad);
  return {
    x,
    y,
    width: Math.min(width, box.x + box.width + pad) - x,
    height: Math.min(height, box.y + box.height + pad) - y,
  };
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new NotAnImageError();
  return { canvas, context };
}

/**
 * A picture as a band logo, as a PNG data URL small enough to sync with the band: its plain
 * margins (white or transparent) trimmed, so the logo itself fills the space it prints in, at the
 * picture's own resolution and with its transparency. A logo too big to keep at full size is
 * scaled down only as far as it needs; a JPEG on white is the last resort.
 */
export async function readLogo(file: Blob): Promise<string> {
  const image = await loadImage(file);
  const natural = { width: image.naturalWidth, height: image.naturalHeight };
  if (!natural.width || !natural.height) throw new NotAnImageError();
  const longest = Math.max(natural.width, natural.height);
  const size =
    file.type === 'image/svg+xml'
      ? {
          width: Math.max(1, Math.round((natural.width * SVG_SIDE) / longest)),
          height: Math.max(1, Math.round((natural.height * SVG_SIDE) / longest)),
        }
      : fitWithin(natural);

  // The whole picture, at the size it's kept at.
  const whole = canvasOf(size.width, size.height);
  whole.context.drawImage(image, 0, 0, size.width, size.height);
  let crop: Box = { x: 0, y: 0, ...size };
  try {
    const found = contentBounds(
      whole.context.getImageData(0, 0, size.width, size.height).data,
      size.width,
      size.height,
    );
    // A pixel of margin is kept, so antialiased edges aren't cut.
    if (found) crop = padBox(found, 1, size.width, size.height);
  } catch {
    // Some pictures can't be read back (an SVG with outside images, say): kept whole.
  }

  const encode = (scale: number, type: 'image/png' | 'image/jpeg') => {
    const out = canvasOf(
      Math.max(1, Math.round(crop.width * scale)),
      Math.max(1, Math.round(crop.height * scale)),
    );
    if (type === 'image/jpeg') {
      out.context.fillStyle = '#ffffff';
      out.context.fillRect(0, 0, out.canvas.width, out.canvas.height);
    }
    out.context.drawImage(
      whole.canvas,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      out.canvas.width,
      out.canvas.height,
    );
    return out.canvas.toDataURL(type, 0.9);
  };
  const fits = (url: string, type: string) =>
    url.startsWith(`data:${type};`) && url.length <= MAX_LOGO_LENGTH;

  // A PNG's size goes roughly with its area: each try scales to what should fit, with room.
  let scale = 1;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const png = encode(scale, 'image/png');
    if (fits(png, 'image/png')) return png;
    scale *= Math.min(0.9, Math.sqrt(MAX_LOGO_LENGTH / png.length) * 0.95);
  }
  const jpeg = encode(Math.max(scale, 0.25), 'image/jpeg');
  if (fits(jpeg, 'image/jpeg')) return jpeg;
  throw new LogoTooBigError();
}
