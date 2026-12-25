import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

for (const name of ["trackers", "consent", "card", "logs"]) {
  vm.runInThisContext(readFileSync(new URL(`../extension/src/${name}.js`, import.meta.url), "utf8"), { filename: `${name}.js` });
}
const { blockRules, matchTracker, siteOf, isOwn, readChoice, verdict, readLog, readWatch } = globalThis.Caught;
const groupOf = (report, name) => report.groups.find((g) => g.name === name)?.items ?? [];

test("known trackers are matched by domain and path", () => {
  assert.equal(matchTracker("https://region1.google-analytics.com/g/collect?v=2").owner, "Google Analytics");
  assert.equal(matchTracker("https://www.facebook.com/tr/?id=1").owner, "Meta");
  assert.equal(matchTracker("https://www.facebook.com/somepage"), null);
  assert.equal(matchTracker("https://notgoogle-analytics.com/x"), null);
  assert.equal(matchTracker("data:image/gif;base64,AAAA"), null);
});

test("blocking covers every tracker on the list, for the chosen sites only", () => {
  const rules = blockRules(["news.test"]);
  assert.ok(rules[0].condition.requestDomains.includes("google-analytics.com"));
  assert.ok(!rules[0].condition.requestDomains.includes("facebook.com"));
  assert.ok(rules.some((r) => r.condition.urlFilter === "||facebook.com/tr"));
  assert.ok(rules.every((r) => r.action.type === "block" && r.condition.initiatorDomains[0] === "news.test"));
  assert.equal(new Set(rules.map((r) => r.id)).size, rules.length);
  assert.deepEqual(blockRules([]), []);
});

test("Google's consent signal is read per purpose", () => {
  const ga = (gcs) => matchTracker(`https://www.google-analytics.com/g/collect?gcs=${gcs}`).toldNo;
  assert.equal(ga("G100"), true);
  assert.equal(ga("G110"), true);
  assert.equal(ga("G101"), false);
  assert.equal(ga("G111"), false);
  assert.equal(matchTracker("https://ad.doubleclick.net/x?gcs=G101").toldNo, true);
  assert.equal(matchTracker("https://www.google-analytics.com/g/collect").toldNo, false);
});

test("an ad industry consent string without any purpose is a No", () => {
  const consent = (purposes) => {
    const bytes = Buffer.alloc(24);
    bytes[0] = 2 << 2;
    bytes.writeUIntBE(purposes, 19, 3);
    return matchTracker(`https://ib.adnxs.com/getuid?gdpr=1&gdpr_consent=${bytes.toString("base64url")}.YAAA`).toldNo;
  };
  assert.equal(consent(0), true);
  assert.equal(consent(0x800000), false);
  assert.equal(matchTracker("https://ib.adnxs.com/getuid?gdpr=0&gdpr_consent=").toldNo, false);
});

test("sites are grouped without their subdomain", () => {
  assert.equal(siteOf("www.example.com"), "example.com");
  assert.equal(siteOf("shop.example.co.uk"), "example.co.uk");
  assert.equal(siteOf("news.example.de"), "example.de");
  assert.equal(siteOf("127.0.0.1"), "127.0.0.1");
});

test("reject and accept buttons are told apart", () => {
  for (const no of ["Reject all", "REJECT ALL COOKIES", "Decline", "Reject additional cookies", "Accept only necessary", "Necessary cookies only", "Use essential cookies only",
    "Allow essential cookies", "I do not accept", "Continue without accepting", "Alle ablehnen", "Nur notwendige Cookies", "Tout refuser", "Continuer sans accepter", "Rechazar todo",
    "Rifiuta tutto", "Alles weigeren", "Avvisa alla", "Kun nødvendige", "Odrzuć wszystkie"]) assert.equal(readChoice(no), "no", no);
  for (const yes of ["Accept all", "Allow all cookies", "I agree", "Alle akzeptieren", "Tout accepter", "Aceptar todo", "Accetta tutti", "OK"]) assert.equal(readChoice(yes), "yes", yes);
  for (const neither of ["Manage options", "Settings", "Cookie policy", "Save choices", "Okta login", ""]) assert.equal(readChoice(neither), null, neither);
});

test("a button that rejects only on a condition, or opens settings, is not a No", () => {
  for (const unclear of ["Reject and manage cookies", "Reject and subscribe", "Reject & pay", "Rifiuta e abbonati", "Refuser et s'abonner", "Ablehnen und abonnieren", "Rechazar y suscribirse",
    "ablehnen, ändern oder widerrufen", "Odrzucam i chcę dowiedzieć się więcej"]) assert.equal(readChoice(unclear), null, unclear);
  for (const no of ["Reject all and save settings", "Decline all optional cookies", "Deny Non-Essential", "Rejeitar cookies"]) assert.equal(readChoice(no), "no", no);
});

