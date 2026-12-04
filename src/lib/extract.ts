import { parseWithRules, restoreNameOrder, restoreSecondAmounts } from "./fallback-parser";
import { nearestPan } from "./pan";
import { geminiConfigured, structureWithGemini } from "./gemini";
import { getTaxonomy } from "./store";
import { parsePage, type PageInfo } from "./page-parse";
import { isSocialHost, parsePublicUrl, safeFetch } from "./safe-fetch";
import type { ExtractResult } from "./types";

/** Instagram wraps the caption: `431 likes, 71 comments - user on Nov 10, 2026: "caption"`. */
function cleanSocialCaption(description: string): string {
  const m = /:\s*["“]([\s\S]*)["”]\.?\s*$/.exec(description);
  return (m?.[1] ?? description).trim();
}

/**
 * A Facebook video's "title" is the whole post: `6.9K views · 7.4K reactions | text... | Page name`.
 * `text` is the post without those two ends, `title` the dish name from its first line.
 */
function readFacebookTitle(raw: string): { text: string; title: string; author: string } {
  const noCounts = raw
    .replace(/[‎‏]/g, "")
    .replace(/^[^|\n]*(?:views|reactions|comments|shares|צפיות|רגשות|תגובות|שיתופים)[^|\n]*\|\s*/i, "");
  // The page's name is the last part after "|": "... תהנו | Gal Shemo".
  const page = /\s*\|\s*([^|\n]{1,60})$/.exec(noCounts);
  const text = noCounts.replace(/\s*\|[^|\n]{1,60}$/, "").trim();
  return { text, title: dishName(text), author: page?.[1].trim() ?? "" };
}

/** The dish name from a post's first line: it usually comes before a dash or the end of the first sentence. */
function dishName(text: string): string {
  const firstLine = text.split("\n").find((l) => l.trim()) ?? "";
  const title = firstLine.split(/\s+[–—-]\s+|\s*\|\s*|[!?.](?:\s|$)/)[0].trim();
  return (title || firstLine).slice(0, 80).trim();
}

/**
 * Instagram's page title is `Name | Hebrew name on Instagram: "the caption"`, and the description holds the same
 * caption again. The post is the longer of the two, once.
 */
function readInstagramPost(title: string, description: string): { text: string; title: string } {
  const marks = /[‎‏]/g;
  const inTitle = /(?:on Instagram|באינסטגרם)\s*:\s*["“]([\s\S]*?)["”]?\s*$/.exec(title.replace(marks, ""))?.[1]?.trim() ?? "";
  const inDescription = cleanSocialCaption(description.replace(marks, ""));
  const text = inTitle.length >= inDescription.length ? inTitle : inDescription;
  return { text, title: dishName(text) };
}

/** The Instagram name, or the recipe's author or website, when it can be told. Empty otherwise (the owner can type it). */
function guessAuthor(url: URL | null, page: PageInfo | null): string {
  if (!url) return "";
  const host = url.hostname.replace(/^www\./, "");
  if (/(^|\.)instagram\.com$/.test(host)) {
    // "431 likes, 71 comments - user on Nov 10, 2026:" (in a Hebrew page: "- user ב-November 21, 2026:")
    const m = /[-–]\s*([\w.]+)\s+(?:on|ב-)\s*[A-Z][a-z]+\s+\d/.exec((page?.description ?? "").replace(/[‎‏]/g, ""));
    return m ? m[1] : "";
  }
  return isSocialHost(url.hostname) ? "" : page?.author || host;
}

/**
 * An Instagram video's preview picture has a play button drawn on it. The post's "media" address gives the same
 * cover without it. Instagram doesn't promise this address, so null (keep the preview picture) when it fails.
 */
async function instagramCover(url: URL): Promise<string | null> {
  if (!/(^|\.)instagram\.com$/i.test(url.hostname)) return null;
  const code = /\/(?:p|reels?|tv)\/([\w-]+)/.exec(url.pathname)?.[1];
  if (!code) return null;
  try {
    const res = await safeFetch(new URL(`https://www.instagram.com/p/${code}/media/?size=l`), 6000);
    await res.body?.cancel();
    return res.ok && res.headers.get("content-type")?.startsWith("image/") ? res.url : null;
  } catch {
    return null;
  }
}

