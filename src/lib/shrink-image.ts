import sharp from "sharp";

/** Photos are shown at phone width, so this is plenty. */
const MAX_SIDE = 1600;
/** A photo this small is kept exactly as it came. */
const SMALL_BYTES = 800 * 1024;

/** Makes a heavy photo lighter (smaller, JPEG). GIFs and already light photos are returned unchanged. */
export async function shrinkImage(data: Buffer, ext: string): Promise<{ data: Buffer; ext: string }> {
  if (ext === "gif") return { data, ext };
  const meta = await sharp(data).metadata();
  if (data.length <= SMALL_BYTES && Math.max(meta.width ?? 0, meta.height ?? 0) <= MAX_SIDE) return { data, ext };
  const out = await sharp(data)
    .rotate() // keep the phone's orientation
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 82 })
    .toBuffer();
  return { data: out, ext: "jpg" };
}
