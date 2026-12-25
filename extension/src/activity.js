const ext = globalThis.browser ?? globalThis.chrome;
const storage = ext?.storage?.local;
const $ = (id) => document.getElementById(id);
const SHOWN = 12;

const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};

const row = (item) => make("li", { className: item.alert ? "alert" : "" }, make("span", { textContent: item.text }), make("span", { textContent: [item.note, item.count > 1 ? `${item.count}×` : ""].filter(Boolean).join(", ") }));

function drawGroup({ name, items }) {
  const parts = [make("h3", { textContent: `${name} (${items.length})` }), make("ul", {}, ...items.slice(0, SHOWN).map(row))];
  if (items.length > SHOWN) parts.push(make("details", {}, make("summary", { textContent: `${items.length - SHOWN} more` }), make("ul", {}, ...items.slice(SHOWN).map(row))));
  return parts;
}

const drawReport = (report) => [make("h2", { textContent: report.title }), make("p", { className: "soft", textContent: report.detail }), ...report.groups.flatMap(drawGroup)];

function drawSites(saved) {
  const records = Object.entries(saved).filter(([key]) => key.startsWith("site:")).map(([, record]) => ({ record, verdict: Caught.verdict(record) }));
  const order = { red: 0, amber: 1, green: 2 };
  records.sort((a, b) => order[a.verdict.color] - order[b.verdict.color] || b.verdict.list.length - a.verdict.list.length);
  const broke = records.filter((r) => r.verdict.color === "red").length;
  const title = records.length ? `${broke} of ${records.length} sites kept calling trackers after your No` : "No sites checked yet";
  $("sites").replaceChildren(make("h2", { textContent: title }), records.length
    ? make("div", {}, ...records.map(({ record, verdict }) => {
        const summary = make("summary", { className: verdict.color, textContent: `${record.site}: ${verdict.color === "red" ? `${verdict.list.filter((h) => !h.toldNo).length} kept calling` : verdict.color === "amber" ? "called, but passed on your No" : "listened"}${saved.blocked?.includes(record.site) ? ", now blocked" : ""}` });
        return make("details", {}, summary, verdict.list.length ? Caught.listOf(verdict.list) : make("p", { className: "soft", textContent: verdict.detail }));
      }))
    : make("p", { className: "soft", textContent: 'Visit a site and click "Reject all". Caught does the rest.' }));
}

async function draw() {
  if (!storage) return;
  const saved = await storage.get(null);
  drawSites(saved);
  const events = saved.agentLog ?? [];
  $("agent").replaceChildren(...(events.length ? drawReport(Caught.readWatch(events)) : [make("h2", { textContent: "No agent watched yet" }), make("p", { className: "soft", textContent: 'Open Caught from the browser bar and tap "Watch my agent" before you hand over.' })]));
}

$("file").onchange = async () => {
  const [file] = $("file").files;
  if (!file) return;
  const report = Caught.readLog(await file.text());
  $("log").replaceChildren(...(report ? drawReport(report) : [make("h3", { className: "red", textContent: "This file isn't a log Caught can read yet." })]));
};

$("clear").onclick = async () => {
  if (!confirm("Delete all sites and agent activity saved on this device?")) return;
  await storage.clear();
  draw();
};

draw();
ext?.storage?.onChanged.addListener(draw);
