/**
 * Two links to the same page compare equal: no "www", no "#...", no trailing slash, and nothing after the "?"
 * (that part is tracking and can change). An Instagram post is its code alone, so /p/ and /reel/ and a username
 * in the path are the same post.
 */
export function sourceKey(raw: string): string {
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.replace(/^(www|m)\./i, "").toLowerCase();
    if (host === "instagram.com") {
      const code = /\/(?:p|reels?|tv)\/([\w-]+)/.exec(url.pathname)?.[1];
      if (code) return `instagram.com/p/${code}`;
    }
    return `${host}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "";
  }
}
