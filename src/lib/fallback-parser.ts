import { convertLocally } from "./convert";
import type { Ingredient, Pan, RecipeDraft } from "./types";
import { asPackets } from "./equivalents";
import { unitFromWord, type Unit } from "./units";

// A heading may carry a few more words, such as "מצרכים למתכון :" or "Ingredients for the cake".
const INGREDIENT_HEADS = /^(מצרכים|מרכיבים|רכיבים|ingredients?)(\s+\S+){0,3}\s*:?$/i;
const STEP_HEADS = /^(אופן ההכנה|הוראות הכנה|הכנה|אופן הכנה|instructions?|directions?|method|steps?)(\s+\S+){0,2}\s*:?$/i;
const LOOKS_LIKE_AMOUNT = /^(\d|[¼½¾⅓⅔]|קורט|כף|כפית|כוס|חצי|רבע|שליש|אחד|אחת|שני|שתי|שלוש|ארבע|חמש|שש|שבע|שמונה|תשע|עשר|a pinch|pinch)/i;
/** Remarks after the method: "** the cake keeps 5 days", "Tip: ...", "Note: ...". */
const NOTE_LINE = /^(\*+|הערה|הערות|טיפ|טיפים|note|notes|tip|tips)\s*:?\s*/i;
/** Lines that are only a sign-off, not a step. */
const SIGN_OFF = /^(בתאבון|בהצלחה|enjoy|bon app[eé]tit)\W*$/i;
/** Promotions for other pages. */
const PROMO = /לחצו כאן|click here/i;

const FRACTIONS: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, חצי: 0.5, רבע: 0.25 };
const UNIT_WORD = "כוסות|כוס|כפות|כף|כפיות|כפית|גרמים|גרם|גר['׳’]?|ג['׳’]|מ\"ל|מ״ל|ml|ק\"ג|ק״ג|קילו|ליטר|יחידות|יחידה|grams?|gr|g|kg|cups?|tbsp|tsp";
const QTY = "\\d+(?:[.,]\\d+)?\\s*[¼½¾⅓⅔]|\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?|[¼½¾⅓⅔]|חצי|רבע";
/** amount, optional unit, optional "(70 גרם)", then the name. */
const INGREDIENT_LINE = new RegExp(`^(${QTY})\\s*(${UNIT_WORD})?(\\s*\\+\\s*(?:${QTY})\\s*(?:${UNIT_WORD}))?(?=\\s|$|\\()\\s*(?:\\(\\s*([^)]*?)\\s*\\))?\\s*(.*)$`, "i");

/** "name - 100 גרם" or "name - 840 גרם / מ״ל": a second amount after a dash at the end of the line. */
const DASH_AMOUNT = new RegExp(`^(.*?)\\s+[-–—]\\s+(\\d+(?:[.,]\\d+)?\\s*(?:${UNIT_WORD}))(?:\\s*/\\s*\\S+)?\\s*$`, "i");
/** A line that starts with a unit and no number ("כף שמן"): one of that unit. */
const UNIT_FIRST = /^(כף|כפית|כוס|קילו|ליטר)(?=\s)/;

const WORD_NUMBERS: Record<string, number> = { אחד: 1, אחת: 1, שני: 2, שתי: 2, שניים: 2, שתיים: 2, שלוש: 3, שלושה: 3, ארבע: 4, ארבעה: 4, חמש: 5, חמישה: 5, שש: 6, שישה: 6, שבע: 7, שבעה: 7, שמונה: 8, תשע: 9, תשעה: 9, עשר: 10, עשרה: 10 };
const NUMBER_WORD = Object.keys(WORD_NUMBERS).sort((a, b) => b.length - a.length).join("|");
const FRACTION_WORD_CHARS: Record<string, string> = { חצי: "½", רבע: "¼", שליש: "⅓" };

