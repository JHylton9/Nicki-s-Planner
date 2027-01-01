import { PHOTO_LIMITS, type PhotoKind } from '../core/model/photos.ts';
import { dimFor } from '../core/plan/background.ts';

const draw = (source: ImageBitmap, width: number, height: number, square = false) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const side = Math.min(source.width, source.height);
  const [x, y, w, h] = square ? [(source.width - side) / 2, (source.height - side) / 2, side, side] : [0, 0, source.width, source.height];
  const ctx = canvas.getContext('2d', { willReadFrequently: canvas.width < 100 })!;
  ctx.imageSmoothingQuality = 'high';
  // Clear areas would turn black in a JPEG.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, x, y, w, h, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
};
const encode = (canvas: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));

/** Redraws a picture small enough to keep. Redrawing also leaves behind where and when it was taken. */
export async function preparePhoto(kind: PhotoKind, file: File): Promise<{ photo: Blob; dim: number }> {
  const source = await createImageBitmap(file).catch(() => null);
  if (!source) throw new Error('unreadable');
  try {
    const limit = PHOTO_LIMITS[kind];
    const small = draw(source, 48, 32);
    const dim = kind === 'background' ? dimFor(small.ctx.getImageData(0, 0, 48, 32).data) : 0;
    const square = kind === 'avatar';
    const longest = square ? Math.min(source.width, source.height) : Math.max(source.width, source.height);
    let scale = Math.min(1, limit.pixels / longest);
    for (let i = 0; i < 6; i++, scale *= 0.8) {
      const { canvas } = square ? draw(source, longest * scale, longest * scale, true) : draw(source, source.width * scale, source.height * scale);
      let photo = await encode(canvas, 'image/webp', 0.82);
      // Safari cannot make WebP and answers with a much larger PNG.
      if (photo?.type !== 'image/webp') photo = await encode(canvas, 'image/jpeg', 0.84);
      if (photo && photo.size <= limit.bytes) return { photo, dim };
    }
    throw new Error('refused');
  } finally {
    source.close();
  }
}
