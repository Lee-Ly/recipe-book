import { isAuthed, unauthorized } from "@/lib/auth";
import { removePushTimer, savePushTimer } from "@/lib/store";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The page tells the server when a timer will ring, so the phone gets a notification even when the page is closed or the
 * phone is locked. `endsAt: null` (paused, finished, dismissed) cancels it. Owner only.
 */
export async function POST(request: Request) {
  if (!(await isAuthed())) return unauthorized();
  const body = (await request.json().catch(() => null)) as {
    subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
    timerId?: unknown;
    label?: unknown;
    endsAt?: unknown;
  } | null;
  const sub = body?.subscription;
  const endpoint = sub?.endpoint;
  if (!body || typeof endpoint !== "string" || !endpoint.startsWith("https://") || endpoint.length > 1000) return Response.json({ error: "Bad subscription" }, { status: 400 });
  if (typeof body.timerId !== "string" || !body.timerId || body.timerId.length > 100) return Response.json({ error: "Bad timer" }, { status: 400 });

  const endsAt = typeof body.endsAt === "number" && Number.isFinite(body.endsAt) ? body.endsAt : null;
  if (endsAt == null || endsAt <= Date.now() - 5000) {
    await removePushTimer(endpoint, body.timerId);
    return Response.json({ ok: true });
  }
  if (typeof sub?.keys?.p256dh !== "string" || typeof sub.keys.auth !== "string") return Response.json({ error: "Bad subscription" }, { status: 400 });
  if (endsAt > Date.now() + DAY_MS) return Response.json({ error: "Timer too long" }, { status: 400 });
  await savePushTimer({
    endpoint,
    timerId: body.timerId,
    subscription: { endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
    label: typeof body.label === "string" ? body.label.slice(0, 120) : "",
    endsAt,
  });
  return Response.json({ ok: true });
}
