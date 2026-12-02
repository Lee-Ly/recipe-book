import { convertIngredients, type ConvertInput } from "./convert";
import { normalizeDraft } from "./gemini";
import { extensionForType, saveImage } from "./store";
import { parsePublicUrl, safeFetch } from "./safe-fetch";
import { shrinkImage } from "./shrink-image";
import type { RecipeDraft } from "./types";
import { parseWritten, UNITS, type Unit } from "./units";

/** Larger than this is refused; anything smaller is made lighter before it is stored. */
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export interface RecipeForm {
  draft: RecipeDraft;
  sourceUrl: string;
  imageUrl: string;
  removeImage: boolean;
  file: File | null;
  /** A newly imported recipe replacing a saved one from the same link */
  override: boolean;
  /** Use the photo at `imageUrl` even though the recipe already has one (fetched again from the source) */
  replaceImage: boolean;
  /** null when the form did not send notes */
  notes: string | null;
}

/**
 * Ingredients typed or changed in the editor arrive as one amount and one unit (`convert: true`).
 * Here the site fills in the other units (cups, grams, ml) so the owner never has to type them.
 */
async function convertTypedIngredients(raw: unknown[]): Promise<void> {
  const jobs: { row: Record<string, unknown>; input: ConvertInput }[] = [];
  for (const r of raw) {
    const row = (r ?? {}) as Record<string, unknown>;
    if (row.convert !== true) continue;
    const amount = Number(row.amount);
    const unit = row.unit as Unit;
    if (!Number.isFinite(amount) || amount <= 0 || !UNITS.includes(unit)) {
      // No main amount was typed: keep the name, and the amount written in brackets after it, if any.
      const only = typeof row.extra === "string" ? row.extra.trim().replace(/^\(|\)$/g, "").trim() : "";
      const w = only ? parseWritten(only) : null;
      row.cups = w?.unit === "cups" ? w.amount : null;
      row.grams = w?.unit === "g" ? w.amount : null;
      row.ml = w?.unit === "ml" ? w.amount : null;
      row.original = only;
      row.converted = false;
      continue;
    }
    jobs.push({ row, input: { name: String(row.name ?? ""), amount, unit } });
  }
  const results = await convertIngredients(jobs.map((j) => j.input));
  jobs.forEach(({ row, input }, i) => {
    Object.assign(row, results[i]);
    // A second amount ("100 גרם", shown in brackets) is kept as written; grams / ml / cups in it are exact.
    const extra = typeof row.extra === "string" ? row.extra.trim().replace(/^\(|\)$/g, "").trim() : "";
    row.original = `${input.amount} ${input.unit}${extra ? ` (${extra})` : ""}`;
    const second = extra ? parseWritten(extra) : null;
    if (second?.unit === "g") row.grams = second.amount;
    if (second?.unit === "ml") row.ml = second.amount;
    if (second?.unit === "cups") row.cups = second.amount;
    // "pcs" has nothing to convert; every other unit leaves estimates in the units that were not typed.
    row.converted = input.unit !== "pcs";
  });
}

export async function readRecipeForm(req: Request): Promise<RecipeForm> {
  const form = await req.formData();
  const raw = form.get("data");
  if (typeof raw !== "string") throw new Error("Missing recipe data.");
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  if (Array.isArray(parsed.ingredients)) await convertTypedIngredients(parsed.ingredients);
  const draft = normalizeDraft(parsed);
  if (!draft.title) throw new Error("A recipe needs a title.");
  const file = form.get("file");
  return {
    draft,
    sourceUrl: typeof parsed.sourceUrl === "string" ? parsed.sourceUrl : "",
    imageUrl: typeof parsed.imageUrl === "string" ? parsed.imageUrl : "",
    removeImage: parsed.removeImage === true,
    override: parsed.override === true,
    replaceImage: parsed.replaceImage === true,
    notes: typeof parsed.notes === "string" ? parsed.notes.slice(0, 5000) : null,
    file: file instanceof File && file.size > 0 ? file : null,
  };
}

/** Stores the uploaded photo, or downloads the one found on the page. Returns null on any failure. */
export async function storeImageFor(
  recipeId: string,
  input: Pick<RecipeForm, "file" | "imageUrl">,
): Promise<{ name: string | null; warning: string | null }> {
  try {
    if (input.file) {
      const ext = extensionForType(input.file.type);
      if (!ext) return { name: null, warning: "The photo must be a JPG, PNG, WebP or GIF." };
      if (input.file.size > MAX_IMAGE_BYTES) return { name: null, warning: "The photo is larger than 25 MB." };
      const image = await shrinkImage(Buffer.from(await input.file.arrayBuffer()), ext);
      return { name: await saveImage(recipeId, image.data, image.ext), warning: null };
    }
    if (input.imageUrl) {
      const res = await safeFetch(parsePublicUrl(input.imageUrl));
      const ext = extensionForType(res.headers.get("content-type") ?? "");
      if (!res.ok || !ext) return { name: null, warning: "Couldn't download the photo from the link." };
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length > MAX_IMAGE_BYTES) return { name: null, warning: "The photo is larger than 25 MB." };
      const image = await shrinkImage(data, ext);
      return { name: await saveImage(recipeId, image.data, image.ext), warning: null };
    }
  } catch {
    return { name: null, warning: "Couldn't save the photo." };
  }
  return { name: null, warning: null };
}
