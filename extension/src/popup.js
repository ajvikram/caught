const ext = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

function show(title, color, detail, list) {
  const heading = Object.assign(document.createElement("h1"), { textContent: title, className: color });
  const note = Object.assign(document.createElement("p"), { textContent: detail, className: "soft" });
  $("site").replaceChildren(heading, note, ...(list ? [list] : []));
}

async function showSite() {
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  const status = await ext.tabs.sendMessage(tab.id, { type: "status" }, { frameId: 0 }).catch(() => null);
  if (!status) return show("Nothing to check here", "", "Open a website, or reload it if you just added Caught.");
  const { blocked = [] } = await ext.storage.local.get("blocked");
  const isBlocked = blocked.includes(status.site);
  offerBlock(status.site, isBlocked);
  if (isBlocked) return show(`Blocking trackers on ${status.site}`, "green", "This site can't call the trackers Caught knows. Embedded content from other sites still can.");
  if (!status.record) {
    const seen = status.seen.length;
    return show(status.site, "", seen ? `${seen} well-known tracker${seen === 1 ? "" : "s"} on this page: ${status.seen.join(", ")}. You haven't clicked "Reject all" here yet.` : "No well-known trackers seen on this page so far.");
  }
  const verdict = Caught.verdict(status.record);
  const before = status.record.before ? ` ${status.record.before} had already loaded before you answered.` : "";
  show(verdict.title, verdict.color, verdict.detail + before, verdict.list.length ? Caught.listOf(verdict.list) : null);
}

function offerBlock(site, isBlocked) {
  const button = $("block");
  button.hidden = false;
  button.className = isBlocked ? "" : "main";
  button.textContent = isBlocked ? "Stop blocking here" : "Block trackers here";
  button.onclick = async () => {
    const done = await ext.runtime.sendMessage({ type: "block", site, on: !isBlocked });
    if (done) showSite();
    else button.textContent = "The browser refused";
  };
}

async function showWatch() {
  const { watch } = await ext.storage.local.get("watch");
  $("watch").textContent = watch?.on ? "Stop watching" : "Watch my agent";
  $("watch").className = watch?.on ? "watching" : "main";
  $("watchNote").textContent = watch?.on ? `Recording since ${new Date(watch.since).toLocaleTimeString()}. Everything stays on this device.` : "Turn this on first. Caught then lists every site, click and form.";
}

$("watch").onclick = async () => {
  const { watch } = await ext.storage.local.get("watch");
  if (watch?.on) await ext.storage.local.set({ watch: { ...watch, on: false } });
  else await ext.storage.local.set({ agentLog: [], watch: { on: true, since: Date.now() } });
  showWatch();
};

showSite();
showWatch();