/** The photo of a link's page (for an Instagram post, its clean cover), to fetch the full picture again after a crop. Null if none. */
export async function sourceImage(rawUrl: string): Promise<string | null> {
  const url = parsePublicUrl(rawUrl);
  const res = await safeFetch(url);
  const cover = instagramCover(/\/(p|reels?|tv)\//.test(url.pathname) ? url : new URL(res.url));
  const page = res.ok ? parsePage(await res.text()) : null;
  return (await cover) ?? page?.imageUrl ?? null;
}

export async function extractRecipe(rawUrl: string, pastedText: string): Promise<ExtractResult> {
  const url = rawUrl.trim() ? parsePublicUrl(rawUrl) : null;
  let page: PageInfo | null = null;
  let notice: string | null = null;
  // Looked up while the recipe is being read, so it adds no waiting time.
  let cover: Promise<string | null> = Promise.resolve(null);

  if (url) {
    try {
      const res = await safeFetch(url);
      // A share link redirects to the post's own address.
      cover = instagramCover(/\/(p|reels?|tv)\//.test(url.pathname) ? url : new URL(res.url));
      if (res.ok) page = parsePage(await res.text());
      else notice = `The site answered with an error (${res.status}).`;
    } catch (err) {
      notice = err instanceof Error && err.name === "TimeoutError" ? "The site took too long to answer." : "Couldn't open that link.";
    }
  }

  const social = url ? isSocialHost(url.hostname) : false;
  const facebook = url && /(^|\.)(facebook\.com|fb\.watch|fb\.com)$/i.test(url.hostname) && page?.title ? readFacebookTitle(page.title) : null;
  const instagram = url && /(^|\.)instagram\.com$/i.test(url.hostname) && page ? readInstagramPost(page.title ?? "", page.description ?? "") : null;
  const post = facebook ?? (instagram?.text ? instagram : null);
  const pasted = pastedText.trim();
  let source = pasted;
  if (!source && page?.recipeText) source = page.recipeText;
  if (!source && instagram?.text) source = instagram.text;
  if (!source && page) {
    const caption = social ? cleanSocialCaption(page.description ?? "") : page.bodyText;
    // Facebook's description is a cut-off copy of what the title already holds: adding it would repeat the intro.
    const repeated = facebook?.text.includes(caption.replace(/[‎‏]/g, "").slice(0, 60));
    source = [facebook?.text ?? page.title, repeated ? "" : caption].filter(Boolean).join("\n");
  }

  const fallbackTitle = post?.title ?? page?.title ?? "";
  let usedAi = false;
  let draft = parseWithRules(source, fallbackTitle);

  if (source && geminiConfigured()) {
    try {
      const taxonomy = await getTaxonomy();
      draft = await structureWithGemini(source, taxonomy.categories, taxonomy.tags);
      draft.ingredients = restoreNameOrder(restoreSecondAmounts(draft.ingredients, source), source);
      usedAi = true;
    } catch (err) {
      console.error("Gemini extraction failed:", err instanceof Error ? err.message : err);
      notice = "The AI helper was unavailable, so a basic parser was used. Please check the details carefully.";
    }
  } else if (source && !geminiConfigured()) {
    notice = "No Gemini key is set, so a basic parser was used.";
  }

  // Without the AI, the first line of a post is a whole sentence: use the dish name cut from it.
  if (!draft.title || (post && !usedAi && !pasted)) draft.title = fallbackTitle;
  if (!draft.author) draft.author = facebook?.author || guessAuthor(url, page);
  // Imported pans are always one of the site's list: the closest size.
  if (draft.pan) draft.pan = nearestPan(draft.pan);
  const needsText = draft.ingredients.length === 0;
  if (needsText && !notice) {
    notice = social
      ? "No recipe in the post's caption. If the author wrote it in a comment, paste that comment in the box above, then tap Read again."
      : "No recipe found on that page. You can paste the recipe text in the box above, then tap Read again.";
  }

  return {
    draft,
    imageUrl: (await cover) ?? page?.imageUrl ?? null,
    sourceUrl: url?.toString() ?? "",
    usedAi,
    needsText,
    notice,
  };
}
