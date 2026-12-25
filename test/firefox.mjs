// Runs the add-on in Firefox, whose engine Firefox for Android shares, on two fake sites at phone size.
// Needs the ws package: WS=/path/to/ws/wrapper.mjs node test/firefox.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { WebSocket } = await import(process.env.WS ?? "ws");
const firefox = process.env.FIREFOX ?? "/Applications/Firefox.app/Contents/MacOS/firefox";
const extension = process.env.EXTENSION ?? fileURLToPath(new URL("../extension", import.meta.url));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const site = (after) => `<!doctype html><meta name="viewport" content="width=device-width"><h1>Shop</h1><div id="cookie-banner"><p>We use cookies.</p><button>Reject all</button></div><script>document.querySelector("button").onclick=()=>{${after}}</script>`;
const pages = {
  "ignores.test": site(`setInterval(()=>{new Image().src="http://www.facebook.com/tr?n="+Math.random()},500)`),
  "listens.test": site(""),
};
// Firefox sends every request to this proxy, so no real site is contacted.
let trackerCalls = 0;
const proxy = http.createServer((request, reply) => {
  if (request.headers.host === "www.facebook.com") trackerCalls += 1;
  const page = pages[request.headers.host];
  reply.writeHead(200, { "content-type": page ? "text/html" : "image/gif" }).end(page ?? "");
}).listen(0, "127.0.0.1");
await new Promise((done) => proxy.once("listening", done));

const profile = mkdtempSync(join(tmpdir(), "caught-ff-"));
const prefs = {
  "network.proxy.type": 1, "network.proxy.http": "127.0.0.1", "network.proxy.http_port": proxy.address().port,
  "network.stricttransportsecurity.preloadlist": false, "dom.security.https_first": false, "dom.security.https_first_schemeless": false,
  "browser.shell.checkDefaultBrowser": false, "datareporting.policy.dataSubmissionEnabled": false, "app.update.disabledForTesting": true,
};
writeFileSync(join(profile, "user.js"), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join("\n"));

const browser = spawn(firefox, ["--headless", "--no-remote", "--profile", profile, "--remote-debugging-port", "0"], { stdio: ["ignore", "ignore", "pipe"] });
try {
  const address = await new Promise((done, fail) => {
    let text = "";
    browser.stderr.on("data", (chunk) => { text += chunk; const m = /WebDriver BiDi listening on (ws:\S+)/.exec(text); if (m) done(m[1]); });
    setTimeout(() => fail(new Error(`Firefox did not start: ${text.slice(-300)}`)), 25_000);
  });
  const socket = new WebSocket(`${address}/session`);
  await new Promise((done) => socket.once("open", done));
  const waiting = new Map();
  socket.on("message", (data) => {
    const m = JSON.parse(data);
    const w = waiting.get(m.id);
    if (w) m.type === "error" ? w.fail(new Error(`${m.error}: ${m.message}`)) : w.done(m.result);
  });
  let id = 0;
  const send = (method, params = {}) => new Promise((done, fail) => { waiting.set(++id, { done, fail }); socket.send(JSON.stringify({ id, method, params })); });

  await send("session.new", { capabilities: {} });
  await send("webExtension.install", { extensionData: { type: "path", path: extension } });
  const evaluate = async (context, expression) => {
    const { result, exceptionDetails } = await send("script.evaluate", { expression, target: { context }, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value;
  };
  const tap = (context, x, y) => send("input.performActions", { context, actions: [{ type: "pointer", id: "finger", parameters: { pointerType: "touch" }, actions: [{ type: "pointerMove", x, y }, { type: "pointerDown", button: 0 }, { type: "pause", duration: 60 }, { type: "pointerUp", button: 0 }] }] });
  const visit = async (host) => {
    const { context } = await send("browsingContext.create", { type: "tab" });
    await send("browsingContext.setViewport", { context, viewport: { width: 390, height: 844 } });
    await send("browsingContext.navigate", { context, url: `http://${host}/`, wait: "complete" });
    await wait(500);
    const { x, y } = JSON.parse(await evaluate(context, `(()=>{const r=document.querySelector("button").getBoundingClientRect();return JSON.stringify({x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)})})()`));
    await tap(context, x, y);
    await wait(4000);
    if (process.env.SHOTS) writeFileSync(join(process.env.SHOTS, `firefox-${host}.png`), Buffer.from((await send("browsingContext.captureScreenshot", { context })).data, "base64"));
    return context;
  };
  // Firefox keeps automation out of add-on pages, so the card itself is the evidence:
  // it stays when a tracker was called and goes away by itself when none was.
  const hasCard = (context) => evaluate(context, `document.querySelector("caught-card") !== null`);
  const [ignores, listens] = await Promise.all([visit("ignores.test"), visit("listens.test")]);
  assert.deepEqual([await hasCard(ignores), await hasCard(listens)], [true, true]);
  await wait(13_500);
  assert.deepEqual([await hasCard(ignores), await hasCard(listens)], [true, false]);
  console.log("ok    Firefox catches the site that ignores the No and clears the one that listens");
  // "Block trackers here" is the card's bottom left button.
  assert.ok(trackerCalls > 0);
  await tap(ignores, 90, 844 - 52);
  await wait(1000);
  const before = trackerCalls;
  await wait(2500);
  assert.equal(trackerCalls, before);
  console.log("ok    Firefox stops the calls once the site is blocked");
} finally {
  browser.kill();
  proxy.close();
  await wait(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
process.exit();
