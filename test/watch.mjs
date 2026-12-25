// Checks the "Watch my agent" switch in a browser that does not say it is automated.
// PLAYWRIGHT=/path/to/playwright-core/index.mjs node test/watch.mjs
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright-core");
const extension = fileURLToPath(new URL("../extension", import.meta.url));
const profile = mkdtempSync(join(tmpdir(), "caught-"));
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium", headless: true, viewport: { width: 390, height: 844 },
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, "--disable-blink-features=AutomationControlled"],
});
try {
  await context.route("https://*.test/**", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><title>t</title><button>Buy</button><label>Email <input name="email"></label>` }));
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const log = async () => ((await worker.evaluate(() => chrome.storage.local.get("agentLog"))).agentLog ?? []).map((e) => `${e.kind} ${e.what}`);
  const page = await context.newPage();
  await page.goto("https://shop.test/");
  assert.equal(await page.evaluate(() => navigator.webdriver), false);
  await page.click("button");
  await page.waitForTimeout(700);
  assert.deepEqual(await log(), []);
  console.log("ok    nothing is recorded before the switch is on");

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
  await popup.click("text=Watch my agent");
  await page.waitForTimeout(500);
  await page.click("button");
  await page.fill("input", "someone@example.com");
  await page.goto("https://bank.test/");
  await page.waitForTimeout(800);
  assert.deepEqual(await log(), ["open shop.test", "click Buy", "fill Email", "open bank.test"]);
  console.log("ok    the switch records what happens from then on, in open tabs too");

  await popup.click("text=Stop watching");
  await page.waitForTimeout(300);
  await page.click("button");
  await page.waitForTimeout(700);
  assert.equal((await log()).length, 4);
  console.log("ok    switching it off stops the recording and keeps the list");
} finally {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}
