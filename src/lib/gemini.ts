import type { Category } from "./categories";
import { asPackets } from "./equivalents";
import { cleanIngredient, stripStepNumber } from "./fallback-parser";
import type { Ingredient, Pan, RecipeDraft } from "./types";
import { parseWritten } from "./units";

const BASE = "https://generativelanguage.googleapis.com/v1beta";
// Google retires models often, so the name is configurable and we fall back to the moving alias.
const MODELS = [process.env.GEMINI_MODEL ?? "gemini-3.5-flash", "gemini-flash-latest", "gemini-flash-lite-latest"];

const TOTAL_BUDGET_MS = 48000;
const PER_TRY_MS = 35000;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    language: { type: "STRING" },
    ingredients: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          original: { type: "STRING" },
          cups: { type: "NUMBER", nullable: true },
          grams: { type: "NUMBER", nullable: true },
          ml: { type: "NUMBER", nullable: true },
          converted: { type: "BOOLEAN" },
        },
        required: ["name", "original", "converted"],
      },
    },
    steps: { type: "ARRAY", items: { type: "STRING" } },
    ovenCelsius: { type: "NUMBER", nullable: true },
    totalMinutes: { type: "NUMBER", nullable: true },
    servings: { type: "NUMBER", nullable: true },
    pan: {
      type: "OBJECT",
      nullable: true,
      properties: {
        shape: { type: "STRING", enum: ["round", "square", "rect"] },
        a: { type: "NUMBER" },
        b: { type: "NUMBER", nullable: true },
      },
      required: ["shape", "a"],
    },
    notes: { type: "STRING" },
    tags: { type: "ARRAY", items: { type: "STRING" } },
    categories: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["title", "language", "ingredients", "steps", "tags", "categories"],
};

function buildPrompt(text: string, categories: Category[], knownTags: string[]): string {
  const nameOf = (c: Category) => (c.parent ? `${categories.find((p) => p.id === c.parent)?.name ?? ""} › ${c.name}` : c.name);
  const cats = categories.map((c) => `${c.id} (${nameOf(c)})`).join(", ");
  const tagHint = knownTags.length ? ` Prefer these existing tags when they fit: ${knownTags.slice(0, 60).join(", ")}; add new ones only when needed.` : "";
  return `You extract a recipe from the text below into structured JSON.

Rules:
- Keep the recipe's original language (Hebrew stays Hebrew, English stays English) for the title, ingredient names, steps and tags. Never translate. Set "language" to "he", "en", etc.
- For each ingredient keep "original" = the amount AND its unit exactly as written (e.g. "1/4 כוס", "1 כפית", "2 tbsp", "6"), including a second amount the source writes in brackets or after a dash ("כוס (100 גר') שקדים" -> original "כוס (100 גר')", name "שקדים"). "original" never holds the ingredient's name or any other words of the line: when the line has no amount ("גרידת לימון מחצי לימון", "אבקת סוכר", "lemon zest"), "original" is an empty string and "name" is the whole line. Never change the unit the source used in "original" (a teaspoon stays a teaspoon, not 5 ml). Fill cups, grams and ml as numbers. Use the amounts written in the source when they exist and set converted=false. Otherwise calculate them from the ingredient's real density (1 cup = 240 ml) and set converted=true. Use null when a value does not apply or cannot be known (e.g. "a pinch"). Only fill cups when the source gives the amount in cups, or the ingredient is naturally measured in cups (flour, sugar, oats, milk, oil). For teaspoons, tablespoons, pinches or single items leave cups null and give grams and/or ml instead. Fill ml only for liquids (water, milk, oil, syrup, cream, extracts); for dry or solid ingredients (flour, oats, nuts, sugar, butter) ml must be null.
- Units: ג', גר', גר, גרם, גרמים and "gr" all mean grams ("350 ג' קמח" is 350 grams of flour, so grams = 350). Amounts written in words become numbers in "original": "שני שליש כוס" = "2/3 כוס", "שלושה רבעי כוס" = "3/4 כוס", "כוס וחצי" = "1½ כוס", "שתי כוסות" = "2 כוסות", "שליש כוס" = "1/3 כוס", "חצי כוס" = "1/2 כוס", a line with no number ("בקבוק יין", "גרידת לימון") has no amount: "original" is empty and "name" is the whole line exactly as written, never reordered, "חצי כפית" = "1/2 כפית", "רבע כוס" = "1/4 כוס". Steps never start with their number ("1." or "שלב 2"): drop the number the source wrote.
- Temperatures in Celsius: convert Fahrenheit. Put the oven temperature in ovenCelsius. Keep a fan/turbo note inside the step text.
- totalMinutes = the MINIMUM BAKING or COOKING time (time in the oven or on the stove). Never include preparation, mixing, resting, rising or cooling time. For a range use the smaller number ("40-45" = 40; Hebrew pages often show it reversed, "15-10" means 10 to 15). When the main bake has consecutive stages, add their minimums ("10-15 minutes, then lower the heat and bake another hour" = 70); a short pre-bake of a crust before the filling is added is not counted. The method text wins over a time listed by the site. Null if the text gives none.
- servings = the number of people, portions or pieces only if the text states it (a number of cookies or cakes counts, for example "כ 35-40 סהרונים" or "makes 24 cookies" is 35 and 24; for a range use the smaller number), otherwise null. pan = the baking pan only if the text states its size (sizes are always in cm, never inches, even if the text says "inch" or uses a small number; round: a = diameter; square: a = side; rect: a = length, b = width), otherwise null. A pan named "אינגליש קייק" (an English cake / loaf pan) is rect, a = 30, b = 10. Never guess either.
- tags: 3-8 short keywords in the recipe's language that describe THIS dish (main ingredients, style, occasion, diet such as gluten-free). A tag is not a category.${tagHint}
- categories: the TYPE of food. Choose 1-3 ids exactly from this list: ${cats}. "A › B" is a subcategory B of A: choose the subcategory when it fits (it also counts as A, so do not add both). Only choose a category that truly describes what this recipe is. Drinks and cocktails (sangria, lemonade, smoothie, punch) are not food: never give them a food category such as main dish, dessert, salad or soup; choose a drinks category only if the list has one, otherwise []. The same goes for anything else that is not a dish (a sauce is not a dessert, a spice mix is not a salad). Add "vegan" only if the recipe is a food with no meat, fish, dairy, eggs or honey (not for a drink). Add "dairy" if it contains dairy. Use [] if none fits; an empty list is better than a wrong category.
- ingredients are only real ingredients with an amount or a name. A sub-heading inside the list (for example "לעוגה:", "For the sauce:") is NOT an ingredient: leave it out.
- Leave out promotions and links to other recipes or pages, wherever they appear (for example "לחצו כאן", "click here", or titles such as "מתכון לעוגת שוקולד" listed after the method): they are neither steps nor notes.
- steps are only the method. Tips and remarks the author adds after the method (storage, substitutions, "enjoy!", lines starting with * or **) are NOT steps: put them together in "notes" (empty string if none).
- Do not invent ingredients or steps. If the text contains no recipe (no ingredients and no method), return empty ingredients and steps arrays.

Text:
${text.slice(0, 12000)}`;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.map(str).filter(Boolean) : [];
}

