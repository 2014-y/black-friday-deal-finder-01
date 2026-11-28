/**
 * Black Friday Deal Finder — build script.
 *
 * Reads data/deals.json (hand-checked deals), validates every entry,
 * computes discount % / savings / verdict, and generates the static site
 * in app/:
 *   app/index.html  — pre-rendered page (works with JS disabled)
 *   app/styles.css  — styles
 *   app/app.js      — search / filter / sort (no network requests)
 *   app/deals.json  — the deal data, with computed fields
 *
 * Run with Node 22.18+ (or 24):  node main.ts
 * Only Node built-in modules are used. No dependencies, no network.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

interface Deal {
  id: string;
  product: string;
  store: string;
  url: string;
  salePrice: number;
  usualPrice: number;
  category: string;
  note: string;
  checkedAt: string;
}

interface EnrichedDeal extends Deal {
  discountPct: number;
  savings: number;
  verdict: "TRUE DEAL" | "GOOD DEAL" | "FAIR DEAL" | "MILD";
  verdictClass: "badge-true" | "badge-good" | "badge-fair" | "badge-mild";
}

interface DealsFile {
  meta: { title: string; currency: string; checkedAt: string; checkedBy: string; note: string };
  deals: Deal[];
}

const ROOT = dirname(fileURLToPath(import.meta.url));
const DATA_PATH = join(ROOT, "data", "deals.json");
const SRC_DIR = join(ROOT, "src");
const APP_DIR = join(ROOT, "app");

const ALLOWED_HOSTS = ["bestbuy.com", "walmart.com", "target.com"];

function fail(message: string): never {
  throw new Error(`[build] ${message}`);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function verdictFor(pct: number): EnrichedDeal["verdict"] {
  if (pct >= 40) return "TRUE DEAL";
  if (pct >= 25) return "GOOD DEAL";
  if (pct >= 15) return "FAIR DEAL";
  return "MILD";
}

function verdictClassFor(verdict: EnrichedDeal["verdict"]): EnrichedDeal["verdictClass"] {
  if (verdict === "TRUE DEAL") return "badge-true";
  if (verdict === "GOOD DEAL") return "badge-good";
  if (verdict === "FAIR DEAL") return "badge-fair";
  return "badge-mild";
}

function validate(deal: Deal, index: number): void {
  const where = `deals[${index}] (id=${deal.id || "?"})`;
  if (!deal.id || typeof deal.id !== "string") fail(`${where}: missing id`);
  if (!deal.product) fail(`${where}: missing product`);
  if (!deal.store) fail(`${where}: missing store`);
  if (!deal.category) fail(`${where}: missing category`);
  if (!deal.note) fail(`${where}: missing note`);
  if (!deal.checkedAt) fail(`${where}: missing checkedAt`);
  if (!deal.url || !deal.url.startsWith("https://")) {
    fail(`${where}: url must be an https link`);
  }
  const hostOk = ALLOWED_HOSTS.some((h) => deal.url.includes(h));
  if (!hostOk) {
    fail(`${where}: url host not in allowlist (${ALLOWED_HOSTS.join(", ")})`);
  }
  if (typeof deal.salePrice !== "number" || deal.salePrice <= 0) {
    fail(`${where}: salePrice must be a positive number`);
  }
  if (typeof deal.usualPrice !== "number" || deal.usualPrice <= deal.salePrice) {
    fail(`${where}: usualPrice must be a number greater than salePrice`);
  }
}

function cardHtml(d: EnrichedDeal): string {
  const search = `${d.product} ${d.store} ${d.category}`.toLowerCase();
  return [
    `<article class="deal-card" data-category="${escapeHtml(d.category)}" data-store="${escapeHtml(d.store)}" data-discount="${d.discountPct}" data-price="${d.salePrice}" data-savings="${d.savings}" data-search="${escapeHtml(search)}">`,
    `  <div class="card-top"><span class="store">${escapeHtml(d.store)}</span><span class="badge ${d.verdictClass}">${d.verdict}</span></div>`,
    `  <h2>${escapeHtml(d.product)}</h2>`,
    `  <div class="price-row"><span class="sale-price">$${money(d.salePrice)}</span><span class="usual-price">$${money(d.usualPrice)}</span></div>`,
    `  <p class="save-line">Save $${money(d.savings)} <span class="pct">(${d.discountPct}% off)</span></p>`,
    `  <p class="deal-note">${escapeHtml(d.note)}</p>`,
    `  <p class="checked-at">Checked ${escapeHtml(d.checkedAt)} · ${escapeHtml(d.category)}</p>`,
    `  <a class="view-link" href="${escapeHtml(d.url)}" target="_blank" rel="noopener">View deal at ${escapeHtml(d.store)} &rarr;</a>`,
    `</article>`,
  ].join("\n");
}

function main(): void {
  const raw = readFileSync(DATA_PATH, "utf8");
  const parsed = JSON.parse(raw) as DealsFile;

  if (!parsed.deals || !Array.isArray(parsed.deals) || parsed.deals.length === 0) {
    fail("data/deals.json has no deals array");
  }

  const seenIds = new Set<string>();
  const enriched: EnrichedDeal[] = parsed.deals.map((deal, i) => {
    validate(deal, i);
    if (seenIds.has(deal.id)) fail(`duplicate id: ${deal.id}`);
    seenIds.add(deal.id);
    const savings = Math.round((deal.usualPrice - deal.salePrice) * 100) / 100;
    const pct = Math.round((1 - deal.salePrice / deal.usualPrice) * 1000) / 10;
    const verdict = verdictFor(pct);
    return { ...deal, discountPct: pct, savings, verdict, verdictClass: verdictClassFor(verdict) };
  });

  // Biggest discount first.
  enriched.sort((a, b) => b.discountPct - a.discountPct);

  const totalSavings = enriched.reduce((sum, d) => sum + d.savings, 0);
  const trueCount = enriched.filter((d) => d.verdict === "TRUE DEAL").length;
  const categories = [...new Set(enriched.map((d) => d.category))].sort();
  const stores = [...new Set(enriched.map((d) => d.store))].sort();
  const checkedAt = parsed.meta?.checkedAt ?? enriched[0].checkedAt;
  const title = parsed.meta?.title ?? "Black Friday Deal Finder 2026";

  const chips = [
    `<button type="button" class="chip" data-category="" aria-pressed="true">All</button>`,
    ...categories.map(
      (c) =>
        `<button type="button" class="chip" data-category="${escapeHtml(c)}" aria-pressed="false">${escapeHtml(c)}</button>`,
    ),
  ].join("\n        ");

  const storeOptions = stores
    .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
    .join("\n          ");

  const cards = enriched.map(cardHtml).join("\n    ");

  const template = readFileSync(join(SRC_DIR, "template.html"), "utf8");
  const dealsJson = JSON.stringify(
    { meta: parsed.meta, deals: enriched },
    null,
    2,
  ).replace(/</g, "\\u003c");

  const html = template
    .split("{{TITLE}}").join(escapeHtml(title))
    .split("{{DEAL_COUNT}}").join(String(enriched.length))
    .split("{{TRUE_COUNT}}").join(String(trueCount))
    .split("{{TOTAL_SAVINGS}}").join(money(totalSavings))
    .split("{{CHECKED_AT}}").join(escapeHtml(checkedAt))
    .split("{{CATEGORY_CHIPS}}").join(chips)
    .split("{{STORE_OPTIONS}}").join(storeOptions)
    .split("{{CARDS}}").join(cards)
    .split("{{DEALS_JSON}}").join(dealsJson);

  if (html.includes("{{")) fail("template placeholders left unreplaced");

  mkdirSync(APP_DIR, { recursive: true });
  writeFileSync(join(APP_DIR, "index.html"), html, "utf8");
  writeFileSync(join(APP_DIR, "styles.css"), readFileSync(join(SRC_DIR, "styles.css"), "utf8"), "utf8");
  writeFileSync(join(APP_DIR, "app.js"), readFileSync(join(SRC_DIR, "app.js"), "utf8"), "utf8");
  writeFileSync(
    join(APP_DIR, "deals.json"),
    JSON.stringify({ meta: parsed.meta, deals: enriched }, null, 2) + "\n",
    "utf8",
  );

  const byCategory = categories
    .map((c) => `${c}: ${enriched.filter((d) => d.category === c).length}`)
    .join(", ");
  console.log(`Built ${enriched.length} deals -> app/`);
  console.log(`  True deals: ${trueCount} | Total savings: $${money(totalSavings)}`);
  console.log(`  Stores: ${stores.join(", ")}`);
  console.log(`  ${byCategory}`);
  console.log(`  Checked: ${checkedAt}`);
  console.log("  Wrote app/index.html, app/styles.css, app/app.js, app/deals.json");
}

main();
