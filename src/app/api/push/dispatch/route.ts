import { timingSafeEqual } from "node:crypto";
import { sendDueTimers } from "@/lib/push-send";

export const maxDuration = 30;

function allowed(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called every few seconds by the database's scheduler (supabase/timer-push.sql), only when a timer is due. */
async function handle(request: Request) {
  if (!allowed(request)) return Response.json({ error: "Not allowed" }, { status: 401 });
  return Response.json({ sent: await sendDueTimers() });
}

export const POST = handle;
export const GET = handle;