/** An amount written in words at the start of a line becomes digits: "שני שליש כוס סוכר" -> "2/3 כוס סוכר", "כוס וחצי קמח" -> "1½ כוס קמח". */
export function wordsToDigits(line: string): string {
  let m = /^(?:שני|שתי)\s+שליש(?:ים)?(?=\s)/.exec(line);
  if (m) return `2/3${line.slice(m[0].length)}`;
  m = /^(?:שלושה|שלושת|שלוש)\s+רבע(?:ים|י)?(?=\s)/.exec(line);
  if (m) return `3/4${line.slice(m[0].length)}`;
  // "שתי כוסות וחצי קמח" -> "2½ כוסות קמח"
  m = new RegExp(`^(${NUMBER_WORD})\\s+(כוסות|כוס|כפות|כף|כפיות|כפית)\\s+ו(חצי|רבע|שליש)(?=\\s)`).exec(line);
  if (m) return `${WORD_NUMBERS[m[1]]}${FRACTION_WORD_CHARS[m[3]]} ${m[2]}${line.slice(m[0].length)}`;
  // "כוס וחצי קמח" -> "1½ כוס קמח"
  m = /^(כוס|כף|כפית)\s+ו(חצי|רבע|שליש)(?=\s)/.exec(line);
  if (m) return `1${FRACTION_WORD_CHARS[m[2]]} ${m[1]}${line.slice(m[0].length)}`;
  // "חצי כוס חלב" -> "1/2 כוס חלב", "רבע כוס" -> "1/4 כוס"
  m = /^(חצי|רבע|שליש)(?=\s)/.exec(line);
  if (m) return `1/${{ חצי: 2, רבע: 4, שליש: 3 }[m[1] as "חצי" | "רבע" | "שליש"]}${line.slice(m[0].length)}`;
  // "1 וחצי כוסות" -> "1½ כוסות", "2 ורבע" -> "2¼"
  m = /^(\d+)\s+ו(חצי|רבע|שליש)(?=\s)/.exec(line);
  if (m) return `${m[1]}${FRACTION_WORD_CHARS[m[2]]}${line.slice(m[0].length)}`;
  m = new RegExp(`^(${NUMBER_WORD})(?=\\s)`).exec(line);
  if (m) return `${WORD_NUMBERS[m[1]]}${line.slice(m[0].length)}`;
  return line;
}

/**
 * An ingredient with no amount ("בקבוק יין") keeps the word order of the source line: when the AI's name holds the same words
 * in another order ("יין בקבוק"), the line as written is the name.
 */
export function restoreNameOrder(ings: Ingredient[], source: string): Ingredient[] {
  const lines = source.split(/\r?\n/).map((l) => l.replace(/^[\s\-–•*·▪●]+/, "").trim()).filter((l) => l && l.length < 80);
  const key = (s: string) => s.toLowerCase().split(/[\s,]+/).filter(Boolean).sort().join(" ");
  return ings.map((ing) => {
    if (ing.original || !ing.name) return ing;
    const k = key(ing.name);
    const line = lines.find((l) => l !== ing.name && key(l) === k);
    return line ? { ...ing, name: line } : ing;
  });
}

/** A step written with its own number in the post ("1. נערבב", "2) ...", "שלב 3:") loses it: the page numbers the steps itself. */
export function stripStepNumber(step: string): string {
  return step.replace(/^[\s⁠‎‏]*(?:(?:\d{1,2}\s*[.)\-–:]|\(\d{1,2}\)|שלב\s*\d{1,2}\s*[.):\-–]?)(?=\s)|\d{1,2}[.)](?=\s*\p{L}))[\s⁠‎‏]*/u, "").trim();
}

