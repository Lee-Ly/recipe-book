/** Two links to the same page compare equal: no "www", tracking parameters, "#..." or trailing slash. */
export function sourceKey(raw: string): string {
  try {
    const url = new URL(raw.trim());
    for (const name of [...url.searchParams.keys()]) if (/^(utm_|igsh|igshid|fbclid|gclid|mibextid|si$)/i.test(name)) url.searchParams.delete(name);
    url.searchParams.sort();
    const path = url.pathname.replace(/\/+$/, "");
    const query = url.searchParams.toString();
    return `${url.hostname.replace(/^(www|m)\./i, "").toLowerCase()}${path}${query ? `?${query}` : ""}`;
  } catch {
    return "";
  }
}
