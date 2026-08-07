import { ACTIVES } from './kb';

/**
 * INCI normalisation. Retailer ingredient lists are messy: inconsistent
 * separators, parenthetical translations, marketing prefixes. This is the
 * "single most underestimated task" in the project notes — keep every
 * special case covered by a test.
 */

export function splitInci(raw: string): string[] {
  return raw
    .replace(/\r|\n/g, ' ')
    // Drop leading label like "Ingredients:" or "Aqua/Water/Eau" style slashes handled below
    .replace(/^\s*ingr[eé]dients?\s*[:.]/i, '')
    .split(/[,;•·]/)
    .map(normalizeToken)
    .filter((t) => t.length > 1);
}

export function normalizeToken(token: string): string {
  let t = token.toLowerCase().trim();
  // "aqua (water)" → "aqua"; "cetearyl alcohol*" → "cetearyl alcohol"
  t = t.replace(/\([^)]*\)/g, ' ');
  t = t.replace(/[*†‡]|\d+(\.\d+)?\s*%/g, ' ');
  // "aqua/water/eau" → first segment
  if (t.includes('/')) t = t.split('/')[0];
  t = t.replace(/\s+/g, ' ').trim();
  return t;
}

/** Map a raw INCI list to the KB active ids it contains. */
export function detectActives(inciList: string[]): string[] {
  const found = new Set<string>();
  for (const token of inciList) {
    for (const active of ACTIVES) {
      for (const syn of active.synonyms) {
        if (token === syn || token.includes(syn)) {
          found.add(active.id);
          break;
        }
      }
    }
  }
  return [...found];
}

export function parseAndDetect(raw: string): { inci: string[]; actives: string[] } {
  const inci = splitInci(raw);
  return { inci, actives: detectActives(inci) };
}