function parseQty(text: string): number | null {
  const t = text.trim();
  if (FRACTIONS[t] != null) return FRACTIONS[t];
  const mixed = /^(\d+)\s*([¼½¾⅓⅔])$/.exec(t);
  if (mixed) return Number(mixed[1]) + FRACTIONS[mixed[2]];
  const frac = /^(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** The editor unit and the amount in it for a written unit word, or null for a plain count. */
function toUnit(word: string | undefined, qty: number): { unit: Unit; amount: number } | null {
  if (!word) return null;
  if (/^(ק"ג|ק״ג|קילו|kg)$/i.test(word)) return { unit: "g", amount: qty * 1000 };
  if (/^ליטר$/.test(word)) return { unit: "ml", amount: qty * 1000 };
  const unit = unitFromWord(word); // ג', גר', גרם... are all grams
  return unit && unit !== "pcs" && unit !== "oz" ? { unit, amount: qty } : null; // יחידה / יחידות: a count
}

/** "⅓ כוס ( 70 גרם) סוכר לבן" -> name "סוכר לבן", cups 0.33, grams 70. Missing units are worked out from a density table. */
function parseIngredient(raw: string): Ingredient {
  const plain: Ingredient = { name: raw, original: "", cups: null, grams: null, ml: null, converted: false };
  const line = wordsToDigits(raw);
  // "חצי כוס סוכר - 100 גרם" and "סוכר - 100 גרם": the second amount after a dash, like the "(100 גרם)" written in brackets.
  const dash = DASH_AMOUNT.exec(line);
  const head = dash ? dash[1] : line;
  let alt = dash ? dash[2].trim() : "";
  let implicit = false;
  let m = INGREDIENT_LINE.exec(head);
  // "כפית מלח", "קילו קמח": a bare unit means one of it.
  if (!m && UNIT_FIRST.test(head)) {
    m = INGREDIENT_LINE.exec(`1 ${head}`);
    implicit = true;
  }
  // "סוכר - 100 גרם": the amount is the part after the dash.
  if (!m && alt) {
    m = INGREDIENT_LINE.exec(`${alt} ${head}`);
    alt = "";
  }
  if (!m) return plain;
  const qty = parseQty(m[1]);
  if (qty == null || qty <= 0) return plain;
  const name = m[5].trim();
  if (!name) return plain;
  const paren = m[4] || alt;

  const out: Ingredient = { name, original: [implicit ? "" : m[1], `${m[2] ?? ""}${(m[3] ?? "").replace(/\s*\+\s*/, "+")}`, paren ? `(${paren})` : ""].filter(Boolean).join(" "), cups: null, grams: null, ml: null, converted: false };
  const written: { unit: Unit; amount: number }[] = [];
  const main = toUnit(m[2], qty);
  if (main) written.push(main);
  const inner = paren ? /^(\d+(?:[.,]\d+)?)\s*(\S+)$/.exec(paren.trim()) : null;
  if (inner) {
    const extra = toUnit(inner[2], Number(inner[1].replace(",", ".")));
    if (extra) written.push(extra);
  }
  for (const w of written) {
    if (w.unit === "cups") out.cups = Math.round(w.amount * 100) / 100;
    if (w.unit === "g") out.grams = w.amount;
    if (w.unit === "ml") out.ml = w.amount;
  }
  // Fill the units the line did not give. Spoons only give grams / ml.
  const base = written.find((w) => w.unit === "g") ?? written.find((w) => w.unit === "ml") ?? written[0];
  if (base) {
    const derived = convertLocally({ name, amount: base.amount, unit: base.unit });
    for (const key of ["cups", "grams", "ml"] as const) {
      if (out[key] == null && derived[key] != null) {
        out[key] = derived[key];
        out.converted = true;
      }
    }
  }
  return asPackets(out);
}

/**
 * The AI often drops a second amount from "original" ("כוס (100 גר') שקדים" -> "כוס", with 100 in grams). It is put back from the
 * source line that holds the ingredient, when that line is read by the basic reader with the same amount plus a bracket.
 */
export function restoreSecondAmounts(ings: Ingredient[], source: string): Ingredient[] {
  const lines = source.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return ings.map((ing) => {
    if (!ing.name || !ing.original || ing.original.includes("(")) return ing;
    const line = lines.find((l) => l.includes(ing.name));
    if (!line) return ing;
    const read = parseIngredient(line);
    return read.original.includes("(") && read.original.startsWith(ing.original) ? { ...ing, original: read.original } : ing;
  });
}

const AMOUNT_WORD = `(?:${NUMBER_WORD}|חצי|רבע|שליש|שלישי|כוסות|כוס|כפות|כף|כפיות|כפית|גרמים|גרם|גר|ג|ק"ג|ק״ג|קילו|ליטר|מ"ל|מ״ל|יחידות|יחידה|שקיות|שקית|חבילות|חבילה|קופסאות|קופסה|פרוסות|פרוסה|חופן|קורט|מעט|מעט מאוד|כמה|מלוא|לפי|ml|g|gr|grams?|kg|cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|liters?|litres?|pinch|a pinch|a little|a bit|a few|some|dash|handful|to taste|about|approx)`;
const AMOUNT_START = new RegExp(`^(?:[~≈(]|(?:כ[-־]?\\s*|בערך\\s+)?(?:\\d|[¼½¾⅓⅔]|${AMOUNT_WORD}(?![֐-׿A-Za-z])))`, "i");

/** Quantities that are no measure: they are written in black with the name, not in orange. */
const VAGUE = /^(?:מעט מאוד|מעט|קורט|חופן|כמה|לפי הטעם|לפי הצורך|a pinch|pinch|a little|a bit|a few|some|dash|handful|to taste)$/i;

/** Whether text starts like an amount (a number, a fraction, a unit, "מעט", "a pinch"...). An ingredient's "original" has to. */
export function startsLikeAmount(text: string): boolean {
  return AMOUNT_START.test(wordsToDigits(text.trim()).replace(/^[\s'׳’"]+/, ""));
}

/** The ingredient's name with words that were wrongly kept as its amount: the whole line, in the order the source gave it. */
function nameWithText(name: string, text: string): string {
  const t = text.trim();
  if (!name) return t;
  if (name.includes(t)) return name;
  const words = new Set(t.toLowerCase().split(/[\s,]+/));
  // The line holds every word of the name ("Juice of 1 lemon" / "lemon juice"): it is the name.
  if (name.toLowerCase().split(/[\s,]+/).every((w) => words.has(w))) return t;
  return `${name} ${t}`;
}

/**
 * An ingredient whose "original" holds the whole line ("50 גרם חמאה מומסת", the AI sometimes answers like that) is split: the amount
 * stays in "original", the rest is the name ("חמאה מומסת"). An amount written in words becomes digits ("שני שליש כוס" -> "2/3 כוס").
 */
export function cleanIngredient(ing: Ingredient): Ingredient {
  // One egg is "1 ביצה", not just "ביצה".
  if ((!ing.original || ing.original === ing.name) && /^(ביצה|egg)(\s|$)/i.test(ing.name)) return { ...ing, original: "1" };
  if (!ing.original) {
    // The AI sometimes leaves the amount in the name ("שליש כוס סוכר", "2 תפוחים"): take it out of there.
    if (wordsToDigits(ing.name) !== ing.name || /^\d/.test(ing.name)) {
      const parsed = parseIngredient(ing.name);
      if (parsed.original) return { ...ing, original: parsed.original, name: parsed.name, cups: ing.cups ?? parsed.cups, grams: ing.grams ?? parsed.grams, ml: ing.ml ?? parsed.ml };
    }
    return ing;
  }
  // A vague quantity ("מעט", "חופן", "קורט", "a pinch") is not a measured amount: it stays in the name text, in black.
  const vague = VAGUE.exec(ing.original.trim());
  if (vague && ing.name) {
    const word = vague[0];
    if (ing.name.includes(word)) return { ...ing, original: "" };
    const after = /^(לפי|to taste)/i.test(word);
    const of = !/[֐-׿]/.test(word) && !after ? " of" : "";
    return { ...ing, original: "", name: after ? `${ing.name} ${word}` : `${word}${of} ${ing.name}` };
  }
  // "original" must be an amount. Words that are not one ("מחצי לימון בינוני גדול" for "גרידת לימון מחצי לימון בינוני גדול") are part of the name.
  if (!startsLikeAmount(ing.original)) return { ...ing, original: "", name: nameWithText(ing.name, ing.original) };
  const parsed = parseIngredient(ing.original);
  // Only when the name found after the amount contains the name we already have; "2 כפות גדושות" keeps its name.
  if (parsed.original && ing.name && parsed.name.includes(ing.name)) return { ...ing, original: parsed.original, name: parsed.name };
  const digits = wordsToDigits(ing.original);
  return digits === ing.original ? ing : { ...ing, original: digits };
}

function fahrenheitToCelsius(text: string): { text: string; celsius: number | null } {
  let celsius: number | null = null;
  const converted = text.replace(/(\d{3})\s*°?\s*F\b/g, (_, f: string) => {
    const c = Math.round(((Number(f) - 32) * 5) / 9 / 5) * 5;
    celsius ??= c;
    return `${c}°C`;
  });
  return { text: converted, celsius };
}

/** A pan written in the text, always in cm: "קוטר 24" / "diameter 24" is round, "20×30" is a rectangle. */
function findPan(text: string): Pan | null {
  const round = /(?:בקוטר|קוטר|diameter)\s*(\d{2})/i.exec(text);
  if (round) return { shape: "round", a: Number(round[1]), b: null };
  // The owner's table names the loaf pan "אינגליש קייק" (30x10).
  if (/אינגליש\s*קייק|english\s*cake/i.test(text)) return { shape: "rect", a: 30, b: 10 };
  const box = /(\d{2})\s*[x×*]\s*(\d{2})\s*(?:ס["״]?מ|cm)/i.exec(text);
  if (box) return Number(box[1]) === Number(box[2]) ? { shape: "square", a: Number(box[1]), b: null } : { shape: "rect", a: Number(box[1]), b: Number(box[2]) };
  return null;
}

/** "זמן אפיה: 40-45 דקות" -> 40 (the shorter end of a range). Only baking or cooking time, never preparation. */
function findBakeMinutes(text: string): number | null {
  const m = /(?:זמן\s+(?:אפ(?:י|יי)ה|בישול)|baking time|cook(?:ing)? time)\s*:?\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*(דקות|דק|min)/i.exec(text);
  if (m) return Math.min(Number(m[1]), Number(m[2] ?? m[1]));
  // The time the site lists in its recipe data, used only when the text gives nothing better.
  const listed = /Time listed by the site[^:]*:\s*(\d+)/.exec(text);
  return listed ? Number(listed[1]) : null;
}

/** How many it makes, from the lines above the ingredients: "Yield: 12", "מספר מנות: 8", "/ כ 35-40 סהרונים". The smaller end of a range. */
function findServings(lines: string[]): number | null {
  for (const line of lines) {
    if (line.length > 120) continue;
    const m =
      /(?:yield|serves|servings|makes|מספר מנות|מס['׳]? מנות|כמות|יוצא|מניב|מספיק ל)\s*:?\s*(?:כ[-־]?\s*|about\s*)?(\d+)(?:\s*[-–]\s*(\d+))?/i.exec(line) ??
      /כ[-־]?\s*(\d+)(?:\s*[-–]\s*(\d+))?\s+(?!דק|שעה|שעות|גר|מעלות|ס["״]מ|מ["״]ל|כוס|כף|ק["״]ג|אחוז)[֐-׿]{3,}/.exec(line);
    if (m) return Math.min(Number(m[1]), Number(m[2] ?? m[1]));
  }
  return null;
}

/**
 * Basic, no-AI parser used when Gemini is unavailable. It splits the text into ingredients, steps and notes,
 * reads amounts and units, and works out the missing cups / grams / ml from a density table.
 */
export function parseWithRules(text: string, fallbackTitle: string): RecipeDraft {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const hebrew = /[֐-׿]/.test(text);

  let title = fallbackTitle;
  let mode: "ingredients" | "steps" | null = null;
  let sawHeading = false;
  const ingredientLines: string[] = [];
  const stepLines: string[] = [];
  const noteLines: string[] = [];
  const loose: string[] = [];

  const headLines: string[] = [];
  lines.forEach((line, i) => {
    if (!sawHeading && !INGREDIENT_HEADS.test(line) && !STEP_HEADS.test(line)) headLines.push(line);
    if (INGREDIENT_HEADS.test(line)) {
      mode = "ingredients";
      sawHeading = true;
    } else if (STEP_HEADS.test(line)) {
      mode = "steps";
      sawHeading = true;
    } else if (mode === "ingredients") ingredientLines.push(line);
    else if (mode === "steps") stepLines.push(line);
    else if (i === 0 && !LOOKS_LIKE_AMOUNT.test(line) && line.length < 80) title = line.replace(/^Title:\s*/, "");
    else loose.push(line);
  });

  if (ingredientLines.length === 0) {
    if (stepLines.length > 0) {
      // Only the method has a heading (common: a list of amounts, then "אופן ההכנה"), so what came before is the ingredients.
      ingredientLines.push(...loose);
    } else if (!sawHeading) {
      // No headings at all: lines that start like an amount are ingredients, the rest are steps.
      for (const line of loose) (LOOKS_LIKE_AMOUNT.test(line) ? ingredientLines : stepLines).push(line);
    }
  }

  // Remarks and sign-offs after the method are not steps. 
  const methodLines = stepLines.filter((line) => {
    if (NOTE_LINE.test(line)) {
      noteLines.push(line.replace(NOTE_LINE, "").trim());
      return false;
    }
    return !SIGN_OFF.test(line) && !(line.length < 120 && PROMO.test(line));
  });

  let ovenCelsius: number | null = null;
  const steps = methodLines.map((s) => {
    const { text: t, celsius } = fahrenheitToCelsius(stripStepNumber(s));
    ovenCelsius ??= celsius;
    const c = /(\d{2,3})\s*(?:°\s*C|מעלות|degrees)/i.exec(t);
    if (c) ovenCelsius ??= Number(c[1]);
    return t;
  });

  // A line that ends with ":" is a sub-heading ("לעוגה:"), not an ingredient.
  const ingredients: Ingredient[] = ingredientLines.filter((line) => !/[:：]$/.test(line)).map((line) => cleanIngredient(parseIngredient(line)));

  return {
    title,
    language: hebrew ? "he" : "en",
    author: "",
    ingredients,
    steps,
    ovenCelsius,
    totalMinutes: findBakeMinutes(text),
    servings: findServings(headLines),
    pan: findPan(text),
    tags: [],
    categories: [],
    notes: noteLines.join("\n"),
  };
}
