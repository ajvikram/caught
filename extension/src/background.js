if (typeof importScripts === "function") importScripts("trackers.js"); // Firefox loads it from the manifest

const ext = globalThis.browser ?? globalThis.chrome;
const LOG_LIMIT = 2000;
let writing = Promise.resolve();

function appendToLog(events) {
  // One write at a time, or two tabs logging together would lose events.
  writing = writing.then(async () => {
    const { agentLog = [] } = await ext.storage.local.get("agentLog");
    await ext.storage.local.set({ agentLog: [...agentLog, ...events].slice(-LOG_LIMIT) });
  });
  return writing;
}

async function applyBlocks(sites) {
  const old = await ext.declarativeNetRequest.getDynamicRules();
  await ext.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.map((rule) => rule.id), addRules: Caught.blockRules(sites) });
}

async function setBlocked(site, on) {
  const { blocked = [] } = await ext.storage.local.get("blocked");
  const sites = blocked.filter((s) => s !== site);
  if (on) sites.push(site);
  // Rules first: if the browser refuses them, nothing is saved and nobody is told the site is blocked.
  await applyBlocks(sites);
  await ext.storage.local.set({ blocked: sites });
}

// A new version may know more trackers than the rules made by the old one.
ext.runtime.onInstalled.addListener(async () => {
  const { blocked = [] } = await ext.storage.local.get("blocked");
  await applyBlocks(blocked);
});

// "Delete everything" empties the storage, so the rules have to go too.
ext.storage.onChanged.addListener((changes) => {
  if (changes.blocked && !changes.blocked.newValue) applyBlocks([]);
});

ext.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.type === "toTop") {
    ext.tabs.sendMessage(sender.tab.id, message.body, { frameId: 0 }).catch(() => {});
  } else if (message.type === "log") {
    appendToLog(message.events).then(() => reply(true));
    return true;
  } else if (message.type === "block") {
    setBlocked(message.site, message.on).then(() => reply(true), () => reply(false));
    return true;
  } else if (message.type === "badge") {
    ext.action.setBadgeBackgroundColor({ color: "#c81e1e" });
    ext.action.setBadgeText({ tabId: sender.tab.id, text: message.text });
  }
  return false;
});
