import type { Ingredient } from "./types";
import { parseWritten } from "./units";

/**
 * Ingredients the owner counts in packets, not grams (the owner's rule): 10 g of baking powder is "1 אבקת אפייה".
 * Add a line here for any other ingredient that works the same way.
 */
const PACKETS: { match: RegExp; grams: number }[] = [{ match: /אבקת\s+אפ(?:י|יי)ה|baking powder/i, grams: 10 }];

/** "(10 גרם)" written in the name, when the amount was not read from the line. */
const GRAMS_IN_NAME = /\(\s*(\d+(?:[.,]\d+)?)\s*(?:גרם|גר['׳’]?|ג['׳’]|g)\s*\)/i;

/** A gram amount written for a packet ingredient becomes the number of packets: "10 גרם" -> "1". Other lines are returned as they are. */
export function asPackets(ing: Ingredient): Ingredient {
  const packet = PACKETS.find((p) => p.match.test(ing.name));
  if (!packet) return ing;
  if (!ing.original) {
    // "שקית אבקת אפייה (10 גרם)": the packet and its weight are both in the name.
    const inName = GRAMS_IN_NAME.exec(ing.name);
    const grams = inName ? Number(inName[1].replace(",", ".")) : 0;
    if (!inName || grams <= 0 || grams % packet.grams !== 0) return ing;
    return { ...ing, name: ing.name.replace(inName[0], "").replace(/^(?:שקית|שקיות)\s+/, "").replace(/\s+/g, " ").trim(), original: String(grams / packet.grams), grams };
  }
  const written = parseWritten(ing.original);
  if (!written || written.unit !== "g" || written.amount % packet.grams !== 0 || written.amount <= 0) return ing;
  return { ...ing, original: String(written.amount / packet.grams), grams: ing.grams ?? written.amount };
}
