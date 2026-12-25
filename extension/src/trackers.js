// A short list of well-known trackers. Error monitoring, payment, captcha and
// tag-manager containers are left out on purpose: they are not proof of tracking.
globalThis.Caught ??= {};

(() => {
  const LIST = [
    ["Google Analytics", "analytics", ["google-analytics.com", "analytics.google.com"]],
    ["Google Ads", "ads", ["doubleclick.net", "googlesyndication.com", "googleadservices.com", "google.com/pagead", "google.com/ads", "google.com/ccm/collect"]],
    ["Meta", "ads", ["facebook.com/tr", "connect.facebook.net/signals", "connect.facebook.net/en_US/fbevents.js"]],
    ["Microsoft Ads", "ads", ["bat.bing.com", "bat.bing.net"]],
    ["Microsoft Clarity", "session recording", ["clarity.ms"]],
    ["TikTok", "ads", ["analytics.tiktok.com"]],
    ["X", "ads", ["ads-twitter.com", "analytics.twitter.com", "t.co/i/adsct", "t.co/1/i/adsct"]],
    ["LinkedIn", "ads", ["ads.linkedin.com", "snap.licdn.com"]],
    ["Pinterest", "ads", ["ct.pinterest.com", "s.pinimg.com/ct"]],
    ["Snapchat", "ads", ["tr.snapchat.com", "sc-static.net/scevent.min.js"]],
    ["Reddit", "ads", ["alb.reddit.com", "redditstatic.com/ads"]],
    ["Amazon Ads", "ads", ["amazon-adsystem.com"]],
    ["Criteo", "ads", ["criteo.com", "criteo.net"]],
    ["Taboola", "ads", ["taboola.com"]],
    ["Outbrain", "ads", ["outbrain.com"]],
    ["Xandr", "ads", ["adnxs.com"]],
    ["The Trade Desk", "ads", ["adsrvr.org"]],
    ["Magnite", "ads", ["rubiconproject.com"]],
    ["PubMatic", "ads", ["pubmatic.com"]],
    ["OpenX", "ads", ["openx.net"]],
    ["Index Exchange", "ads", ["casalemedia.com", "indexww.com"]],
    ["Teads", "ads", ["teads.tv"]],
    ["Equativ", "ads", ["smartadserver.com"]],
    ["Adform", "ads", ["adform.net"]],
    ["BidSwitch", "ads", ["bidswitch.net"]],
    ["ID5", "ads", ["id5-sync.com"]],
    ["LiveRamp", "ads", ["rlcdn.com"]],
    ["Lotame", "ads", ["crwdcntrl.net"]],
    ["Adobe", "analytics", ["demdex.net", "omtrdc.net", "everesttech.net"]],
    ["Comscore", "analytics", ["scorecardresearch.com"]],
    ["Quantcast", "analytics", ["quantserve.com"]],
    ["Chartbeat", "analytics", ["chartbeat.net", "chartbeat.com"]],
    ["Mixpanel", "analytics", ["mixpanel.com"]],
    ["Amplitude", "analytics", ["amplitude.com"]],
    ["Segment", "analytics", ["segment.io", "segment.com"]],
    ["HubSpot", "analytics", ["hs-analytics.net", "track.hubspot.com"]],
    ["Yandex Metrica", "analytics", ["mc.yandex.ru", "mc.yandex.com"]],
    ["Hotjar", "session recording", ["hotjar.com", "hotjar.io"]],
    ["FullStory", "session recording", ["fullstory.com"]],
    ["Mouseflow", "session recording", ["mouseflow.com"]],
    ["Crazy Egg", "session recording", ["crazyegg.com"]],
  ];

  // Sites of the companies above. A name that ends in a dot stands for every country's address.
  const OWN_SITES = {
    Google: ["google.", "youtube.com", "blogger.com", "android.com", "withgoogle.com"],
    Meta: ["facebook.com", "instagram.com", "meta.com", "whatsapp.com", "threads.com", "messenger.com"],
    Microsoft: ["microsoft.com", "bing.com", "msn.com", "live.com", "office.com", "outlook.com", "xbox.com"],
    X: ["x.com", "twitter.com"],
    LinkedIn: ["linkedin.com"],
    Pinterest: ["pinterest."],
    Snapchat: ["snapchat.com"],
    Reddit: ["reddit.com"],
    Amazon: ["amazon.", "imdb.com", "twitch.tv"],
    Adobe: ["adobe.com"],
    Quantcast: ["quantcast.com"],
    Comscore: ["comscore.com"],
    HubSpot: ["hubspot.com"],
    Yandex: ["yandex.", "ya.ru"],
  };

  const RULES = LIST.flatMap(([owner, purpose, places]) =>
    places.map((place) => {
      const slash = place.indexOf("/");
      return slash < 0
        ? { owner, purpose, domain: place, path: "" }
        : { owner, purpose, domain: place.slice(0, slash), path: place.slice(slash) };
    }));

  const inDomain = (host, domain) => host === domain || host.endsWith("." + domain);

  // Google's consent mode sends gcs=G1<ads><analytics>, where 0 means "the visitor said no".
  function googleNo(url, purpose) {
    const gcs = /^G1([01-])([01-])$/.exec(url.searchParams.get("gcs") ?? "");
    return Boolean(gcs) && gcs[purpose === "ads" ? 1 : 2] === "0";
  }

  // Ad companies pass a TCF consent string. Bits 152 to 175 say which of 24 purposes were agreed to.
  function adIndustryNo(url) {
    const core = (url.searchParams.get("gdpr_consent") ?? "").split(".")[0];
    if (!/^C[\w-]{29,}$/.test(core)) return false;
    const bytes = atob(core.slice(0, 32).padEnd(32, "A").replaceAll("-", "+").replaceAll("_", "/"));
    return bytes.slice(19, 22) === "\0\0\0";
  }

  const carriesNo = (url, purpose) => googleNo(url, purpose) || adIndustryNo(url);

  Caught.matchTracker = (address) => {
    let url;
    try { url = new URL(address); } catch { return null; }
    if (!url.protocol.startsWith("http")) return null;
    const rule = RULES.find((r) => inDomain(url.hostname, r.domain) && url.pathname.startsWith(r.path));
    if (!rule) return null;
    return { owner: rule.owner, purpose: rule.purpose, host: url.hostname, toldNo: carriesNo(url, rule.purpose) };
  };

  // A company that measures its own site does not pass your visit to anyone else.
  Caught.isOwn = (owner, site) =>
    (OWN_SITES[owner.split(" ")[0]] ?? []).some((own) => (own.endsWith(".") ? site.startsWith(own) : site === own));

  // Browser rules that stop the given sites from calling any tracker on the list.
  // Addresses that are only partly tracking, such as facebook.com/tr, get a rule of their own.
  Caught.blockRules = (sites) => {
    if (!sites.length) return [];
    const from = { initiatorDomains: sites, domainType: "thirdParty" };
    const conditions = [
      { ...from, requestDomains: RULES.filter((r) => !r.path).map((r) => r.domain) },
      ...RULES.filter((r) => r.path).map((r) => ({ ...from, urlFilter: `||${r.domain}${r.path}` })),
    ];
    return conditions.map((condition, i) => ({ id: i + 1, action: { type: "block" }, condition }));
  };

  // example.co.uk and shop.example.co.uk are the same site; so are www.example.com and example.com.
  Caught.siteOf = (host) => {
    const parts = host.toLowerCase().split(".");
    if (parts.length <= 2 || /^[\d.]+$/.test(host)) return host.toLowerCase();
    const longEnding = parts.at(-1).length === 2 && /^(co|com|org|net|gov|ac|edu|or|ne|gob)$/.test(parts.at(-2));
    return parts.slice(longEnding ? -3 : -2).join(".");
  };
})();
