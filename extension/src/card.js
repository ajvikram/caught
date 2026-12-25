globalThis.Caught ??= {};

(() => {
  const CSS = `
    :host { all: initial; }
    .card { position: fixed; z-index: 2147483647; left: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); width: min(340px, calc(100vw - 32px));
      box-sizing: border-box; padding: 16px 18px; border-radius: 14px; background: #fffdf8; color: #17140f; font: 15px/1.45 system-ui, sans-serif;
      box-shadow: 0 0 0 1px #17140f1f, 0 12px 36px #0000003d; }
    h2 { margin: 0 28px 4px 0; font-size: 19px; line-height: 1.25; font-weight: 750; text-wrap: balance; }
    p { margin: 0; } ul { margin: 10px 0 0; padding: 0; list-style: none; max-height: 34vh; overflow: auto; }
    li { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; border-top: 1px solid #17140f17; } li span { opacity: .66; }
    .red h2 { color: #b91c1c; } .green h2 { color: #05603a; } .amber h2 { color: #93370d; }
    .row { display: flex; gap: 8px; margin-top: 12px; }
    button { font: 600 15px/1 system-ui, sans-serif; color: inherit; background: none; border: 1px solid #17140f3d; border-radius: 9px; min-height: 40px; padding: 0 14px; cursor: pointer; }
    button.main { background: #17140f; color: #fffdf8; border-color: #17140f; }
    button.close { position: absolute; top: 6px; right: 6px; border: 0; width: 40px; padding: 0; font-size: 20px; }
    button:focus-visible { outline: 3px solid #2563eb; outline-offset: 2px; }
    @media (prefers-color-scheme: dark) {
      .card { background: #1d1a15; color: #f6f1e7; box-shadow: 0 0 0 1px #ffffff24, 0 12px 36px #000000a6; } li { border-color: #ffffff1f; }
      .red h2 { color: #ff8f86; } .green h2 { color: #6fd8a4; } .amber h2 { color: #f7b267; }
      button { border-color: #ffffff4d; } button.main { background: #f6f1e7; color: #1d1a15; }
    }`;

  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  // record.hits is { owner: { purpose, hosts, toldNo, own } }; toldNo means every call carried the visitor's No,
  // own that the tracker belongs to the company behind the site.
  Caught.ignoredNo = (hit) => !hit.toldNo && !hit.own;

  Caught.verdict = (record, blocked = false) => {
    if (blocked) return { color: "green", title: `Caught now blocks known trackers on ${record.site}.`, detail: "To undo this, open Caught from the browser bar.", list: [] };
    const all = Object.entries(record.hits).map(([owner, hit]) => ({ owner, ...hit }));
    const ignored = all.filter(Caught.ignoredNo);
    const own = all.filter((h) => h.own);
    const told = all.filter((h) => h.toldNo && !h.own);
    if (ignored.length) {
      return { color: "red", title: `You said no. ${record.site} still called ${count(ignored.length, "tracker")}.`, detail: "", list: [...ignored, ...told, ...own] };
    }
    if (told.length) {
      return { color: "amber", title: `${record.site} called ${count(told.length, "tracker")}, but passed on your No.`, detail: "It asked them not to use the visit for this purpose.", list: [...told, ...own] };
    }
    if (own.length) {
      return { color: "amber", title: `${record.site} called only its own tracker.`, detail: "No well-known tracker of another company was called since you clicked.", list: own };
    }
    return { color: "green", title: `${record.site} listened to your No.`, detail: "No well-known trackers called since you clicked.", list: [] };
  };

  const noteFor = (hit) => hit.purpose + (hit.own ? ", its own" : hit.toldNo ? ", told no" : "");

  function draw(record) {
    const { title, list } = Caught.verdict(record);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1080;
    const g = canvas.getContext("2d");
    const line = (text, y, size, weight, color, x = 90) => {
      g.fillStyle = color;
      g.font = `${weight} ${size}px system-ui, sans-serif`;
      g.fillText(text, x, y);
    };
    g.fillStyle = "#fffdf8";
    g.fillRect(0, 0, 1080, 1080);
    g.fillStyle = "#b91c1c";
    g.fillRect(0, 0, 1080, 28);
    g.font = "800 76px system-ui, sans-serif";
    let y = 170;
    let words = "";
    for (const word of title.split(" ")) {
      if (words && g.measureText(`${words} ${word}`).width > 900) {
        line(words, y, 76, 800, "#17140f");
        y += 92;
        words = word;
      } else words = words ? `${words} ${word}` : word;
    }
    line(words, y, 76, 800, "#17140f");
    y += 100;
    for (const hit of list.slice(0, 7)) {
      line(hit.owner, y, 42, 600, "#17140f");
      g.textAlign = "right";
      line(noteFor(hit), y, 36, 400, "#6b6459", 990);
      g.textAlign = "left";
      y += 66;
    }
    if (list.length > 7) line(`and ${list.length - 7} more`, y, 36, 400, "#6b6459");
    line(`Checked with Caught, ${new Date().toLocaleDateString()}`, 1010, 32, 400, "#6b6459");
    return new Promise((done) => canvas.toBlob(done, "image/png"));
  }

  async function share(record) {
    const file = new File([await draw(record)], `caught-${record.site}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (error) {
        if (error.name === "AbortError") return; // closed the share sheet
      }
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }

  const make = (tag, props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };

  Caught.listOf = (list) => make("ul", {}, ...list.map((hit) => make("li", {}, hit.owner, make("span", { textContent: noteFor(hit) }))));

  let host = null;
  Caught.hideCard = () => { host?.remove(); host = null; };

  Caught.showCard = (record, { checking = false, blocked = false, onClose = () => {}, onBlock } = {}) => {
    Caught.hideCard();
    host = document.createElement("caught-card");
    const root = host.attachShadow({ mode: "closed" });
    const v = checking ? { color: "", title: "Checking your No…", detail: `Watching what ${record.site} does next.`, list: [] } : Caught.verdict(record, blocked);
    const card = make("div", { className: `card ${v.color}` }, make("h2", { textContent: v.title }), make("p", { textContent: v.detail }));
    card.setAttribute("role", "status");
    if (v.list.length) card.append(Caught.listOf(v.list));
    if (v.color === "red") {
      const block = make("button", { className: "main", textContent: "Block trackers here" });
      block.onclick = async () => { if (!(await onBlock())) block.textContent = "Couldn't block"; };
      card.append(make("div", { className: "row" }, block, make("button", { textContent: "Share picture", onclick: () => share(record) })));
    }
    const close = make("button", { className: "close", textContent: "×", onclick: () => { Caught.hideCard(); onClose(); } });
    close.setAttribute("aria-label", "Close");
    card.append(close);
    root.append(make("style", { textContent: CSS }), card);
    document.documentElement.append(host);
  };
})();
