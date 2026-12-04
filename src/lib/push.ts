// Browser side of the timer notifications: the phone's subscription, and telling the server when a timer rings.
// Only imported by client code.

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

let cached: Promise<PushSub | null> | null = null;

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export const pushSupported = (): boolean => typeof window !== "undefined" && !!PUBLIC_KEY && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/**
 * The phone's subscription, asking for permission the first time. Call it from a tap (starting a timer): browsers only show the
 * permission question after a tap. Null when notifications are unsupported or refused.
 */
export function ensurePush(): Promise<PushSub | null> {
  if (!pushSupported()) return Promise.resolve(null);
  // A refusal is not cached, so a later tap can ask again (the browser itself remembers a "Block").
  cached ??= (async () => {
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") return null;
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY!) }));
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return null;
    return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } };
  })().catch(() => null);
  const result = cached;
  void result.then((s) => {
    if (!s) cached = null;
  });
  return result;
}

/** Tells the server when a timer rings (`endsAt` in ms), or cancels it with null. Failures are ignored: the page still rings while open. */
export async function syncTimerPush(timerId: string, label: string, endsAt: number | null): Promise<void> {
  const sub = await ensurePush();
  if (!sub) return;
  try {
    await fetch("/api/push/timer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subscription: sub, timerId, label, endsAt }) });
  } catch {
    /* offline */
  }
}
