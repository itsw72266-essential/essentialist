import axios from 'axios';
import { connectMongo } from '../src/fullstack/db/mongoose.js';
import ProductModel from '../src/fullstack/models/product.model.js';

const DELAY_MS = 1200;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PRICE_RE = /\$\s?\d+(\.\d{1,2})?/;
const NAV_JUNK_RE = /(regular price|sale price|free shipping|sold|shipping\.|views ·|·\s*views|USD\s*;|SKU:|Units in Case|wholesale)/i;

function isJunkSnippet(s) {
  if (PRICE_RE.test(s)) return true;
  if (NAV_JUNK_RE.test(s)) return true;
  // menu/breadcrumb lists like "Mascara · Eyebrows · Glitter · Eyelashes ·"
  const dotCount = (s.match(/·/g) || []).length;
  if (dotCount >= 2) return true;
  return false;
}

async function searchFacts(query) {
  try {
    const response = await axios.post(
      'https://google.serper.dev/search',
      { q: query, num: 10 },
      { headers: { 'X-API-KEY': process.env.SERPER_API_KEY, 'Content-Type': 'application/json' } }
    );
    const organic = response.data.organic || [];
    const kgDescription = response.data.knowledgeGraph?.description || '';

    const candidates = [];
    if (kgDescription && !isJunkSnippet(kgDescription)) candidates.push(kgDescription.trim());

    for (const r of organic) {
      const snippet = (r.snippet || '').replace(/\s+/g, ' ').trim();
      if (!snippet || snippet.split(' ').length < 6) continue;
      if (isJunkSnippet(snippet)) continue;
      candidates.push(snippet);
    }
    return candidates;
  } catch (err) {
    console.error(`Search failed for "${query}":`, err.message);
    return [];
  }
}

function dedupe(parts) {
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    const key = p.toLowerCase().slice(0, 50);
    if (seen.has(key)) continue;
    const near = out.some((o) => o.toLowerCase().includes(key.slice(0, 30)));
    if (near) continue;
    seen.add(key);
    out.push(p);
    if (out.length >= 5) break;
  }
  return out;
}

async function run() {
  await connectMongo();
  console.log('Connected to MongoDB.');

  const all = await ProductModel.find({}).select('name description brand').lean();
  const targets = all.filter((p) => (p.description || '').includes('$'));
  console.log(`Found ${targets.length} products with leftover $ in description.`);

  let updated = 0;
  let failed = 0;
  for (let i = 0; i < targets.length; i++) {
    const p = targets[i];
    const facts = await searchFacts(`${p.name} makeup product details ingredients benefits`);
    const clean = dedupe(facts);
    if (clean.length === 0) {
      console.log(`[${i + 1}/${targets.length}] NO CLEAN FACTS: ${p.name} — leaving as-is for manual review`);
      failed++;
      await sleep(DELAY_MS);
      continue;
    }
    const newDescription = clean.join(' ');
    await ProductModel.updateOne({ _id: p._id }, { $set: { description: newDescription } });
    updated++;
    console.log(`[${i + 1}/${targets.length}] updated: ${p.name} (${newDescription.length} chars)`);
    await sleep(DELAY_MS);
  }

  console.log(`Done. Updated ${updated}/${targets.length}, ${failed} left for manual review.`);
  process.exit(0);
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
