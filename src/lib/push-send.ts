import * as webpush from "web-push";
import { takeDuePushTimers } from "./store";

/** Sends the notification of every timer whose time has come. Returns how many were sent. */
export async function sendDueTimers(): Promise<number> {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) throw new Error("VAPID keys are not set");
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://recipe-book-jy8o.vercel.app", pub, priv);

  const due = await takeDuePushTimers(Date.now());
  let sent = 0;
  await Promise.all(
    due.map(async (row) => {
      try {
        await webpush.sendNotification(row.subscription, JSON.stringify({ title: "Timer done", body: row.label, tag: row.timerId }), { TTL: 600, urgency: "high" });
        sent++;
      } catch (err) {
        // 404 / 410: the phone no longer has this subscription. Anything else is not retried: a late alarm is worse than none.
        console.error("Timer notification failed:", err instanceof Error ? err.message : err);
      }
    }),
  );
  return sent;
}
