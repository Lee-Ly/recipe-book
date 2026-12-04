import { childrenOf, DEFAULT_CATEGORIES, isBakingName, type Category, type Taxonomy } from "./categories";
import { cleanIngredient, stripStepNumber } from "./fallback-parser";
import type { Backend, PushRow } from "./store-backend";
import { localBackend } from "./store-local";
import { createSupabaseBackend } from "./store-supabase";
import type { Recipe } from "./types";

// Everything the app saves or reads goes through this file.
// With SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set it uses Supabase (online); without them, local files in data/.
const backend: Backend =
  process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? createSupabaseBackend(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY) : localBackend;

const IMAGE_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

/** Recipes saved before a field existed get its default. */
const withDefaults = (r: Partial<Recipe>) => {
  const recipe = { author: "", servings: null, pan: null, favorite: false, notes: "", ...r } as Recipe;
  // Older recipes may hold the whole line in an ingredient's amount.
  return { ...recipe, ingredients: (recipe.ingredients ?? []).map(cleanIngredient), steps: (recipe.steps ?? []).map(stripStepNumber) } as Recipe;
};

export async function listRecipes(): Promise<Recipe[]> {
  const all = (await backend.listRecipes()).map(withDefaults);
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getRecipe(id: string): Promise<Recipe | null> {
  const r = await backend.getRecipe(id);
  return r ? withDefaults(r) : null;
}

export async function getRecipeByToken(token: string): Promise<Recipe | null> {
  if (!token) return null;
  const r = await backend.getRecipeByToken(token);
  return r ? withDefaults(r) : null;
}

export async function upsertRecipe(recipe: Recipe): Promise<void> {
  await backend.saveRecipe(recipe);
}

export async function deleteRecipe(id: string): Promise<void> {
  const found = await backend.getRecipe(id);
  await backend.deleteRecipe(id);
  if (found?.image) await removeImage(found.image);
}

export function extensionForType(contentType: string): string | null {
  const t = contentType.split(";")[0].trim().toLowerCase();
  if (t === "image/jpeg" || t === "image/jpg") return "jpg";
  if (t === "image/png") return "png";
  if (t === "image/webp") return "webp";
  if (t === "image/gif") return "gif";
  return null;
}

export async function saveImage(recipeId: string, data: Buffer, ext: string): Promise<string> {
  const name = `${recipeId}-${Date.now()}.${ext}`;
  await backend.putImage(name, data, IMAGE_TYPES[ext] ?? "application/octet-stream");
  return name;
}

export async function removeImage(name: string): Promise<void> {
  if (!/^[\w-]+\.(jpg|png|webp|gif)$/.test(name)) return;
  await backend.deleteImage(name);
}

export async function readImage(name: string): Promise<{ data: Buffer; contentType: string } | null> {
  const match = /^[\w-]+\.(jpg|png|webp|gif)$/.exec(name);
  if (!match) return null;
  const data = await backend.getImage(name);
  return data ? { data, contentType: IMAGE_TYPES[match[1]] } : null;
}

// ---------- settings ----------

/** The raw "access" setting (friends' password). Logic lives in access.ts. */
export const readAccessSetting = <T,>() => backend.readSetting<T>("access");
export const writeAccessSetting = (value: unknown) => backend.writeSetting("access", value);

// ---------- categories and tags ----------

/** All categories (the owner's list, or the defaults) and every tag in use or added by hand. */
export async function getTaxonomy(): Promise<Taxonomy> {
  const file = await backend.readSetting<Partial<Taxonomy>>("taxonomy");
  const recipes = await listRecipes();
  const categories: Category[] = file?.categories ?? DEFAULT_CATEGORIES.map((c) => ({ ...c }));
  // Categories typed by hand before the management page existed show up as their own entries.
  for (const r of recipes) for (const id of r.categories) if (!categories.some((c) => c.id === id)) categories.push({ id, name: id });
  const tags = new Set([...(file?.tags ?? []), ...recipes.flatMap((r) => r.tags)]);
  return { categories, tags: [...tags].sort((a, b) => a.localeCompare(b)) };
}

export type TaxonomyChange =
  | { op: "addCategory"; name: string; parent?: string }
  | { op: "setParent"; id: string; parent: string | null }
  | { op: "moveCategory"; id: string; ref: string; place: "before" | "after" | "into" }
  | { op: "renameCategory"; id: string; name: string }
  | { op: "deleteCategory"; id: string }
  | { op: "addTag"; name: string }
  | { op: "renameTag"; from: string; to: string }
  | { op: "deleteTag"; name: string };

/** Applies one change to the category/tag lists, and to every recipe that uses the renamed or removed item. */
export async function changeTaxonomy(change: TaxonomyChange): Promise<Taxonomy> {
  const tax = await getTaxonomy();
  const recipes = await listRecipes();
  const changed = new Set<Recipe>();
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

  if (change.op === "addCategory") {
    const name = change.name.trim();
    // A subcategory goes under a top-level category only (one level).
    const parent = tax.categories.find((c) => c.id === change.parent && !c.parent);
    if (name && !tax.categories.some((c) => same(c.name, name))) tax.categories.push({ id: `c${Date.now().toString(36)}`, name, baking: isBakingName(name), ...(parent ? { parent: parent.id } : {}) });
  } else if (change.op === "setParent") {
    // Moves a category under a top-level one, or back to the top. Only a category without subcategories can go under another.
    const c = tax.categories.find((x) => x.id === change.id);
    const parent = change.parent ? tax.categories.find((x) => x.id === change.parent && !x.parent && x.id !== change.id) : undefined;
    if (c && !change.parent) delete c.parent;
    else if (c && parent && childrenOf(tax.categories, c.id).length === 0) c.parent = parent.id;
  } else if (change.op === "moveCategory") {
    // Drag and drop: put a category before or after another (at that one's level), or under it (as its last subcategory).
    const c = tax.categories.find((x) => x.id === change.id);
    const ref = tax.categories.find((x) => x.id === change.ref);
    if (c && ref && c.id !== ref.id) {
      const parent = change.place === "into" ? (ref.parent ? null : ref.id) : (ref.parent ?? undefined);
      const hasKids = childrenOf(tax.categories, c.id).length > 0;
      if (parent !== null && parent !== c.id && !(parent && hasKids)) {
        tax.categories = tax.categories.filter((x) => x.id !== c.id);
        if (parent) c.parent = parent;
        else delete c.parent;
        let at = tax.categories.findIndex((x) => x.id === ref.id);
        if (change.place === "after") at += 1;
        if (change.place === "into") at = tax.categories.reduce((last, x, i) => (x.parent === ref.id ? i : last), at) + 1;
        tax.categories.splice(at, 0, c);
      }
    }
  } else if (change.op === "renameCategory") {
    const name = change.name.trim();
    const c = tax.categories.find((x) => x.id === change.id);
    if (c && name) {
      c.name = name;
      if (isBakingName(name)) c.baking = true;
    }
  } else if (change.op === "deleteCategory") {
    tax.categories = tax.categories.filter((c) => c.id !== change.id);
    // Its subcategories stay, as regular categories.
    for (const c of tax.categories) if (c.parent === change.id) delete c.parent;
    for (const r of recipes) {
      if (r.categories.includes(change.id)) {
        r.categories = r.categories.filter((id) => id !== change.id);
        changed.add(r);
      }
    }
  } else if (change.op === "addTag") {
    const name = change.name.trim().replace(/^#/, "");
    if (name && !tax.tags.some((t) => same(t, name))) tax.tags.push(name);
  } else if (change.op === "renameTag") {
    const to = change.to.trim().replace(/^#/, "");
    if (to) {
      tax.tags = [...new Set(tax.tags.map((t) => (t === change.from ? to : t)))];
      for (const r of recipes) {
        if (r.tags.includes(change.from)) {
          r.tags = [...new Set(r.tags.map((t) => (t === change.from ? to : t)))];
          changed.add(r);
        }
      }
    }
  } else if (change.op === "deleteTag") {
    tax.tags = tax.tags.filter((t) => t !== change.name);
    for (const r of recipes) {
      if (r.tags.includes(change.name)) {
        r.tags = r.tags.filter((t) => t !== change.name);
        changed.add(r);
      }
    }
  }

  await backend.writeSetting("taxonomy", tax);
  for (const r of changed) await backend.saveRecipe(r);
  return tax;
}

// Timers that ring as a phone notification (see src/lib/push-send.ts).
export const savePushTimer = (row: PushRow) => backend.upsertPush(row);
export const removePushTimer = (endpoint: string, timerId: string) => backend.deletePush(endpoint, timerId);
export const takeDuePushTimers = (nowMs: number) => backend.takeDuePush(nowMs);
