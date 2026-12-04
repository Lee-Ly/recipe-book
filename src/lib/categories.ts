/**
 * A category is the TYPE of food (cookies, cake, soup...). A tag is a keyword that describes one dish (spicy, 15 minutes...).
 * The owner manages both on the "Categories & Tags" page; recipes store category ids and tag texts.
 */
export interface Category {
  id: string;
  /** Name shown on the site (Hebrew by default) */
  name: string;
  /** Optional English name, used for recipes written in English */
  en?: string;
  /** Baking categories scale by pan size; the others scale by number of people */
  baking?: boolean;
  /** Id of the category this one is under (one level only: a parent never has a parent) */
  parent?: string;
}

/** Categories a new site starts with. */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: "cookies", name: "עוגיות", en: "Cookies", baking: true },
  { id: "cake", name: "עוגות", en: "Cake", baking: true },
  { id: "bread", name: "לחמים ומאפים", en: "Bread", baking: true },
  { id: "dairy", name: "חלבי", en: "Dairy" },
  { id: "vegan", name: "טבעוני", en: "Vegan" },
  { id: "dessert", name: "קינוחים", en: "Dessert", baking: true },
  { id: "breakfast", name: "ארוחת בוקר", en: "Breakfast" },
  { id: "snack", name: "חטיפים", en: "Snack" },
  { id: "main", name: "מנות עיקריות", en: "Main dish" },
  { id: "soup", name: "מרקים", en: "Soup" },
  { id: "salad", name: "סלטים", en: "Salad" },
  { id: "drinks", name: "משקאות", en: "Drinks" },
];

const BAKING_WORDS = /עוג|לחם|מאפ|בצק|קינוח|פאי|טארט|cake|cookie|bread|pastr|dough|dessert|\bpie|tart|muffin/i;

/** Whether a category name sounds like baking (cake, cookies, bread, dessert...). New categories get the baking setting from this. */
export function isBakingName(name: string): boolean {
  return BAKING_WORDS.test(name);
}

/** The categories directly under `id`. */
export function childrenOf(categories: Category[], id: string): Category[] {
  return categories.filter((c) => c.parent === id);
}

/** `id` and the ids of its subcategories: a recipe in any of them is "in" `id` when browsing. */
export function idsUnder(categories: Category[], id: string): string[] {
  return [id, ...childrenOf(categories, id).map((c) => c.id)];
}

/** The categories in display order: each top-level one, then its subcategories (`depth` 1). A subcategory whose parent is gone counts as top-level. */
export function inOrder(categories: Category[]): (Category & { depth: 0 | 1 })[] {
  const ids = new Set(categories.map((c) => c.id));
  const top = categories.filter((c) => !c.parent || !ids.has(c.parent));
  return top.flatMap((c) => [{ ...c, depth: 0 as const }, ...childrenOf(categories, c.id).map((k) => ({ ...k, depth: 1 as const }))]);
}

/** Baking applies to a subcategory when its parent is baking. */
export function isBakingCategory(categories: Category[], id: string): boolean {
  const c = categories.find((x) => x.id === id);
  return !!c && (!!c.baking || !!categories.find((p) => p.id === c.parent)?.baking);
}

export interface Taxonomy {
  categories: Category[];
  /** Every tag available on the site */
  tags: string[];
}

/** Name of a category for a recipe in `language`; unknown ids are shown as they are. */
export function categoryName(categories: Category[], id: string, language: string): string {
  const c = categories.find((x) => x.id === id);
  if (!c) return id;
  return language !== "he" && c.en ? c.en : c.name;
}
