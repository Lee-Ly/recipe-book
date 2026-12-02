import type { Ingredient } from "./types";
import { NUMBER_PATTERN, numberValue, parseWritten, type Unit } from "./units";

const FRACTIONS: [number, string][] = [
  [0.25, "¼"],
  [1 / 3, "⅓"],
  [0.5, "½"],
  [2 / 3, "⅔"],
  [0.75, "¾"],
];

export function formatCups(value: number): string {
  const whole = Math.floor(value + 0.02);
  const rest = value - whole;
  if (rest < 0.02) return String(whole);
  const frac = FRACTIONS.find(([n]) => Math.abs(n - rest) < 0.03);
  if (frac) return whole > 0 ? `${whole}${frac[1]}` : frac[1];
  return String(Math.round(value * 100) / 100);
}

function round(n: number): string {
  return n < 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n));
}

/** A scaled amount is written exactly (two decimals at most, no fractions or rounding to whole numbers). */
function exact(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export type UnitMode = "cups" | "grams" | "ml";

/** Rows typed in the editor are stored as "1 tsp"; Hebrew recipes show the Hebrew word. */
const HEBREW_UNITS: Record<Unit, [string, string]> = { g: ["גרם", "גרם"], ml: ["מ״ל", "מ״ל"], cups: ["כוס", "כוסות"], tbsp: ["כף", "כפות"], tsp: ["כפית", "כפיות"], oz: ["אונקיה", "אונקיות"], pcs: ["", ""] };

/** The amount as the source wrote it. When scaled, every number in it is multiplied. */
export function formatOriginal(ing: Ingredient, language: string, factor = 1): string {
  // Some saved recipes keep the whole line in "original": the name is shown separately, so drop it from the amount.
  const text = (ing.name ? ing.original.replace(ing.name, "") : ing.original).trim();
  const typed = /^([\d.,/]+) (g|ml|cups|tbsp|tsp|oz|pcs)(?: (\(.*\)))?$/.exec(text);
  if (typed) {
    const n = (numberValue(typed[1]) ?? 0) * factor;
    const unit = typed[2] as Unit;
    const word = language === "he" ? HEBREW_UNITS[unit][n > 1 ? 1 : 0] : unit === "pcs" ? "" : unit;
    // A second amount typed in brackets, "(100 גרם)", is kept and scaled with the rest.
    const extra = typed[3] && factor !== 1 ? typed[3].replace(new RegExp(`(?<![\\d.,])(?:${NUMBER_PATTERN})`, "g"), (m) => exact((numberValue(m) ?? 0) * factor)) : typed[3];
    return [factor === 1 ? typed[1] : exact(n), word, extra].filter(Boolean).join(" ");
  }
  if (factor === 1) {
    // A single cup, tablespoon or teaspoon written as just the unit ("כף") gets its number: "1 כף".
    const unit = parseWritten(text);
    const bare = !/[\d¼½¾⅓⅔]/.test(text.split("(")[0]) && !/^(חצי|רבע)/.test(text) && unit && ["cups", "tbsp", "tsp"].includes(unit.unit);
    return bare ? `1 ${text}` : text;
  }
  // Percentages ("38%") describe the product and are never scaled.
  const numbers = new RegExp(`(?<![\\d.,])(?:${NUMBER_PATTERN})(?![\\d.,]*%)`, "g");
  if (/[\d¼½¾⅓⅔]/.test(text)) return text.replace(numbers, (m) => exact((numberValue(m) ?? 0) * factor));
  // No digits ("כוס", "חצי כוס"): put the scaled number in front of the unit.
  const written = parseWritten(text);
  return written ? `${exact(written.amount * factor)} ${text.replace(/^(חצי|רבע)\s*/, "")}` : text;
}

/**
 * One amount in the chosen unit, multiplied by `factor` when the recipe is scaled.
 * If the ingredient has no number in that unit (e.g. no cups for an egg) the next available unit is used.
 */
export function formatAmount(ing: Ingredient, language: string, unit: UnitMode = "grams", factor = 1): string {
  const he = language === "he";
  // Cups written in the source are exact; everything else is an estimate when the line was converted.
  const cupsWritten = /כוס|cup/i.test(ing.original);
  const gramsWritten = /גרם|\d\s*g(r|rams?)?\b/i.test(ing.original);
  const mlWritten = /מ"ל|מ״ל|\d\s*ml\b/i.test(ing.original);
  // Hebrew gets the word-prefix כ־ ("about"): a bare "~" can jump to the wrong side of a number in right-to-left text.
  const approx = (exact: boolean) => (ing.converted && !exact ? (he ? "כ־" : "~") : "");
  const order: UnitMode[] = [unit, ...(["grams", "ml", "cups"] as const).filter((u) => u !== unit)];
  for (const u of order) {
    const v = ing[u];
    if (v == null) continue;
    const n = v * factor;
    if (u === "cups") {
      const word = he ? (n > 1 ? "כוסות" : "כוס") : n > 1 ? "cups" : "cup";
      return `${approx(cupsWritten)}${factor === 1 ? formatCups(n) : exact(n)} ${word}`;
    }
    if (u === "grams") return `${approx(gramsWritten)}${factor === 1 ? round(n) : exact(n)} ${he ? "גרם" : "g"}`;
    return `${approx(mlWritten)}${factor === 1 ? round(n) : exact(n)} ${he ? "מ״ל" : "ml"}`;
  }
  // Nothing to convert (for example "2 pcs"): scale the number written in front.
  if (factor !== 1) {
    const m = /^(\d+(?:[.,]\d+)?)(.*)$/.exec(ing.original.trim());
    if (m) return `${exact(Number(m[1].replace(",", ".")) * factor)}${m[2]}`;
  }
  return ing.original;
}

export function formatDuration(minutes: number, language: string): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  const he = language === "he";
  const hUnit = he ? (h === 1 ? "שעה" : "שעות") : "h";
  const mUnit = he ? "דק׳" : "min";
  return [h ? `${h} ${hUnit}` : "", m ? `${m} ${mUnit}` : ""].filter(Boolean).join(" ");
}

export const LABELS = {
  he: {
    ingredients: "מצרכים", steps: "אופן ההכנה", oven: "תנור", time: "זמן אפייה/בישול", source: "מקור", estimate: "כ־ = המרה משוערת",
    units: { cups: "כוסות", grams: "גרם", ml: "מ״ל" }, serves: "מספר מנות/יחידות", pan: "תבנית", notes: "הערות", addNote: "הוספת הערה",
    tags: "תגיות", edit: "עריכה", save: "שמירה", cancel: "ביטול", setPan: "הגדרת גודל תבנית מקורי", setServings: "הגדרת מספר סועדים", bakingIn: "אופים בתבנית", reset: "איפוס",
    round: "עגולה", square: "מרובעת", rect: "מלבנית", prepped: "הוכנו",
  },
  en: {
    ingredients: "Ingredients", steps: "Method", oven: "Oven", time: "Cook time", source: "Source", estimate: "~ = estimated conversion",
    units: { cups: "Cups", grams: "Grams", ml: "ml" }, serves: "Serves", pan: "Pan", notes: "Notes", addNote: "Add a note",
    tags: "Tags", edit: "Edit", save: "Save", cancel: "Cancel", setPan: "Set the original pan size", setServings: "Set how many it serves", bakingIn: "Baking in", reset: "Reset",
    round: "Round", square: "Square", rect: "Rectangle", prepped: "prepped",
  },
};
