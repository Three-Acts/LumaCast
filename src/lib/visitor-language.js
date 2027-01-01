// Runs before a page is drawn, on websites with more than one language. It is
// sent as written, so it stays small and plain. See docs/languages.md.
(() => {
  const { original, languages, rules, missing } = document.currentScript.dataset;
  const others = languages.split(" ");
  const chosenRules = JSON.parse(rules);
  // The page for an unknown address belongs to no language.
  const page = missing === undefined ? document.documentElement.lang : "";
  const key = "three-acts:language";

  // Storage can be switched off in the browser. Then nothing is remembered.
  const read = (storage) => {
    try { return window[storage].getItem(key); } catch { return null; }
  };
  const save = (storage, value, name = key) => {
    try { window[storage].setItem(name, value); } catch { /* Not remembered. */ }
  };

  function newVisitorLanguage() {
    // Set by the host, only on websites with a rule about countries.
    const country = /(?:^|; )three-acts-country=([A-Z]{2})(?:;|$)/.exec(document.cookie)?.[1];
    const by = (language) => chosenRules[language]?.by ?? "browser";
    const here = (language) => chosenRules[language].countries.includes(country);
    const parts = (tag) => {
      try { return [new Intl.Locale(tag).maximize()]; } catch { return []; }
    };

    /** The one of these languages that the browser asks for first. */
    function asked(some) {
      const offered = some.flatMap((language) => parts(language).map((tag) => [language, tag]));
      for (const wanted of navigator.languages.flatMap(parts)) {
        const matches = offered.filter(([, tag]) => tag.language === wanted.language && tag.script === wanted.script);
        if (matches.length) return (matches.find(([, tag]) => tag.region === wanted.region) ?? matches[0])[0];
      }
    }
    function inCountry(rule) {
      const spoken = others.filter((language) => by(language) === rule && here(language));
      return asked(spoken) ?? spoken[0];
    }
    return inCountry("country") ??
      asked([original, ...others.filter((language) => ["browser", "either"].includes(by(language)) || (by(language) === "both" && here(language)))]) ??
      inCountry("either");
  }

  // Only someone arriving from elsewhere is moved. A link inside the website keeps the language being read, also
  // after an unknown address. A crawler has to reach every language at its own address, and a page shown inside
  // another, such as a preview, stays the one that was asked for. So does a page someone goes back to.
  const reading = read("sessionStorage");
  const inside = document.referrer.startsWith(location.origin + "/");
  const back = performance.getEntriesByType("navigation")[0]?.type === "back_forward";
  const settled = back || (inside && (reading === null || reading === page));
  if (page === original && !settled && window.top === window && !navigator.webdriver &&
      !/bot|crawl|spider|slurp|bingpreview|lighthouse|-google|google-|googleother/i.test(navigator.userAgent)) {
    // What someone picked always counts. What they were only reading also counts on the way back from paying or signing in.
    const returning = inside || /^\/(?:cart|checkout|account)(?:\/|$)/.test(location.pathname);
    const kept = [returning && reading, read("localStorage")].find((language) => language === original || others.includes(language));
    const language = kept ?? newVisitorLanguage();
    if (others.includes(language)) {
      // The next page would otherwise count this one as where the visitor came from.
      if (document.referrer) save("sessionStorage", document.referrer, "three-acts:arrived-from");
      const path = location.pathname === "/" ? "" : location.pathname;
      location.replace(`/${language.toLowerCase()}${path}${location.search}${location.hash}`);
      return;
    }
  }

  if (page || reading === null) save("sessionStorage", page);
  // The browser's Back button can show this page again without running anything.
  window.addEventListener("pageshow", ({ persisted }) => { if (persisted && page) save("sessionStorage", page); });
  // A middle click opens the link in a new tab, and only counts as an "auxclick".
  for (const click of ["click", "auxclick"]) document.addEventListener(click, ({ target, button, ctrlKey, metaKey, shiftKey }) => {
    const link = target.closest?.("a[data-language]");
    if (!link || button > 1) return;
    save("localStorage", link.dataset.language);
    // This tab goes on in its own language when the link opens elsewhere.
    if (!(button || ctrlKey || metaKey || shiftKey)) save("sessionStorage", link.dataset.language);
    // The picker leads to this same page, so the rest of its address goes along: which order was paid, or a filter.
    if (link.closest("[data-language-picker]")) Object.assign(link, { search: location.search, hash: location.hash });
  });
})();
