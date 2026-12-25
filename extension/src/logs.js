globalThis.Caught ??= {};

(() => {
  const SECRET_FILE = /(^|[/\s"'=])(\.env(\.\w+)?|\.netrc|\.npmrc|\.pypirc|id_(rsa|ed25519|ecdsa)|credentials(\.json)?|[^/\s"']+\.(pem|p12|keychain(-db)?))(?=$|[\s"';|&)])|\.ssh\/|\.aws\/|\.gnupg\//i;
  const RISKY = [
    [/\brm\s+(-\w*\s+)*-\w*[rf]/, "deletes files"],
    [/\b(curl|wget)\b[^|\n]*\|\s*(sudo\s+)?(ba|z)?sh\b/, "runs a downloaded script"],
    [/\bsudo\b/, "asks for admin rights"],
    [/\bgit\s+(-C\s+\S+\s+)?push\b/, "sends code out"],
    [/\bgit\s+(-C\s+\S+\s+)?reset\s+--hard|\bgit\s+(-C\s+\S+\s+)?clean\s+-\w*f/, "discards changes"],
  ];
  const AI_APPS = {
    "com.openai.chat": "ChatGPT", "com.anthropic.claude": "Claude", "com.google.gemini": "Gemini", "ai.x.GrokApp": "Grok",
    "ai.perplexity.app": "Perplexity", "com.microsoft.copilot": "Copilot", "com.deepseek.chat": "DeepSeek",
  };

  const hostOf = (address) => { try { return new URL(address).hostname; } catch { return ""; } };
  const isLocal = (host) => !host || host === "localhost" || /^(127|10|192\.168)\./.test(host) || host.endsWith(".local") || host.endsWith(".test");

  // Counts repeats and keeps the first note given for each line.
  class Tally {
    items = new Map();
    add(text, { note = "", alert = false, count = 1 } = {}) {
      if (!text) return;
      const item = this.items.get(text) ?? { text, note, alert, count: 0 };
      item.count += count;
      item.alert ||= alert;
      item.note ||= note;
      this.items.set(text, item);
    }
    list() {
      return [...this.items.values()].sort((a, b) => b.alert - a.alert || b.count - a.count);
    }
  }
  const group = (name, tally) => ({ name, items: tally.list() });
  const report = (title, detail, groups) => ({ title, detail, groups: groups.filter((g) => g.items.length) });

  function* jsonLines(text) {
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      try { yield JSON.parse(line); } catch { /* a cut-off last line is normal in a live log */ }
    }
  }

  function readClaudeCode(lines) {
    const sites = new Tally(), searches = new Tally(), read = new Tally(), changed = new Tally(), commands = new Tally(), services = new Tally();
    const done = new Set();
    const visit = (address) => { const host = hostOf(address); if (!isLocal(host)) sites.add(host); };
    const file = (tally, path) => tally.add(path, SECRET_FILE.test(path) ? { alert: true, note: "may hold secrets" } : {});

    function runCommand(command) {
      const risk = RISKY.find(([pattern]) => pattern.test(command));
      const secret = SECRET_FILE.test(command);
      commands.add(command.replace(/\s+/g, " ").trim().slice(0, 140), { alert: Boolean(risk) || secret, note: risk?.[1] ?? (secret ? "names a file that may hold secrets" : "") });
      for (const [, address] of command.matchAll(/\b(?:curl|wget)\b[^\n|;]*?(https?:\/\/[^\s"'\\)]+)/g)) visit(address);
      if (/(^|[\s;&|(])gh\s+(api|pr|issue|repo|search|run|release)\b/.test(command)) sites.add("api.github.com");
    }

    function useTool(name, input) {
      if (name === "Bash" && input.command) runCommand(input.command);
      else if (name === "Read") file(read, input.file_path);
      else if (/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(name)) file(changed, input.file_path ?? input.notebook_path);
      else if (name === "WebFetch") visit(input.url);
      else if (name === "WebSearch") searches.add(input.query);
      else if (name.startsWith("mcp__")) {
        services.add(name.split("__")[1].replaceAll("_", " "));
        for (const step of [input, ...(Array.isArray(input.actions) ? input.actions.map((a) => a.input ?? {}) : [])]) if (typeof step.url === "string") visit(step.url);
      }
    }

    for (const line of lines) {
      const content = line.message?.content;
      if (line.type !== "assistant" || !Array.isArray(content)) continue;
      for (const part of content) {
        if (part.type !== "tool_use" || done.has(part.id)) continue;
        done.add(part.id);
        useTool(part.name, part.input ?? {});
      }
    }
    return report("Claude Code session", `Actions: ${done.size}. The log shows what the agent asked for, not what each program did by itself.`, [
      group("Websites contacted", sites), group("Web searches", searches), group("Files read", read), group("Files changed", changed),
      group("Commands run", commands), group("Connected services used", services)]);
  }

  function readPhoneReport(lines) {
    const apps = new Map();
    const appFor = (id) => {
      if (!apps.has(id)) apps.set(id, { name: AI_APPS[id] ?? id, ai: id in AI_APPS, tally: new Tally() });
      return apps.get(id);
    };
    for (const line of lines) {
      if (line.type === "networkActivity" && line.bundleID) {
        const tracker = Caught.matchTracker(`https://${line.domain}/`);
        appFor(line.bundleID).tally.add(line.domain, { count: line.hits ?? 1, alert: Boolean(tracker), note: tracker ? `${tracker.owner}, ${tracker.purpose}` : line.context ? `through ${line.context}` : "" });
      } else if (line.type === "access" && line.kind !== "intervalEnd" && line.accessor?.identifier) {
        appFor(line.accessor.identifier).tally.add(`Used your ${line.category}`, { alert: true });
      }
    }
    const sorted = [...apps.values()].sort((a, b) => b.ai - a.ai || b.tally.items.size - a.tally.items.size);
    const ai = sorted.filter((a) => a.ai).length;
    return report("iPhone app activity", `Last 7 days. Apps: ${sorted.length}. Known AI apps, listed first: ${ai}.`, sorted.map((a) => group(a.name, a.tally)));
  }

  Caught.readLog = (text) => {
    const lines = [...jsonLines(text)];
    if (lines.some((l) => l.type === "networkActivity" || (l.type === "access" && l.accessor))) return readPhoneReport(lines);
    if (lines.some((l) => l.type === "assistant" && l.message)) return readClaudeCode(lines);
    return null;
  };

  Caught.readWatch = (events) => {
    const sites = new Tally(), cookies = new Tally(), clicks = new Tally(), fields = new Tally(), sent = new Tally(), trackers = new Tally();
    for (const e of events) {
      if (e.kind === "open") sites.add(e.site);
      else if (e.kind === "cookies") cookies.add(`${e.what === "accepted" ? "Accepted" : "Rejected"} cookies on ${e.site}`, { alert: e.what === "accepted" });
      else if (e.kind === "click") clicks.add(`${e.what} (${e.site})`);
      else if (e.kind === "fill") fields.add(`${e.what} (${e.site})`, { alert: e.secret, note: e.secret ? "sensitive field" : "" });
      else if (e.kind === "send") sent.add(`Form sent to ${e.what}`);
      else if (e.kind === "tracker") trackers.add(`${e.what} on ${e.site}`);
    }
    return report("What your agent did", "Field names only. What was typed is never recorded.", [
      group("Cookie choices made for you", cookies), group("Fields filled in", fields), group("Forms sent", sent),
      group("Sites opened", sites), group("Things clicked", clicks), group("Trackers met on the way", trackers)]);
  };
})();
