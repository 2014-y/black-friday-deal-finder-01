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

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-frontend.ts";
import { APP_PATH_MAX_BYTES, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, INDEX_HTML_MAX_BYTES, type DossierCaps } from "./vendor/makefun-frontend.ts";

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
// The grader runs main.ts on a read-only copy of the repository (/bot) with a
// writable /output: when MAKEFUN_OUTPUT_DIR is set, build the site straight
// into it; otherwise (local dev) build into the repo's own app/ as before.
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const APP_DIR = process.env.MAKEFUN_OUTPUT_DIR ? join(out, "app") : join(ROOT, "app");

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

// ---- hand-in: copy the built site to the output directory and write dossier.json ----
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

mkdirSync(out, { recursive: true });
// When MAKEFUN_OUTPUT_DIR is set, main() already built the site into out/app/;
// only copy it over when it was built into the repo's own app/ (local dev).
if (!process.env.MAKEFUN_OUTPUT_DIR) {
  cpSync(join(ROOT, "app"), join(out, "app"), { recursive: true });
}
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(ROOT, "screenshots"))) cpSync(join(ROOT, "screenshots"), join(out, "screenshots"), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files and directories in app/ or
// 16 MiB of app files: app/ counts beside /output's own 1000-entry cap, its screenshots/ and dossier.json).
const caps: DossierCaps = { text_max_bytes: 163840, screenshots: { max: 4, max_bytes: 262144 }, app_max_files: 993, app_max_bytes: 16777216 };
try {
  writeFileSync(
    join(out, "dossier.json"),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path with the cap it is over, and exit 1. The
  // grader keeps a run's output from you, so a local run (above) is where you read this before you submit.
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: this block is the same in every make.fun site kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). It reads only directory listings and each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString("en-US");
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // app/, walked as buildDossier walks it: every file, directory and link is an entry, and the files' sizes are summed.
  const appDir = join(dir, "app");
  const maxEntries = caps.app_max_files ?? Infinity;
  const maxAppBytes = caps.app_max_bytes ?? Infinity;
  const maxPathBytes = caps.app_path_max_bytes ?? APP_PATH_MAX_BYTES;
  if (!isDirectory(appDir)) found.push("dossier: app/ is missing or not a directory (the site is a directory of static files, its index.html at its root)");
  else {
    const files: { path: string; bytes: number }[] = [];
    let entries = 0;
    const stack = [""];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === "" ? appDir : join(appDir, rel), rel === "" ? "app/" : `app/${rel}/`)) {
        const path = rel === "" ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) found.push(`dossier cap: app/${path} is a path of ${n(pathBytes)} bytes (max ${n(maxPathBytes)})`);
        entries++;
        const st = lstatSync(join(appDir, path));
        if (st.isDirectory()) stack.push(path);
        else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: app/${path} is a symbolic link or special file (app/ holds plain files and directories only)`);
      }
    }
    if (entries > maxEntries) found.push(`dossier cap: app/ has ${n(entries)} files and directories (max ${n(maxEntries)})`);
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxAppBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `app/${f.path} (${n(f.bytes)} bytes)`);
      found.push(`dossier cap: app/'s files come to ${n(total)} bytes (max ${n(maxAppBytes)}); the largest: ${largest.join(", ")}`);
    }
    const index = files.find((f) => f.path === "index.html");
    if (index === undefined) found.push("dossier: app/index.html is missing (the page a browser opens, at app/'s root)");
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: app/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: its plain files whose names do not start with '.', in name order, as buildDossier reads them.
  const shotsDir = join(dir, "screenshots");
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push("dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)");
  else {
    const shots = listing(shotsDir, "screenshots/")
      .filter((e) => e.isFile() && !e.name.startsWith("."))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push("dossier: screenshots/ holds no image (the first by name is the cover)");
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(", ")}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, "r");
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal dossierRefusals finds, then buildDossier's own words. */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? "1 reason" : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join("\n");
}