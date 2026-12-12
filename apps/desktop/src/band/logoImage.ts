import { MAX_LOGO_LENGTH } from '@setlist/core';

/** The largest a logo is kept: about 200 dpi at its printed size (up to 1.25 in tall), for sharp prints. */
export const LOGO_BOX = { width: 1000, height: 250 };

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

function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new NotAnImageError());
    image.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

/**
 * A picture as a band logo: scaled down to fit `LOGO_BOX` and saved as a PNG, which keeps a
 * transparent background, as a data URL small enough to sync with the band. A picture still too
 * big at that size is made smaller, and then tried as a JPEG on white.
 */
export async function readLogo(file: Blob): Promise<string> {
  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight) throw new NotAnImageError();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new NotAnImageError();

  const draw = (scale: number, background?: string) => {
    const size = fitWithin(
      { width: image.naturalWidth, height: image.naturalHeight },
      { width: LOGO_BOX.width * scale, height: LOGO_BOX.height * scale },
    );
    canvas.width = size.width;
    canvas.height = size.height;
    context.clearRect(0, 0, size.width, size.height);
    if (background) {
      context.fillStyle = background;
      context.fillRect(0, 0, size.width, size.height);
    }
    context.drawImage(image, 0, 0, size.width, size.height);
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