function normalizePan(v: unknown): Pan | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const shape = o.shape;
  const a = num(o.a);
  if ((shape !== "round" && shape !== "square" && shape !== "rect") || !a || a <= 0) return null;
  const b = num(o.b);
  return { shape, a, b: shape === "rect" ? (b && b > 0 ? b : a) : null };
}

/** `knownCategories`: when given, category ids outside it are dropped (AI answers); the saved form passes nothing. */
export function normalizeDraft(raw: Record<string, unknown>, knownCategories?: Set<string>): RecipeDraft {
  const ingredients: Ingredient[] = (Array.isArray(raw.ingredients) ? raw.ingredients : [])
    .map((i): Ingredient => {
      const o = (i ?? {}) as Record<string, unknown>;
      return {
        name: str(o.name),
        original: str(o.original),
        cups: (num(o.cups) ?? 0) >= 0.1 ? num(o.cups) : null, // "0.02 cups" of vanilla is not useful
        grams: num(o.grams),
        ml: num(o.ml),
        converted: o.converted === true,
      };
    })
    .filter((i) => i.name || i.original)
    .map(cleanIngredient)
    .map((i) => {
      // An amount written in grams ("350 ג'") always counts as grams, even if the answer left grams empty.
      const written = parseWritten(i.original);
      return asPackets(written?.unit === "g" && i.grams == null ? { ...i, grams: written.amount } : i);
    });
  const categories = [...new Set(strings(raw.categories))];
  return {
    title: str(raw.title),
    language: str(raw.language) || "en",
    author: str(raw.author),
    ingredients,
    steps: strings(raw.steps).map(stripStepNumber).filter(Boolean),
    notes: str(raw.notes),
    ovenCelsius: num(raw.ovenCelsius),
    totalMinutes: num(raw.totalMinutes),
    servings: (num(raw.servings) ?? 0) > 0 ? num(raw.servings) : null,
    pan: normalizePan(raw.pan),
    tags: [...new Set(strings(raw.tags))],
    categories: knownCategories ? categories.filter((c) => knownCategories.has(c)) : categories,
  };
}

export function geminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return !!key && !key.startsWith("PASTE");
}

/** Sends a prompt and returns the parsed JSON answer, trying each model in turn. */
export async function callGemini(prompt: string, schema: unknown): Promise<unknown> {
  if (!geminiConfigured()) throw new Error("GEMINI_API_KEY is not set");
  let lastError = "unknown error";
  // Never wait longer than this in total: when Google is overloaded the owner gets the basic parser within the 60 second function limit.
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  // An overloaded model (HTTP 429 or 5xx) often recovers within seconds, so after one pass over the models, try them once more.
  for (const [i, model] of [...MODELS, ...MODELS].entries()) {
    if (i === MODELS.length) {
      if (!/HTTP (429|5)/.test(lastError)) break;
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    const left = deadline - Date.now();
    if (left < 4000) break;
    try {
      const res = await fetch(`${BASE}/models/${model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": process.env.GEMINI_API_KEY!, "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.1 },
        }),
        signal: AbortSignal.timeout(Math.min(PER_TRY_MS, left)),
      });
      if (!res.ok) {
        lastError = `${model}: HTTP ${res.status}`;
        continue;
      }
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const out = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!out) {
        lastError = `${model}: empty response`;
        continue;
      }
      return JSON.parse(out);
    } catch (err) {
      lastError = `${model}: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  throw new Error(lastError);
}

export async function structureWithGemini(text: string, categories: Category[], knownTags: string[]): Promise<RecipeDraft> {
  const out = await callGemini(buildPrompt(text, categories, knownTags), SCHEMA);
  return normalizeDraft(out as Record<string, unknown>, new Set(categories.map((c) => c.id)));
}
