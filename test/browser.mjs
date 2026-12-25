// Loads the add-on in Chromium and clicks through small fake sites.
// Needs playwright-core: PLAYWRIGHT=/path/to/playwright-core/index.mjs npm run test:browser
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright-core");
const extension = process.env.EXTENSION ?? fileURLToPath(new URL("../extension", import.meta.url));
const profile = mkdtempSync(join(tmpdir(), "caught-"));
const shots = process.env.SHOTS;
const phone = Boolean(process.env.PHONE);

const call = (url) => `new Image().src=${JSON.stringify(url)}`;
const GA = "https://www.google-analytics.com/g/collect?v=2";
const META = "https://www.facebook.com/tr?id=1&ev=PageView";
const banner = (after) => `<div id="cookie-banner"><p>We use cookies.</p><button>Accept all</button><button onclick='${after}'>Reject all</button></div>`;
const pages = {
  "https://ignores.test/": `<h1>Ignores</h1><script>${call(GA)}</script>${banner(`this.parentNode.remove();setTimeout(()=>{${call(META)};${call(GA)}},2600)`)}<a href="/next">Next</a>`,
  "https://ignores.test/next": `<h1>Next page</h1><script>${call("https://bat.bing.com/action/0")}</script>`,
  "https://listens.test/": `<h1>Listens</h1><script>${call(GA)}</script>${banner(`this.parentNode.remove();${call(META)}`)}`,
  "https://passeson.test/": `<h1>Passes on</h1>${banner(`setTimeout(()=>{${call(`${GA}&gcs=G100`)}},2600)`)}`,
  "https://framed.test/": `<h1>Framed</h1><iframe src="https://consent.test/"></iframe><script>onmessage=()=>setTimeout(()=>{${call(META)}},2600)</script>`,
  "https://consent.test/": `<p>We value your privacy and use cookies</p><button onclick="parent.postMessage(1,'*')">Reject all</button>`,
  "https://shadow.test/": `<h1>Shadow</h1><consent-box></consent-box><script>const r=document.querySelector("consent-box").attachShadow({mode:"open"});r.innerHTML='<p>Cookies</p><button>Decline</button>';r.querySelector("button").onclick=()=>setTimeout(()=>{${call(META)}},2600)</script>`,
  "https://blank.test/": `<h1>Frame without an address</h1><iframe srcdoc="<p>We use cookies</p><button onclick=&quot;parent.postMessage(1,'*')&quot;>Reject all</button>"></iframe><script>onmessage=()=>setTimeout(()=>{${call(META)}},2600)</script>`,
  "https://swallows.test/": `<h1>Swallows clicks</h1>${banner(`setTimeout(()=>{${call(META)}},2600)`)}<script>addEventListener("click",(e)=>{e.stopImmediatePropagation();setTimeout(()=>{${call(META)}},2600)},true)</script>`,
  "https://invite.test/": `<h1>Lunch on Friday?</h1><div class="invite"><button>Decline</button></div><script>setTimeout(()=>{${call(META)}},2600)</script>`,
  "https://paywall.test/": `<h1>Reject by paying</h1><div id="cookie-banner"><p>We use cookies.</p><button>Accept all</button><button onclick='setTimeout(()=>{${call(META)}},2600)'>Reject and subscribe</button></div>`,
  "https://ya.ru/": `<h1>A company's own site</h1>${banner(`this.parentNode.remove();setTimeout(()=>{${call("https://mc.yandex.ru/watch/1")}},2600)`)}`,
  "https://www.tiktok.com/": `<h1>A tracker at the site's own address</h1>${banner(`this.parentNode.remove();setTimeout(()=>{${call("https://analytics.tiktok.com/api/v2/pixel")}},2600)`)}`,
  "https://shop.test/": `<h1>Shop</h1><form action="https://pay.test/done"><label>City <input name="city"></label><label>Card number <input name="cc"></label><button>Pay now</button></form>`,
  "https://blocks.test/": `<h1>Never stops</h1>${banner(`setInterval(()=>{new Image().src="${META}&n="+Math.random()},500)`)}`,
  "https://other.test/": `<h1>Another site</h1><script>setInterval(()=>{new Image().src="${META}&n="+Math.random()},500)</script>`,
  "https://pay.test/done": `<h1>Paid</h1>`,
};

