// The editor and public reader share the same inventory and rendering code.
const publication = (() => {
  const pages = {
    home: "Home",
    issue: "Issue",
    featured: "Featured",
    mood: "Mood",
    about: "About",
    contact: "Contact",
    press: "Press",
    status: "My account",
    guidelines: "Guidelines",
    faq: "FAQ",
    opencall: "Open call",
    submit: "Submit",
    terms: "Terms",
    privacy: "Privacy",
  };
  const media = [],
    copy = [],
    links = [];
  const blocks = {
    picks: ["Editor’s picks", "#home-selection"],
    brief: ["Issue introduction", "#brief,.call-layout"],
    numbers: ["Submission count and clock", ".call-panel"],
    specs: ["Issue facts", ".specs"],
    index: [
      "Photographic index",
      ".contact-print,.edition .running-head:has(+ .contact-print)",
    ],
    reader: ["Issue reader", ".reader"],
    footer: ["Footer", "body>footer"],
  };
  const all = (s) => Array.from(document.querySelectorAll(s));
  const idFor = (path) =>
    path === "/"
      ? "home"
      : path === "/issues"
        ? "issue"
        : path.startsWith("/featured/")
          ? "featured"
          : path.slice(1);
  const fallback = (hidden = hiddenPages) =>
    [
      "home",
      "about",
      "issue",
      "mood",
      "submit",
      "guidelines",
      "status",
      "faq",
      "contact",
      "terms",
      "privacy",
      "press",
      "opencall",
      "featured",
    ].find((p) => !hidden.has(p)) || "offline";
  let live = null,
    current = {},
    previewing = false,
    offset = 0,
    request = 0,
    lastCall = null,
    active = "",
    lastView = "",
    preference = "",
    visitSent = false,
    started = false,
    manualTheme = false,
    previousTheme;
  const now = () => Date.now() + offset;
  const isOpen = () =>
    visibilityReady &&
    window.issueDesk?.issueKey(current.issue || "Issue 01") === "02" &&
    !hiddenPages.has("submit") &&
    SUBMISSION_DEADLINE !== undefined &&
    (!SUBMISSION_DEADLINE || now() < SUBMISSION_DEADLINE.getTime());
  const issueLabel = () =>
    (current.issue || "Issue 01") + " — " + (current.title || "The First Gaze");
  const imageURL = (slot, override) =>
    override?.file
      ? API + "/api/site-images/" + encodeURIComponent(override.file)
      : slot.original;
  function images() {
    function add(key, page, name, selector, source) {
      const nodes = selector ? all(selector) : [];
      const node = nodes[0];
      const original = source || node.getAttribute("src");
      const alt = node?.alt || "";
      for (const n of nodes) {
        n.removeAttribute("onerror");
        if (n.closest("button"))
          n.dataset.label =
            n.closest("button").getAttribute("aria-label") || "";
      }
      media.push({ key, page, name, nodes, original, alt });
    }
    for (let i = 1; i <= 5; i++) {
      add(
        "hero" + i,
        "home",
        "Cover " + i,
        ".cover-art img:nth-child(" +
          i +
          "),.frames button:nth-child(" +
          i +
          ") img",
      );
      add(
        "index" + i,
        "home",
        "Photo index " + i,
        ".contact-print button:nth-child(" + i + ") img",
      );
    }
    for (let i = 1; i <= 3; i++)
      add(
        "leaf" + i,
        "issue",
        i === 1 ? "Issue cover" : "Spread " + (i - 1),
        ".book .leaf:nth-child(" + i + ") img",
      );
    add("last", "issue", "Back cover", null, "/assets/mood-03.jpg");
    add("form", "submit", "Submission form", ".form-plate img");
    add("pass", "submit", "Guidelines card", ".issue-pass img");
    add("guide", "guidelines", "Guidelines", ".brief-columns img");
    add("founder", "about", "Founder portrait", "#p-about img");
    for (let i = 1; i <= 5; i++)
      add(
        "mood" + i,
        "mood",
        "Mood " + i,
        ".wall>div:nth-child(" + i + ") img",
      );
    add(
      "share",
      "global",
      "Social link preview",
      null,
      "/assets/issue-01-cover.jpg",
    );
    add("icon", "global", "Browser icon", null, "/assets/masthead.svg");
    add(
      "logo",
      "global",
      "Organisation logo",
      null,
      "/assets/revele-logo-email.png",
    );
    add("login", "global", "Admin sign in", null, "/assets/mood-05.jpg");
  }
  function applyPhoto(slot, pic) {
    const src = imageURL(slot, pic);
    const position =
      pic?.x == null && pic?.y == null
        ? ""
        : (pic?.x ?? 50) + "% " + (pic?.y ?? 50) + "%";
    slot.nodes.forEach((node, i) => {
      if (node.getAttribute("src") !== src) node.src = src;
      node.style.objectPosition = position;
      if (!i) node.alt = pic?.alt ?? (pic?.file ? "" : slot.alt);
      if (node.dataset.label && !node.closest(".book"))
        node
          .closest("button")
          .setAttribute(
            "aria-label",
            pic?.alt || (pic?.file ? slot.name : node.dataset.label),
          );
    });
    if (slot.key === "last" || slot.key === "login") {
      const target = $(slot.key === "last" ? ".book .last" : ".gate-photo");
      target.style.backgroundImage =
        'linear-gradient(0deg,#120b06a8,transparent 70%),url("' + src + '")';
      target.style.backgroundPosition = position || "center";
    }
    if (slot.key === "icon") {
      const link = $("link[rel=icon]");
      link.removeAttribute("type");
      link.href = src;
    }
    if (slot.key === "share")
      all('meta[property="og:image"],meta[name="twitter:image"]').forEach(
        (tag) => (tag.content = new URL(src, location.origin).href),
      );
  }
  // Stable keys depend on the original words, not the draft or the position of unrelated fields.
  function inventory() {
    const seen = new Set();
    function key(page, seed) {
      let h = 0;
      for (const ch of seed) h = (Math.imul(31, h) + ch.charCodeAt(0)) >>> 0;
      let id = page + "-" + h.toString(36);
      while (seen.has(id)) id += "_";
      seen.add(id);
      return id;
    }
    for (const root of all(
      "body>header,body>footer,main>section:not(#p-admin,#p-featured-detail)",
    )) {
      const page = root.id.slice(2) || "global";
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const node = walk.currentNode,
          parent = node.parentElement;
        const original = node.data.trim().replace(/\s+/g, " ");
        if (
          !original ||
          parent.closest(
            "output,#sub-counter,.count,#home-photos,#tracker-result,#sheet,#oc-deadline-long,#sub-closed-banner,#pct,#tally,#menu-toggle,#theme-toggle,#preferences,.copy,#featured-grid-container,.cover-copy h1,.issue-note h2,#f-issue",
          )
        )
          continue;
        const label = parent.closest(".after-call")
          ? "Closed"
          : parent.closest(".during-call")
            ? "Open"
            : parent.closest("a,button")
              ? "Link or button"
              : parent.closest("h2,h3,h4,dt,summary,b")
                ? "Heading"
                : "Text";
        copy.push({
          page,
          key: key(page, original),
          original,
          label,
          node,
          parent,
          before: node.data.match(/^\s*/)[0],
          after: node.data.match(/\s*$/)[0],
        });
      }
      for (const node of root.querySelectorAll(
        'a[href^="https:"],a[href^="mailto:"]',
      )) {
        const original = node.getAttribute("href");
        links.push({
          page,
          key: key(page, "link-" + original),
          node,
          original,
        });
      }
    }
  }
  function words(t) {
    return (
      current.copy?.[t.key] ??
      (t.parent?.closest("[data-fixed-issue]") ? t.original : t.original
        .replaceAll("Issue 01", current.issue || "Issue 01")
        .replaceAll("The First Gaze", current.title || "The First Gaze"))
    );
  }
  function restoreLabel(parent) {
    const text = copy.find((t) => t.parent === parent);
    if (text) {
      text.node = document.createTextNode(words(text));
      parent.replaceChildren(text.node);
    }
  }
  function applyContent(site) {
    current = site;
    for (const t of copy) t.node.data = t.before + words(t) + t.after;
    for (const link of links)
      link.node.href = site.links?.[link.key] || link.original;
    const name = site.title || "The First Gaze",
      parts = name.trim().split(/\s+/),
      last = parts.pop();
    for (const title of all(".cover-copy h1")) {
      title.replaceChildren(parts.join(" "));
      if (parts.length) title.append(title.tagName === "H1" ? el("br") : " ");
      title.append(el("i", {}, last));
    }
    $("#f-issue").textContent = "Second Skin";
    $(".cover").setAttribute("aria-label", issueLabel());
    $(".edition .specs").setAttribute(
      "aria-label",
      issueLabel() + " at a glance",
    );
    $(".call-panel").setAttribute("aria-label", issueLabel());
    for (const slot of media) applyPhoto(slot, site.media?.[slot.key]);
    for (const [k, [, selector]] of Object.entries(blocks))
      all(selector).forEach((node) =>
        node.classList.toggle("cms-off", site.blocks?.[k] === false),
      );
    $(".issue-layout").classList.toggle(
      "without-reader",
      site.blocks?.reader === false,
    );
    $(".call-layout").classList.toggle(
      "without-count",
      site.blocks?.numbers === false,
    );
    const notice = $("#site-notice");
    notice.replaceChildren(
      site.noticePage && !hiddenPages.has(site.noticePage)
        ? el("a", { href: pathFor(site.noticePage) }, site.notice || "")
        : site.notice || "",
    );
    const root = document.documentElement;
    root.style.setProperty("--accent", site.accent || "#c8a06a");
    if (!manualTheme || previewing) root.dataset.theme = site.theme || "dark";
    $("#theme-toggle").textContent =
      root.dataset.theme === "light" ? "Dark mode" : "Light mode";
  }
  function nav() {
    const closed = !isOpen();
    const link = current.noticePage;
    $("#site-notice").hidden =
      !current.notice ||
      hiddenPages.has(link) ||
      (closed && ["submit", "opencall"].includes(link));
    for (const a of all(
      'body>header a[href^="/"],body>footer a[href^="/"],main>section:not(#p-admin) a[href^="/"],#site-notice a[href^="/"]',
    )) {
      if (a.classList.contains("logo")) {
        const page = fallback();
        a.href = pathFor(page);
        a.setAttribute("aria-label", "Révèle");
        continue;
      }
      const id = idFor(a.pathname);
      a.hidden = hiddenPages.has(id) || (closed && id === "submit");
      if (a.closest(".legal p")) {
        if (a.nextElementSibling?.classList.contains("inactive-link"))
          a.nextElementSibling.remove();
        if (a.hidden)
          a.after(el("span", { className: "inactive-link" }, a.textContent));
      }
    }
    for (const group of all("body>footer>div:has(>b)")) {
      if (
        group.querySelector("#preferences") ||
        group.querySelector('a[href="/terms"]')
      )
        continue;
      group.hidden = ![...group.querySelectorAll("a")].some(
        (a) => !a.hidden && (!closed || !a.classList.contains("during-call")),
      );
    }
    const hideFeatures = hiddenPages.has("featured");
    $("#home-selection").classList.toggle("no-features", hideFeatures);
    $("#menu-toggle").hidden = !$("#navigation a:not([hidden])");
    document.body.classList.toggle("offline", fallback() === "offline");
  }
  function updateCall() {
    const state = !visibilityReady ? "unknown" : isOpen() ? "open" : "closed";
    window.issueDesk?.syncPublic(state, current);
    if (lastCall === state) return;
    lastCall = state;
    document.documentElement.dataset.call = state;
    $("#cover-action").href = state === "open" ? "/submit" : "/status";

    $("#sub-form-card").style.display = state === "open" ? "" : "none";
    $("#sub-closed-banner").classList.toggle("show", state === "unknown");
    $("#f-btn").disabled = previewing;
    members.callChanged(state);
    nav();
    if (adminToken && !previewing) desk.refreshCall(state);
  }
  const choiceName = "revele_analytics";
  function allowed() {
    return (
      visibilityReady &&
      preference === "yes" &&
      !previewing &&
      !adminToken &&
      current.analytics !== false &&
      (Object.hasOwn(pages, active) || active === "featured-detail")
    );
  }
  function count(event) {
    if (!allowed()) return;
    // A visitor may have withdrawn consent in a second tab.
    if (readChoice() !== "yes") return;
    const device =
      innerWidth < 760 ? "phone" : innerWidth < 1100 ? "tablet" : "desktop";
    fetch(API + "/api/metrics", {
      method: "POST",
      credentials: "omit",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        page: event === "print_click" || event === "print_preview" ? "issue" : active === "featured-detail" ? "article" : active,
        event,
        device,
        consent: true,
      }),
    }).catch(() => {});
  }
  function record() {
    if (!allowed() || lastView === location.pathname || readChoice() !== "yes")
      return;
    if (!visitSent) {
      try {
        visitSent = sessionStorage.getItem(choiceName) === "active";
        sessionStorage.setItem(choiceName, "active");
      } catch {}
      if (!visitSent) count("visit");
      visitSent = true;
    }
    count("view");
    lastView = location.pathname;
  }
  const prefHome = document.getElementById("preferences").parentElement;
  function cookieUI() {
    const visible =
      active &&
      !["admin", "offline"].includes(active) &&
      !adminToken &&
      current.analytics !== false &&
      visibilityReady;
    $("#consent").hidden = !visible || !!preference;
    const prefs = $("#preferences");
    const standalone = current.blocks?.footer === false;
    const parent = standalone ? document.body : prefHome;
    if (prefs.parentElement !== parent) parent.append(prefs);
    prefs.classList.toggle("standalone", standalone);
    prefs.hidden = !visible;
    prefHome.hidden =
      (!visible || standalone) && !prefHome.querySelector("a:not([hidden])");
  }
  function choose(value) {
    preference = value;
    try {
      document.cookie =
        choiceName +
        "=" +
        value +
        "; Max-Age=15552000; Path=/; SameSite=Lax" +
        (location.protocol === "https:" ? "; Secure" : "");
    } catch {}
    if (value === "no") {
      try {
        sessionStorage.removeItem(choiceName);
      } catch {}
      visitSent = false;
      lastView = "";
    }
    cookieUI();
    record();
  }
  function visit(k) {
    active = k;
    if (current.titles?.[k]) document.title = current.titles[k];
    else if (k === "home") document.title = "Révèle — Visual Arts Magazine";
    if (k === "admin") {
      lastView = "";
      if (previewing) endPreview();
    }
    cookieUI();
    record();
  }
  function apply(config) {
    hiddenPages = new Set(config.hiddenPages || ["mood"]);
    SUBMISSION_DEADLINE = config.deadline ? new Date(config.deadline) : null;
    visibilityReady = true;
    lastCall = null;
    applyContent(config.site || {});
    renderDeadline();
    updateCountdown();
    cookieUI();
  }
  function use(config) {
    const first = !live;
    if (!first && live.revision > config.revision) return;
    if (!first && live.revision !== config.revision)
      $("#agree").checked = false;
    if (config.serverTime) offset = config.serverTime - Date.now();
    if (
      !first &&
      config.revision === live.revision &&
      config.deadline === live.deadline &&
      JSON.stringify(config.hiddenPages) === JSON.stringify(live.hiddenPages) &&
      visibilityReady
    )
      return;
    live = config;
    if (previewing) return;
    apply(config);
    document.documentElement.classList.remove("booting");
    $("#boot-message")?.remove();
    if (
      !active ||
      active === "offline" ||
      hiddenPages.has(active === "featured-detail" ? "featured" : active)
    )
      route();
    else if (active === "home" && !hiddenPages.has("featured"))
      window.homePicks?.load();
    if (active === "admin" && adminToken) desk.settingsReady();
  }
  async function load() {
    const version = ++request;
    try {
      let data;
      const initial = $("#initial-publication");
      if (initial) {
        data = JSON.parse(initial.textContent);
        initial.remove();
      } else {
        const res = await fetch(API + "/api/settings", {
          cache: "no-store",
          signal: AbortSignal.timeout(30000),
        });
        if (!res.ok) throw Error();
        data = await res.json();
      }
      if (
        !Array.isArray(data.hiddenPages) ||
        (data.deadline && !Number.isFinite(Date.parse(data.deadline)))
      )
        throw Error();
      if (version !== request) return false;
      use(data);
      return true;
    } catch {
      if (version !== request || previewing) return;
      if (!live || document.documentElement.classList.contains("booting")) {
        live = null;
        visibilityReady = false;
        loading(true);
      }
      else if (active !== "admin" && lastCall !== "closed") {
        visibilityReady = false;
        updateCall();
        cookieUI();
        $("#sub-closed-banner").replaceChildren(
          "Could not check availability. ",
          el("button", { onclick: load }, "Retry"),
        );
      }
    }
  }
  function loading(failed = false) {
    if (!document.documentElement.classList.contains("booting")) return;
    const panel = $("#boot-message") || el("div", { id: "boot-message" });
    panel.replaceChildren(
      el("b", {}, "RÉVÈLE"),
      failed ? "Could not load the magazine." : "Loading the magazine…",
      el(
        "button",
        {
          onclick: () => {
            loading();
            load();
          },
        },
        "Retry",
      ),
    );
    document.body.append(panel);
  }
  function preview(config, k) {
    previousTheme = {
      theme: document.documentElement.dataset.theme,
      manualTheme,
    };
    previewing = true;
    apply(config);
    $("#return-draft").hidden = false;
    go(k);
  }
  function endPreview() {
    if (!previewing) return;
    previewing = false;
    manualTheme = previousTheme.manualTheme;
    document.documentElement.dataset.theme = previousTheme.theme;
    $("#return-draft").hidden = true;
    if (live) apply(live);
  }
  function readChoice() {
    try {
      return (
        document.cookie.match(
          /(?:^|; )revele_analytics=(yes|no)(?:;|$)/,
        )?.[1] || ""
      );
    } catch {
      return "";
    }
  }
  function start() {
    images();
    inventory();
    copy.push({
      page: "home",
      key: "home-closed",
      original: "Submissions closed",
      label: "Closed · Countdown",
      node: document.createTextNode(""),
      before: "",
      after: "",
    });
    preference = readChoice();
    $("#accept").onclick = () => choose("yes");
    $("#decline").onclick = () => choose("no");
    $("#preferences").onclick = () => {
      $("#consent").hidden = false;
      $("#decline").focus({ preventScroll: true });
    };
    $("#return-draft").onclick = () => go("admin");
    $("#theme-toggle").addEventListener("click", () => (manualTheme = true));
    for (const btn of all("[data-legal]"))
      btn.onclick = () => {
        const modal = $("#legal-dialog"),
          content = $("#p-" + btn.dataset.legal).cloneNode(true);
        content.removeAttribute("id");
        content.hidden = false;
        content
          .querySelectorAll("a")
          .forEach((a) => (a.onclick = () => modal.close()));
        $("#legal-dialog div").replaceChildren(content);
        modal.showModal();
        modal.scrollTop = 0;
      };
    document.addEventListener("click", (e) => {
      if (e.target.closest("[data-print-checkout]")) count("print_click");
      else if (e.target.closest("[data-print-preview]")) count("print_preview");
      else if (e.target.closest('a[href^="mailto:"],a[href^="https:"]'))
        count("contact");
    });
    $("#sf").addEventListener("input", () => {
      if (allowed() && !started) {
        started = true;
        count("form_start");
      }
    });

    setTimeout(() => {
      if (!live) loading();
    }, 850);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !previewing) {
        preference = readChoice();
        cookieUI();
        updateCall();
        load();
      }
    });
    setInterval(() => {
      if (!document.hidden && !previewing) load();
    }, 90000);
  }
  const closedLabel = () =>
    current.copy?.["home-closed"] || "Submissions closed";
  return {
    start,
    pages,
    blocks,
    media,
    copy,
    links,
    imageURL,
    load,
    use,
    visit,
    isOpen,
    closedLabel,
    updateCall,
    now,
    fallback,
    issueLabel,
    restoreLabel,
    count,
    preview,
    endPreview,
    get live() {
      return live;
    },
    get previewing() {
      return previewing;
    },
  };
})();

