(() => {
  const ext = globalThis.browser ?? globalThis.chrome;
  const isTop = window === window.top;
  // Requests already on their way when you click are not held against the site.
  const GRACE_MS = 2000;
  const CARD_WINDOW_MS = 60_000;
  const send = (message) => { try { ext.runtime.sendMessage(message)?.catch?.(() => {}); } catch { /* the add-on was updated or removed */ } };
  const tellTop = (body) => (isTop ? receive(body) : send({ type: "toTop", body }));

  // ---- Which trackers does this page call, and did they start after the No? ----
  // Banners are often in a frame without an address of its own; baseURI then gives the page it belongs to.
  const pageHost = location.hostname || new URL(document.baseURI, "https://unknown.invalid").hostname;
  const site = Caught.siteOf(pageHost);
  const storageKey = `site:${site}`;
  let record = null;
  let blocked = false;
  let cardClosed = false;
  const onClose = () => { cardClosed = true; };
  const onBlock = () => ext.runtime.sendMessage({ type: "block", site, on: true }).catch(() => false);
  let saveTimer = 0;
  const early = [];
  const seenOnPage = new Set();

  function addHit(hit) {
    // The browser still lists requests that it blocked.
    if (blocked) return;
    if (!seenOnPage.has(hit.owner)) {
      seenOnPage.add(hit.owner);
      logAgent({ kind: "tracker", what: hit.owner });
    }
    if (!record) {
      early.push(hit);
      return;
    }
    if (hit.at < record.rejectedAt + GRACE_MS) return;
    const known = record.hits[hit.owner];
    if (!known) record.hits[hit.owner] = { purpose: hit.purpose, hosts: [hit.host], toldNo: hit.toldNo, own: Caught.siteOf(hit.host) === site || Caught.isOwn(hit.owner, site), count: 1 };
    else {
      known.count += 1;
      known.toldNo &&= hit.toldNo;
      if (!known.hosts.includes(hit.host)) known.hosts.push(hit.host);
    }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 400);
  }

  function save() {
    if (blocked) return;
    ext.storage.local.set({ [storageKey]: record });
    const ignored = Object.values(record.hits).filter(Caught.ignoredNo).length;
    send({ type: "badge", text: ignored ? String(ignored) : "" });
    if (ignored && !cardClosed && Date.now() - record.rejectedAt < CARD_WINDOW_MS) Caught.showCard(record, { onClose, onBlock });
  }

  function choose(choice) {
    if (blocked) return; // the site would get credit for calls that Caught stopped
    if (choice === "yes") {
      record = null;
      Caught.hideCard();
      ext.storage.local.remove(storageKey);
      send({ type: "badge", text: "" });
      return;
    }
    record = { site, rejectedAt: Date.now(), before: new Set(early.map((h) => h.owner)).size, hits: {} };
    cardClosed = false;
    save();
    Caught.showCard(record, { checking: true, onClose });
    finishCheck();
  }

  function finishCheck() {
    const left = Math.max(record.rejectedAt + 10_000 - Date.now(), 4000);
    setTimeout(() => {
      if (!record || cardClosed || blocked) return;
      Caught.showCard(record, { onClose, onBlock });
      if (!Object.keys(record.hits).length) setTimeout(() => { if (record && !Object.keys(record.hits).length) Caught.hideCard(); }, 6000);
    }, left);
  }

  function receive(message) {
    ready.then(() => {
      if (message.type === "hits") message.hits.forEach(addHit);
      if (message.type === "choice") choose(message.choice);
    });
  }

  function restore(stored) {
    blocked = Boolean(stored.blocked?.includes(site));
    record = stored[storageKey] ?? null;
    if (!record || blocked) return;
    if (Date.now() - record.rejectedAt < CARD_WINDOW_MS) finishCheck();
    else if (Object.values(record.hits).some(Caught.ignoredNo)) save();
  }

  function blockingChanged(on) {
    if (on === blocked) return;
    blocked = on;
    if (!blocked) {
      if (record) save();
      return;
    }
    send({ type: "badge", text: "" });
    Caught.showCard({ site }, { blocked });
    setTimeout(() => { if (blocked) Caught.hideCard(); }, 6000);
  }

  const ready = isTop ? ext.storage.local.get([storageKey, "blocked"]).then(restore) : null;

  if (isTop) {
    ext.runtime.onMessage.addListener((message, _sender, reply) => {
      if (message.type === "status") reply({ site, record, seen: [...seenOnPage] });
      else receive(message);
    });
    ext.storage.onChanged.addListener((changes) => {
      if (changes.blocked) blockingChanged(Boolean(changes.blocked.newValue?.includes(site)));
    });
  }

  new PerformanceObserver((list) => {
    const hits = list.getEntries().flatMap((entry) => {
      const hit = Caught.matchTracker(entry.name);
      return hit ? [{ ...hit, at: performance.timeOrigin + entry.startTime }] : [];
    });
    if (hits.length) tellTop({ type: "hits", hits });
  }).observe({ type: "resource", buffered: true });

  // ---- What does an agent do here? Only recorded while watching is on. ----
  let watching = false;
  const queue = [];
  let flushTimer = 0;

  function logAgent(event) {
    queue.push({ at: Date.now(), site, path: location.pathname.slice(0, 80), ...event });
    if (!watching) {
      if (queue.length > 50) queue.shift();
      return;
    }
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, 300);
  }

  function flush() {
    if (watching && queue.length) send({ type: "log", events: queue.splice(0) });
  }

  function setWatching(watch) {
    // A browser driven by automation says so itself; anything else needs the switch in the popup.
    const automated = navigator.webdriver === true;
    watching = Boolean(watch?.on) || automated;
    const since = watch?.since ?? 0;
    const kept = queue.splice(0).filter((e) => automated || e.at >= since || e.kind === "open");
    if (watching) queue.push(...kept);
    flush();
  }

  if (isTop) logAgent({ kind: "open", what: location.hostname });
  ext.storage.local.get("watch").then(({ watch }) => setWatching(watch));
  ext.storage.onChanged.addListener((changes) => {
    if (!changes.watch) return;
    if (isTop && changes.watch.newValue?.on) logAgent({ kind: "open", what: location.hostname });
    setWatching(changes.watch.newValue);
  });
  addEventListener("pagehide", flush);

  // Listening on window comes before any page script that might stop the event.
  addEventListener("click", (event) => {
    const choice = Caught.choiceFromClick(event);
    const target = event.composedPath().slice(0, 5).find((el) => el instanceof Element && (el.matches("a, button, summary, input, select, [role]")));
    if (choice) {
      logAgent({ kind: "cookies", what: choice === "yes" ? "accepted" : "rejected" });
      tellTop({ type: "choice", choice });
    } else if (target && !target.matches("input:not([type=submit], [type=button], [type=checkbox], [type=radio])")) {
      logAgent({ kind: "click", what: Caught.labelOf(target) || target.localName });
    }
  }, true);

  const SECRET = /pass|card|cvc|cvv|iban|account.?n|ssn|social.?sec|passport|otp|one.?time|pin\b|secret|token/i;

  // The field's name is recorded, never what was typed into it. An agent may leave
  // without the field ever losing focus, so this can't wait for "change".
  const filled = new WeakSet();
  addEventListener("input", (event) => {
    const field = event.composedPath()[0];
    if (filled.has(field) || !(field instanceof Element) || !field.matches("input, textarea, select") || /^(checkbox|radio|button|submit)$/.test(field.type)) return;
    if (watching) filled.add(field);
    const name = field.labels?.[0]?.innerText || field.getAttribute("aria-label") || field.placeholder || field.name || field.type;
    const hints = `${field.type} ${field.name} ${field.id} ${field.autocomplete} ${name}`;
    logAgent({ kind: "fill", what: name.replace(/\s+/g, " ").trim().slice(0, 60), secret: SECRET.test(hints) });
  }, true);

  document.addEventListener("submit", (event) => {
    let to = pageHost;
    try { to = new URL(event.target.getAttribute("action") || location.href, location.href).hostname; } catch { /* odd action, keep this site */ }
    logAgent({ kind: "send", what: to });
    flush();
  }, true);
})();
