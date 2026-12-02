/** The units offered in the ingredient editor (as in the mockup). The site converts the typed amount into the others. */
export type Unit = "g" | "ml" | "cups" | "tbsp" | "tsp" | "oz" | "pcs";
export const UNITS: Unit[] = ["g", "ml", "cups", "tbsp", "tsp", "oz", "pcs"];

/** How each unit may be written in a source, Hebrew or English. */
const UNIT_WORDS: [RegExp, Unit][] = [
  [/^(g|gr|grams?|גרם|גרמים|גר['׳’]?|ג['׳’])$/i, "g"],
  [/^(ml|מ["״]ל)$/i, "ml"],
  [/^(cups?|כוס|כוסות)$/i, "cups"],
  [/^(tbsp|tablespoons?|כף|כפות)$/i, "tbsp"],
  [/^(tsp|teaspoons?|כפית|כפיות)$/i, "tsp"],
  [/^(oz|ounces?)$/i, "oz"],
  [/^(pcs|pc|יחידה|יחידות)$/i, "pcs"],
];

export function unitFromWord(word: string): Unit | null {
  return UNIT_WORDS.find(([re]) => re.test(word.replace(/[.,]$/, "")))?.[1] ?? null;
}

const FRACTION_VALUES: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, חצי: 0.5, רבע: 0.25 };

/** A written number: "1 1/2", "1/4", "1½", "½", "1.5". */
export const NUMBER_PATTERN = "\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?(?:\\s*[¼½¾⅓⅔])?|[¼½¾⅓⅔]";

export function numberValue(text: string): number | null {
  const t = text.trim();
  if (FRACTION_VALUES[t] != null) return FRACTION_VALUES[t];
  const frac = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (frac) return Number(frac[1] ?? 0) + Number(frac[2]) / Number(frac[3]);
  const mixed = /^(\d+(?:[.,]\d+)?)\s*([¼½¾⅓⅔])$/.exec(t);
  if (mixed) return Number(mixed[1].replace(",", ".")) + FRACTION_VALUES[mixed[2]];
  const n = Number(t.replace(",", "."));
  return t && Number.isFinite(n) ? n : null;
}

const LEADING = new RegExp(`^(${NUMBER_PATTERN}|חצי|רבע)?\\s*(\\S*)`);

/**
 * The first amount and unit as the source wrote them: "1 כפית" -> 1 tsp, "כוס" -> 1 cup, "6" -> 6 pcs.
 * Null when the text starts with neither ("קורט").
 */
export function parseWritten(original: string): { amount: number; unit: Unit } | null {
  const m = LEADING.exec(original.trim());
  if (!m) return null;
  const amount = m[1] ? numberValue(m[1]) : null;
  const unit = unitFromWord(m[2]);
  if (amount != null) return { amount, unit: unit ?? "pcs" };
  return unit ? { amount: 1, unit } : null;
}
