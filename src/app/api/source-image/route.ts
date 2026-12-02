import { isAuthed, unauthorized } from "@/lib/auth";
import { sourceImage } from "@/lib/extract";

/** The photo of a recipe's source link, to get the full picture back after cropping (nothing is stored here). */
export const maxDuration = 30;

export async function POST(req: Request) {
  if (!(await isAuthed())) return unauthorized();
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  try {
    const imageUrl = typeof body?.url === "string" ? await sourceImage(body.url) : null;
    return imageUrl ? Response.json({ imageUrl }) : Response.json({ error: "No photo found." }, { status: 404 });
  } catch {
    return Response.json({ error: "Couldn't open the link." }, { status: 400 });
  }
}