const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium", headless: true, ...(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1100, height: 720 } }),
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
const sentToMeta = {}; // calls that got out, per site
try {
  context.on("requestfinished", (request) => {
    if (!request.url().startsWith(META)) return;
    const from = new URL(request.frame().url()).hostname;
    sentToMeta[from] = (sentToMeta[from] ?? 0) + 1;
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "chrome-extension:") return route.continue();
    const body = pages[url.origin + url.pathname];
    return body ? route.fulfill({ contentType: "text/html", body: `<!doctype html><meta name="viewport" content="width=device-width"><title>${url.hostname}</title>${body}` }) : route.fulfill({ contentType: "image/gif", body: "" });
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const saved = (key) => worker.evaluate((k) => chrome.storage.local.get(k), key);
  const open = async (url) => { const page = await context.newPage(); await page.goto(url); await page.waitForTimeout(300); return page; };
  const hitsAfter = async (page, site, button) => {
    // Chromium's simulated finger produces no click inside a frame of another site, so the mouse is used there.
    await (phone && site !== "framed.test" ? button.tap() : button.click());
    await page.waitForTimeout(4000);
    const record = (await saved(`site:${site}`))[`site:${site}`];
    return record && Object.fromEntries(Object.entries(record.hits).map(([owner, h]) => [owner, h.toldNo]));
  };
  const reject = (page) => page.getByRole("button", { name: /reject|decline/i });

  const checks = {
    "a site that ignores the No is caught, also on the next page": async () => {
      const page = await open("https://ignores.test/");
      assert.deepEqual(await hitsAfter(page, "ignores.test", reject(page)), { Meta: false, "Google Analytics": false });
      if (shots) await page.screenshot({ path: join(shots, "caught.png") });
      await page.click("text=Next");
      await page.waitForTimeout(1500);
      assert.ok("Microsoft Ads" in (await saved("site:ignores.test"))["site:ignores.test"].hits);
    },
    "requests already on their way do not count": async () => {
      const page = await open("https://listens.test/");
      assert.deepEqual(await hitsAfter(page, "listens.test", reject(page)), {});
      await page.waitForTimeout(6500);
      if (shots) await page.screenshot({ path: join(shots, "listened.png") });
    },
    "a No that is passed on is marked as such": async () => {
      const page = await open("https://passeson.test/");
      assert.deepEqual(await hitsAfter(page, "passeson.test", reject(page)), { "Google Analytics": true });
    },
    "a banner inside a frame works": async () => {
      const page = await open("https://framed.test/");
      assert.deepEqual(await hitsAfter(page, "framed.test", page.frameLocator("iframe").getByRole("button")), { Meta: false });
    },
    "a banner in a frame without an address works": async () => {
      const page = await open("https://blank.test/");
      assert.deepEqual(await hitsAfter(page, "blank.test", page.frameLocator("iframe").getByRole("button")), { Meta: false });
    },
    "a page that swallows clicks cannot hide them": async () => {
      const page = await open("https://swallows.test/");
      assert.deepEqual(await hitsAfter(page, "swallows.test", reject(page)), { Meta: false });
    },
    "a banner inside a shadow root works": async () => {
      const page = await open("https://shadow.test/");
      assert.deepEqual(await hitsAfter(page, "shadow.test", reject(page)), { Meta: false });
    },
    "declining something else is not a cookie choice": async () => {
      const page = await open("https://invite.test/");
      assert.equal(await hitsAfter(page, "invite.test", reject(page)), undefined);
    },
    "rejecting by subscribing is not a plain No": async () => {
      const page = await open("https://paywall.test/");
      assert.equal(await hitsAfter(page, "paywall.test", reject(page)), undefined);
    },
    "a company's own tracker does not turn its site red": async () => {
      const tiktok = await open("https://www.tiktok.com/");
      await hitsAfter(tiktok, "tiktok.com", reject(tiktok));
      assert.equal((await saved("site:tiktok.com"))["site:tiktok.com"].hits.TikTok.own, true);
      const page = await open("https://ya.ru/");
      await hitsAfter(page, "ya.ru", reject(page));
      const badge = await worker.evaluate(async () => {
        for (const { id } of await chrome.tabs.query({})) {
          const status = await chrome.tabs.sendMessage(id, { type: "status" }).catch(() => null);
          if (status?.site === "ya.ru") return chrome.action.getBadgeText({ tabId: id });
        }
      });
      assert.equal(badge, "");
      assert.equal((await saved("site:ya.ru"))["site:ya.ru"].hits["Yandex Metrica"].own, true);
    },
    "blocking stops one site's calls until it is undone": async () => {
      const page = await open("https://blocks.test/");
      const other = await open("https://other.test/");
      const sentDuring = async (ms) => {
        const before = { ...sentToMeta };
        await page.waitForTimeout(ms);
        return ["blocks.test", "other.test"].map((site) => sentToMeta[site] - (before[site] ?? 0) > 0);
      };
      assert.deepEqual(await hitsAfter(page, "blocks.test", reject(page)), { Meta: false });
      if (shots) await page.screenshot({ path: join(shots, "block-offer.png") });
      // Pages can't reach into the card, and neither can this test: "Block trackers here" is its bottom left button.
      await page.mouse.click(90, page.viewportSize().height - 52);
      await page.waitForTimeout(700);
      if (shots) await page.screenshot({ path: join(shots, "blocked.png") });
      assert.deepEqual((await saved("blocked")).blocked, ["blocks.test"]);
      assert.deepEqual(await sentDuring(2000), [false, true]);
      await page.reload();
      await reject(page).click();
      await page.waitForTimeout(1500);
      assert.equal(await page.locator("caught-card").count(), 0, "a blocked site must not be praised for listening");
      assert.deepEqual(await sentDuring(1500), [false, true]);
      await worker.evaluate(() => setBlocked("blocks.test", false));
      assert.deepEqual(await sentDuring(2000), [true, true]);
      await worker.evaluate(() => setBlocked("blocks.test", true));
      await worker.evaluate(() => chrome.storage.local.remove("blocked"));
      assert.deepEqual(await sentDuring(2000), [true, true]);
    },
    "an agent's steps are logged without what it typed": async () => {
      const page = await open("https://shop.test/");
      await page.fill("[name=city]", "Springfield");
      await page.fill("[name=cc]", "4242 4242 4242 4242");
      await page.click("text=Pay now");
      await page.waitForTimeout(1200);
      const { agentLog } = await saved("agentLog");
      const steps = agentLog.filter((e) => /shop|pay/.test(e.site)).map((e) => `${e.kind}: ${e.what}`);
      for (const step of ["open: shop.test", "fill: City", "fill: Card number", "click: Pay now", "send: pay.test", "open: pay.test"]) assert.ok(steps.includes(step), `${step} missing from ${steps.join(" | ")}`);
      assert.ok(agentLog.find((e) => e.what === "Card number").secret);
      assert.doesNotMatch(JSON.stringify(agentLog), /4242|Springfield/);
    },
  };
  const names = Object.keys(checks).filter((name) => name.includes(process.env.ONLY ?? ""));
  const results = await Promise.allSettled(names.map((name) => checks[name]()));
  names.forEach((name, i) => console.log(results[i].status === "fulfilled" ? `ok    ${name}` : `FAIL  ${name}\n      ${results[i].reason.message}`));
  process.exitCode = results.some((r) => r.status === "rejected") ? 1 : 0;

  if (shots) {
    const id = new URL(worker.url()).host;
    const page = await context.newPage();
    for (const [name, path, width, height] of [["activity", "activity.html", 390, 844], ["activity-wide", "activity.html", 1100, 900], ["popup", "popup.html", 360, 420]]) {
      await page.setViewportSize({ width, height });
      await page.goto(`chrome-extension://${id}/${path}`);
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(shots, `${name}.png`) });
    }
  }
} finally {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}
