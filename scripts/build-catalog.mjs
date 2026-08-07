/**
 * Builds packages/knowledge/data/catalog.json from Open Beauty Facts (ODbL)
 * plus a hand-verified seed set that guarantees every routine slot has at
 * least one product with a known active.
 *
 * Run at development time only — CI never touches the network; the output is
 * committed. Attribution and share-alike terms: data/LICENSE-DATA.md.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const kb = JSON.parse(readFileSync(join(root, 'packages/knowledge/data/ingredients.json'), 'utf8'));

const CATEGORIES = [
  'face-creams', 'moisturizers', 'sunscreens', 'facial-cleansers',
  'cleansers', 'serums', 'face-masks', 'toners', 'exfoliants', 'facial-care',
];

function normalizeToken(token) {
  let t = token.toLowerCase().trim();
  t = t.replace(/\([^)]*\)/g, ' ');
  t = t.replace(/[*†‡]|\d+(\.\d+)?\s*%/g, ' ');
  if (t.includes('/')) t = t.split('/')[0];
  return t.replace(/\s+/g, ' ').trim();
}

function splitInci(raw) {
  return raw
    .replace(/\r|\n/g, ' ')
    .replace(/^\s*ingr[eé]dients?\s*[:.]/i, '')
    .split(/[,;•·]/)
    .map(normalizeToken)
    .filter((t) => t.length > 1);
}

function detectActives(inci) {
  const found = new Set();
  for (const token of inci) {
    for (const active of kb.actives) {
      if (active.synonyms.some((syn) => token === syn || token.includes(syn))) {
        found.add(active.id);
      }
    }
  }
  return [...found];
}

function slotFor(categoriesTags, name) {
  const tags = (categoriesTags || []).join(' ');
  const n = (name || '').toLowerCase();
  if (/sunscreen|spf|sun-protection/.test(tags + n)) return 'spf';
  if (/cleanser|face-wash|cleansing/.test(tags + n)) return 'cleanse';
  if (/serum|treatment|exfoliant|peel|toner|essence/.test(tags + n)) return 'treat';
  if (/moisturizer|face-cream|cream|lotion|balm/.test(tags + n)) return 'moisturise';
  return null;
}

async function fetchCategory(cat) {
  const url =
    `https://world.openbeautyfacts.org/api/v2/search?categories_tags_en=${cat}` +
    `&fields=code,product_name,brands,ingredients_text,categories_tags&page_size=100&json=1`;
  const res = await fetch(url, { headers: { 'User-Agent': 'skin-analysis-app/0.1 (portfolio project)' } });
  if (!res.ok) {
    console.warn(`  ${cat}: HTTP ${res.status}, skipping`);
    return [];
  }
  const body = await res.json();
  return body.products ?? [];
}

const seen = new Map();
for (const cat of CATEGORIES) {
  const products = await fetchCategory(cat);
  let kept = 0;
  for (const p of products) {
    if (!p.code || seen.has(p.code)) continue;
    if (!p.product_name || !p.ingredients_text || p.ingredients_text.length < 30) continue;
    const slot = slotFor(p.categories_tags, p.product_name);
    if (!slot) continue;
    const inci = splitInci(p.ingredients_text);
    if (inci.length < 4) continue;
    seen.set(p.code, {
      id: `obf-${p.code}`,
      name: p.product_name.trim(),
      brand: (p.brands || 'Unknown').split(',')[0].trim(),
      slot,
      inci,
      actives: detectActives(inci),
      rating: null,
      reviewCount: null,
      priceTier: null,
      source: 'open-beauty-facts',
      url: `https://world.openbeautyfacts.org/product/${p.code}`,
    });
    kept++;
  }
  console.log(`  ${cat}: ${products.length} fetched, ${kept} kept`);
}

const seed = JSON.parse(readFileSync(join(root, 'scripts/seed-products.json'), 'utf8'));
for (const p of seed.products) {
  p.actives = detectActives(p.inci.map(normalizeToken));
  seen.set(p.id, { ...p, source: 'seed' });
}

const catalog = {
  attribution:
    'Product data © Open Beauty Facts contributors (https://world.openbeautyfacts.org), licensed under ODbL 1.0, plus a hand-verified seed set. No product images are rehosted.',
  license: 'ODbL-1.0 (Open Beauty Facts subset); see data/LICENSE-DATA.md',
  builtAt: new Date().toISOString(),
  products: [...seen.values()],
};

const outPath = join(root, 'packages/knowledge/data/catalog.json');
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(catalog, null, 2));

const withActives = catalog.products.filter((p) => p.actives.length > 0).length;
const bySlot = {};
for (const p of catalog.products) bySlot[p.slot] = (bySlot[p.slot] || 0) + 1;
console.log(`\nWrote ${catalog.products.length} products (${withActives} with detected actives)`);
console.log('By slot:', JSON.stringify(bySlot));
