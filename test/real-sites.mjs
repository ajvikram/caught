// Visits real sites, clicks "Reject all" where one is offered, and prints what Caught recorded.
// Usage: PLAYWRIGHT=... node test/real-sites.mjs site1 site2 ...
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright-core");
const extension = fileURLToPath(new URL("../extension", import.meta.url));
const profile = mkdtempSync(join(tmpdir(), "caught-"));
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium", headless: true, viewport: { width: 1280, height: 850 }, locale: "en-GB", timezoneId: "Europe/London",
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
const NO = /^\s*(reject|decline|refuse|alle ablehnen|ablehnen|tout refuser|refuser|continuer sans accepter|weigeren|alles weigeren|afwijzen|rechazar|rifiuta|avvisa|neka|only necessary|necessary cookies only|use necessary|essential cookies only|continue without|i do not accept|nur notwendige)/i;

async function visit(site) {
  const page = await context.newPage();
  try {
    await page.goto(`https://${site}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
    let button = null;
    for (let i = 0; i < 8 && !button; i++) {
      await page.waitForTimeout(1000);
      for (const frame of page.frames()) {
        const found = frame.locator("button, a, [role=button], input[type=submit], input[type=button]").filter({ hasText: NO, visible: true }).first();
        if (await found.count().catch(() => 0)) { button = found; break; }
      }
    }
    if (!button) return `${site}: no reject button found`;
    const label = (await button.innerText()).trim();
    await button.click({ timeout: 4000 });
    await page.waitForTimeout(11000);
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `real-${site}.png`) });
    const all = await worker.evaluate(() => chrome.storage.local.get(null));
    const host = new URL(page.url()).hostname;
    const record = Object.values(all).find((r) => r?.rejectedAt && (host === r.site || host.endsWith(`.${r.site}`)));
    if (!record) return `${site}: clicked "${label}" but Caught MISSED the click`;
    const hits = Object.entries(record.hits).map(([o, h]) => `${o}${h.toldNo ? " (told no)" : ""} x${h.count}${process.env.HOSTS ? ` [${h.hosts}]` : ""}`);
    return `${site}: "${label}" -> ${hits.join(", ") || "nothing"}; before the answer: ${record.before}`;
  } catch (error) {
    return `${site}: ${error.message.split("\n")[0]}`;
  } finally {
    await page.close();
  }
}

const queue = process.argv.slice(2);
await Promise.all(Array.from({ length: 10 }, async () => { while (queue.length) console.log(await visit(queue.shift())); }));
await context.close();
rmSync(profile, { recursive: true, force: true });
