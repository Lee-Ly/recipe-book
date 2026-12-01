import { parseWithRules } from "./fallback-parser";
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
function readFacebookTitle(raw: string): { text: string; title: string } {
  const text = raw
    .replace(/[‎‏]/g, "")
    .replace(/^[^|\n]*(?:views|reactions|comments|shares|צפיות|רגשות|תגובות|שיתופים)[^|\n]*\|\s*/i, "")
    .replace(/\s*\|[^|\n]{1,60}$/, "")
    .trim();
  const firstLine = text.split("\n")[0] ?? "";
  // The name usually comes before a dash or the end of the first sentence.
  const title = firstLine.split(/\s+[–—-]\s+|\s*\|\s*|[!?.](?:\s|$)/)[0].trim();
  return { text, title: (title || firstLine).slice(0, 80).trim() };
}

/** The Instagram name, or the recipe's author or website, when it can be told. Empty otherwise (the owner can type it). */
function guessAuthor(url: URL | null, page: PageInfo | null): string {
  if (!url) return "";
  const host = url.hostname.replace(/^www\./, "");
  if (/(^|\.)instagram\.com$/.test(host)) {
    const m = /[-–]\s*([\w.]+)\s+on\s+[A-Z][a-z]+\s+\d/.exec(page?.description ?? "");
    return m ? `@${m[1]}` : "";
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
  const pasted = pastedText.trim();
  let source = pasted;
  if (!source && page?.recipeText) source = page.recipeText;
  if (!source && page) {
    const caption = social ? cleanSocialCaption(page.description ?? "") : page.bodyText;
    // Facebook's description is a cut-off copy of what the title already holds: adding it would repeat the intro.
    const repeated = facebook?.text.includes(caption.replace(/[‎‏]/g, "").slice(0, 60));
    source = [facebook?.text ?? page.title, repeated ? "" : caption].filter(Boolean).join("\n");
  }

  const fallbackTitle = facebook?.title ?? page?.title ?? "";
  let usedAi = false;
  let draft = parseWithRules(source, fallbackTitle);

  if (source && geminiConfigured()) {
    try {
      const taxonomy = await getTaxonomy();
      draft = await structureWithGemini(source, taxonomy.categories, taxonomy.tags);
      usedAi = true;
    } catch (err) {
      console.error("Gemini extraction failed:", err instanceof Error ? err.message : err);
      notice = "The AI helper was unavailable, so a basic parser was used. Please check the details carefully.";
    }
  } else if (source && !geminiConfigured()) {
    notice = "No Gemini key is set, so a basic parser was used.";
  }

  // Without the AI, the first line of a Facebook post is a whole sentence: use the dish name cut from it.
  if (!draft.title || (facebook && !usedAi && !pasted)) draft.title = fallbackTitle;
  if (!draft.author) draft.author = guessAuthor(url, page);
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
