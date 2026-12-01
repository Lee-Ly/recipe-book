import { isAuthed, unauthorized } from "@/lib/auth";
import { parsePublicUrl, safeFetch } from "@/lib/safe-fetch";
import { shrinkImage } from "@/lib/shrink-image";
import { extensionForType } from "@/lib/store";

/**
 * Gives the owner's editor a photo found on a recipe page, from our own address, so it can be cropped
 * (a browser does not allow editing a picture that comes from another site).
 */
export async function GET(req: Request) {
  if (!(await isAuthed())) return unauthorized();
  try {
    const res = await safeFetch(parsePublicUrl(new URL(req.url).searchParams.get("url") ?? ""));
    const ext = extensionForType(res.headers.get("content-type") ?? "");
    if (!res.ok || !ext) return new Response("Not a photo", { status: 400 });
    const image = await shrinkImage(Buffer.from(await res.arrayBuffer()), ext);
    const type = image.ext === "jpg" ? "image/jpeg" : `image/${image.ext}`;
    return new Response(new Uint8Array(image.data), { headers: { "content-type": type, "cache-control": "private, no-store" } });
  } catch {
    return new Response("Couldn't load the photo", { status: 400 });
  }
}
