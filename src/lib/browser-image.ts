// Photo handling in the browser (only imported by client components).

const MAX_SIDE = 1600;
/** Files under this are sent as they are. The host refuses uploads over about 4.5 MB. */
const SMALL_BYTES = 800 * 1024;

export function canvasToFile(canvas: HTMLCanvasElement): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(new File([blob], "photo.jpg", { type: "image/jpeg" })) : reject(new Error("no image"))), "image/jpeg", 0.85);
  });
}

/** Makes a heavy photo lighter before it is uploaded. Returns the original when it can't be read or is already light. */
export async function shrinkFile(file: File): Promise<File> {
  if (file.type === "image/gif" || file.size <= SMALL_BYTES) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const smaller = await canvasToFile(canvas);
    return smaller.size < file.size ? smaller : file;
  } catch {
    return file;
  }
}