test("a company's own sites are recognised, sites with a similar name are not", () => {
  for (const [owner, site] of [["Yandex Metrica", "ya.ru"], ["Yandex Metrica", "yandex.com.tr"], ["HubSpot", "hubspot.com"], ["Google Ads", "youtube.com"], ["Google Analytics", "google.co.uk"],
    ["Meta", "instagram.com"]]) assert.equal(isOwn(owner, site), true, site);
  for (const [owner, site] of [["Google Analytics", "hubspot.com"], ["HubSpot", "nothubspot.com"], ["Google Ads", "google-news.example"], ["Microsoft Ads", "office.co.uk"], ["Teads", "example.com"]]) assert.equal(isOwn(owner, site), false, site);
});

test("the verdict separates ignoring a No from passing it on", () => {
  const hit = (toldNo) => ({ purpose: "ads", hosts: ["x"], toldNo, count: 1 });
  assert.equal(verdict({ site: "a.com", hits: {} }).color, "green");
  assert.equal(verdict({ site: "a.com", hits: { Meta: hit(true) } }).color, "amber");
  const red = verdict({ site: "a.com", hits: { Google: hit(true), Meta: hit(false) } });
  assert.equal(red.color, "red");
  assert.match(red.title, /still called 1 tracker\./);
});

test("a company's own tracker is neither held against its site nor praised", () => {
  const own = { purpose: "analytics", hosts: ["x"], toldNo: false, own: true, count: 1 };
  const alone = verdict({ site: "ya.ru", hits: { "Yandex Metrica": own } });
  assert.equal(alone.color, "amber");
  assert.match(alone.title, /own tracker/);
  const mixed = verdict({ site: "ya.ru", hits: { "Yandex Metrica": own, Meta: { ...own, own: false } } });
  assert.equal(mixed.color, "red");
  assert.match(mixed.title, /still called 1 tracker\./);
});

test("a Claude Code log is turned into what the agent touched", () => {
  const use = (id, name, input) => JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } });
  const log = [
    use("1", "Bash", { command: "curl -s https://api.example.com/v1 | head" }),
    use("1", "Bash", { command: "curl -s https://api.example.com/v1 | head" }),
    use("2", "Read", { file_path: "/work/app/.env" }),
    use("3", "Edit", { file_path: "/work/app/main.js" }),
    use("4", "Bash", { command: "rm -rf build" }),
    use("5", "mcp__my_browser__batch", { actions: [{ name: "navigate", input: { url: "https://news.example.org/a" } }] }),
    use("6", "Bash", { command: "curl http://localhost:3000/health" }),
    '{"type":"assistant","message":{"content":[{"type":"tool_u',
  ].join("\n");
  const report = readLog(log);
  assert.deepEqual(groupOf(report, "Websites contacted").map((i) => [i.text, i.count]), [["api.example.com", 1], ["news.example.org", 1]]);
  assert.equal(groupOf(report, "Files read")[0].alert, true);
  assert.equal(groupOf(report, "Files changed")[0].alert, false);
  assert.equal(groupOf(report, "Commands run")[0].note, "deletes files");
  assert.deepEqual(groupOf(report, "Connected services used").map((i) => i.text), ["my browser"]);
});

test("an iPhone App Privacy Report lists AI apps first", () => {
  const net = (bundleID, domain, hits) => JSON.stringify({ type: "networkActivity", bundleID, domain, hits, context: "", domainOwner: "", domainType: 2, initiatedType: "AppInitiated" });
  const access = (kind) => JSON.stringify({ type: "access", kind, category: "microphone", accessor: { identifier: "com.openai.chat", identifierType: "bundleID" } });
  const report = readLog([net("com.example.game", "a.example.com", 3), net("com.example.game", "b.example.com", 1), net("com.example.game", "app-measurement.com", 1),
    net("com.openai.chat", "chatgpt.com", 10), access("intervalBegin"), access("intervalEnd")].join("\n"));
  assert.deepEqual(report.groups.map((g) => g.name), ["ChatGPT", "com.example.game"]);
  assert.deepEqual(report.groups[0].items.map((i) => [i.text, i.count, i.alert]), [["Used your microphone", 1, true], ["chatgpt.com", 10, false]]);
});

test("a watched agent's sensitive fields and accepted cookies stand out", () => {
  const report = readWatch([
    { kind: "open", site: "shop.example", what: "Shop" },
    { kind: "cookies", site: "shop.example", what: "accepted" },
    { kind: "fill", site: "shop.example", what: "Card number", secret: true },
    { kind: "fill", site: "shop.example", what: "City", secret: false },
    { kind: "send", site: "shop.example", what: "pay.example" },
  ]);
  assert.equal(groupOf(report, "Cookie choices made for you")[0].alert, true);
  assert.deepEqual(groupOf(report, "Fields filled in").map((i) => i.note), ["sensitive field", ""]);
});

test("other files are refused", () => {
  assert.equal(readLog("hello\nworld"), null);
  assert.equal(readLog('{"a":1}'), null);
});
