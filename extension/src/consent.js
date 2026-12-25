globalThis.Caught ??= {};

(() => {
  const NO = [
    // English
    "reject", "decline", "refuse", "deny", "disagree", "i do not (accept|agree|consent)", "do not (accept|agree|consent)",
    "(use |accept |allow )?(only )?(strictly )?(necessary|essential|required)( cookies)? only",
    "(use |accept |allow )?only (strictly )?(necessary|essential|required)",
    "(use|accept|allow) (strictly )?(necessary|essential|required)( cookies)?$", "no,? thanks",
    "continue without (accepting|agreeing|consent)",
    // German
    "(alle(s)? )?(cookies )?ablehnen", "nur (technisch )?(notwendige|erforderliche|essenzielle)", "nicht (zustimmen|akzeptieren)", "weiter ohne",
    // French
    "(tout )?refuser", "je refuse", "continuer sans accepter",
    // Spanish, Portuguese, Italian
    "rechazar", "denegar", "solo (las )?(cookies )?necesarias", "rejeitar", "recusar", "rifiuta", "continua(re)? senza accettare",
    // Dutch, Swedish, Danish, Norwegian, Finnish, Polish
    "(alles |alle cookies )?(weigeren|afwijzen)", "alleen (noodzakelijk|functione)", "avvisa", "neka", "endast nödvändiga",
    "afvis", "kun nødvendige", "avvis", "bare nødvendige", "hylkää", "vain välttämättömät", "odrzu[cć]",
  ];
  const YES = [
    "accept", "agree", "allow", "i (accept|agree|consent)", "yes,? i", "got it", "ok(ay)?$",
    "(alle(s)? )?(cookies )?(akzeptieren|zulassen|erlauben)", "zustimmen", "einverstanden",
    "(tout )?accepter", "j'accepte", "aceptar", "permitir", "aceitar", "accetta", "(alles )?(accepteren|toestaan)", "akkoord",
    "godkänn", "acceptera", "tillad", "accepter", "godta", "tillat", "hyväksy", "akceptuj", "zaakceptuj",
  ];
  // "Reject and subscribe" has a price, and "Reject and manage" only opens the settings: neither is a plain No.
  const WITH_STRINGS = new RegExp([
    "manage", "customi[sz]e", "change", "learn more", "read more", "more info", "subscri", "\\bpay\\b",
    "verwalten", "anpassen", "ändern", "widerruf", "mehr erfahren", "bezahl", "abb?on",
    "gérer", "paramétr", "personnalis", "en savoir plus", "payer", "suscri", "gestion", "configur", "más info", "pagar",
    "gerir", "gerenciar", "saiba mais", "assinar", "gestisci", "personalizza", "scopri", "beheren", "meer info",
    "hantera", "prenumerera", "administrer", "więcej", "zarządzaj", "subskry",
  ].join("|"), "iu");
  const startsWith = (words) => new RegExp(`^(?:${words.join("|")})`, "iu");
  const isNo = startsWith(NO);
  const isYes = startsWith(YES);
  const ABOUT_COOKIES = /cookie|consent|gdpr|einwilligung|datenschutz|confidentialit|privacidad|privacidade|privacy|traceurs/i;
  const BANNER_NAME = /cookie|consent|gdpr|\bcmp\b|onetrust|didomi|usercentrics|cybot|trustarc|truste|qc-cmp|sp_message|privacy|\bccc\b|\bcky\b|iubenda|axeptio|tarteaucitron|klaro|osano|termly/i;

  Caught.readChoice = (label) => {
    const text = label.replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
    if (!text || text.length > 60) return null;
    if (isNo.test(text)) return WITH_STRINGS.test(text) ? null : "no";
    return isYes.test(text) ? "yes" : null;
  };

  const labelOf = (el) =>
    [el.innerText, el.value, el.getAttribute?.("aria-label"), el.title].find((t) => typeof t === "string" && t.trim()) ?? "";

  // "Decline" also appears on calendar invites, so the button must sit in something about cookies.
  function inBanner(path) {
    return path.slice(0, 12).some((el) => {
      if (!(el instanceof Element) || el === document.body || el === document.documentElement) return false;
      if (BANNER_NAME.test(`${el.id} ${el.getAttribute("class") ?? ""} ${el.localName}`)) return true;
      const text = el.textContent;
      return text.length < 6000 && ABOUT_COOKIES.test(text);
    });
  }

  Caught.choiceFromClick = (event) => {
    const path = event.composedPath();
    const button = path.slice(0, 5).find((el) =>
      el instanceof Element && (/^(button|a|input)$/.test(el.localName) || el.getAttribute("role") === "button" || el.localName.includes("-button")));
    if (!button) return null;
    const choice = Caught.readChoice(labelOf(button));
    if (!choice) return null;
    // A banner in its own frame may hold nothing but the buttons, so the whole frame counts.
    const framed = window !== window.top && (BANNER_NAME.test(location.href) || ABOUT_COOKIES.test(document.body?.textContent.slice(0, 6000) ?? ""));
    return framed || inBanner(path) ? choice : null;
  };

  Caught.labelOf = (el) => labelOf(el).replace(/\s+/g, " ").trim().slice(0, 60);
})();
