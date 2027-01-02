// Signed-in editorial workspace. Keep secrets and review records out of public settings.
const desk = (() => {
  const drawings = {
    diagnostics: "M3 12h4l3-7 4 14 3-7h4",
    issues: "M3 4h8v16H3z M13 4h8v16h-8z M6 8h2 M16 8h2 M6 12h2 M16 12h2",
    claims: "M4 20v-2a6 6 0 0 1 12 0v2 M14 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 11l2 2 4-5",
    overview: "M3 3h7v9H3z M14 3h7v5h-7z M14 12h7v9h-7z M3 16h7v5H3z",
    inbox: "M3 13l3-9h12l3 9v7H3z M3 13h5l2 3h4l2-3h5",
    site: "M3 4h18v16H3z M3 9h18 M9 9v11 M6 6.5h.1 M9 6.5h.1",
    featured: "M3 4h18v16H3z M3 16l5-5 4 4 4-6 5 7 M8 8h.1",
    print: "M4 4h16v16H4z M7 4v16 M10 8h7 M10 12h7",
    contributors: "M6 3h9l4 4v14H6z M15 3v5h4 M9 12h7 M9 16h4",
    discounts: "M4 4h9l7 7-9 9-7-7z M8 8h.1 M10 15l5-5",
    analytics: "M4 20v-6m5 6V9m6 11V4m5 16V7",
    alerts: "M4 17h16l-2-3V9a6 6 0 0 0-12 0v5z M10 20q2 3 4 0",
    settings:
      "M3 6h7m4 0h7M3 12h2m4 0h12M3 18h11m4 0h3 M10 4h4v4h-4z M5 10h4v4H5z M14 16h4v4h-4z",
    more: "M4 12h.5m7.2 0h.5m7.2 0h.5",
    arrow: "M5 12h14m-6-6 6 6-6 6",
    refresh: "M20 9a8 8 0 1 0 0 6M20 4v5h-5",
    preview: "M2 12Q12-4 22 12Q12 28 2 12 M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0",
    open: "M5 19 19 5m-11 0h11v11",
    time: "M12 3a9 9 0 1 0 .1 0M12 7v6l3 2",
    back: "M19 12H5l6-6m-6 6 6 6",
  };
  function icon(name) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    s.innerHTML =
      '<path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="' +
      (name === "more" ? 3.5 : 1.7) +
      '" d="' +
      drawings[name] +
      '"/>';
    return s;
  }
  const box = (style, ...kids) => el("div", { className: style }, ...kids);
  const note = (text) => el("p", { className: "desk-note" }, text);
  const button = (text, onclick, style = "tool", image) =>
    el(
      "button",
      { type: "button", className: style, onclick },
      ...(image ? [icon(image), text] : [text]),
    );
  const heading = (text, tag) =>
    box("page-heading", el("small", {}, tag), el("h2", {}, text));
  function row(img, name, help, click) {
    return el(
      "button",
      { type: "button", className: "desk-item", onclick: click },
      icon(img),
      box("", el("b", {}, name), el("small", {}, help)),
      icon("arrow"),
    );
  }
  const fmt = (n) => (n == null ? "—" : Number(n).toLocaleString("en"));
  let epoch = 0,
    days = 7;
  async function api(path, method = "GET", body) {
    const session = adminToken;
    if (!session) throw Error("Sign in to continue.");
    const options = {
      method,
      cache: "no-store",
      headers: { Authorization: "Bearer " + session },
      signal: AbortSignal.timeout(45000),
    };
    if (body !== undefined) {
      const file = body instanceof Blob;
      options.headers["Content-Type"] = file ? body.type : "application/json";
      options.body = file ? body : JSON.stringify(body);
    }
    const r = await fetch(API + "/api/admin/" + path, options);
    if (session !== adminToken) throw Error("Session changed.");
    if (r.status === 401) {
      adminLogout(true);
      throw Error("Session expired. Sign in again.");
    }
    const data = await r.json().catch(() => null);
    if (!r.ok || !data)
      throw Object.assign(
        Error((data?.error || "Unable to complete the request. Try again.")+(data?.requestId && (r.status===404||r.status>=429)?" · Ref: "+data.requestId:"")),
        { status: r.status },
      );
    return data;
  }
  function start() {
    document
      .querySelectorAll(".desk-tabs button")
      .forEach((btn) => btn.prepend(icon(btn.dataset.desk)));
    $("#desk-more").append(
      heading("More", "Editorial tools"),
      box(
        "panel routes",
        row("issues", "Issues", "Manage editions, calls and issue-specific review", () => showDesk("issues")),
        row("diagnostics", "System diagnostics", "Server activity, errors and support references", () => showDesk("diagnostics")),
        row("contributors", "Contributor packs", "Tearsheets, certificates and delivery history", () => showDesk("contributors")),
        row("featured", "Curate features", "Published stories and homepage picks", () => showDesk("featured")),
        row("print", "Print edition", "Peecho orders and storefront", () => showDesk("print")),
        row("discounts", "Discounts", "Plan coupons and open Peecho management", () => showDesk("discounts")),
        row(
          "analytics",
          "Analytics",
          "Traffic, page views and submissions",
          () => showDesk("analytics"),
        ),
        row(
          "settings",
          "Settings",
          "Deadlines, page visibility and consent",
          () => showDesk("settings"),
        ),
        row("claims","Access requests","Link earlier submissions",()=>showDesk("claims")),
        row("alerts", "Discord", "Receipts, delivery and retries", () =>
          showDesk("alerts"),
        ),
        row("open", "View site", "Open the published website", () =>
          go("home"),
        ),
      ),
    );
    siteEditor.start();
  }
  function open(name) {
    epoch++;
    $("#desk-exit").hidden = false;
    $("#p-admin").dataset.tab = name;
    document.body.classList.add("signed-in");
    const more = ["issues", "analytics", "settings", "alerts","claims","print","discounts","featured","diagnostics"].includes(name);
    $(".desk-tabs").classList.toggle("in-more", more);
    if (name === "overview") overview();
    if (name === "issues") window.issueDesk?.open();
    if (name === "diagnostics") diagnostics();
    if (name === "analytics") traffic();
    if (name === "site" || name === "settings") siteEditor.open(name);
    if (name === "featured" && !$("#featured-heading"))
      $("#admin-featured-section").prepend(
        Object.assign(heading("Featured", "Publishing"), {
          id: "featured-heading",
        }),
      );
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  async function diagnostics() {
    const area=$("#diagnostics-admin"), current=epoch;
    const title=heading("System diagnostics","Operations");
    const refresh=button("Refresh",diagnostics,"tool","refresh");
    area.replaceChildren(title,refresh,note("Loading server activity…"));
    try {
      const data=await api("diagnostics");
      if(current!==epoch||!adminToken||activeDesk!=="diagnostics")return;
      const metric=(label,value)=>box("panel",el("small",{},label),el("h3",{},fmt(value)));
      const stats=box("desk-columns",metric("Requests",data.requests),metric("Server errors",data.serverErrors),metric("Slow requests (2s+)",data.slowRequests),metric("DB connections waiting",data.databasePool?.waiting));
      const log=box("panel",el("h3",{},"Recent errors and slow requests"));
      if(!data.recent?.length)log.append(note("No recent errors or slow requests recorded."));
      for(const e of data.recent||[]){
        const item=box("panel",el("strong",{},e.status+" · "+e.code),note(e.method+" "+e.route+" · "+e.ms+" ms · "+new Date(e.at).toLocaleString()),note("Ref: "+e.reference),button("Copy reference",()=>navigator.clipboard.writeText(e.reference).then(()=>say("Reference copied")).catch(()=>say("Could not copy"))));
        item.style.overflowWrap="anywhere";log.append(item);
      }
      area.replaceChildren(title,refresh,note("Current server instance since "+new Date(data.startedAt).toLocaleString()+". Recent events reset on redeploy. Hosting logs retain deployment history."),stats,log);
    } catch(error) {
      if(current!==epoch||!adminToken||activeDesk!=="diagnostics")return;
      area.replaceChildren(title,refresh,note(error.message));
    }
  }
  function settingsReady() {
    if (!adminToken) return;
    if (activeDesk === "overview") overview();
    if (activeDesk === "issues") window.issueDesk?.open();
    if (["site", "settings"].includes(activeDesk)) siteEditor.open(activeDesk);
  }
  function logout(expired) {
    epoch++;
    siteEditor.logout(expired);
    document.body.classList.remove("signed-in");
    $("#desk-exit").hidden = true;
    for (const id of ["overview", "website", "site-settings", "audience", "issues-admin","diagnostics-admin"])
      $("#" + id).replaceChildren();
  }
  function inbox(status) {
    $("#admin-search").value = "";
    $("#inbox-view").value = "";
    setFilter(status, false);
    showDesk("inbox");
  }
  function refreshCall(state) {
    const label = $("#overview .gate-state");
    if (label)
      label.replaceChildren(
        el("i", { className: state === "open" ? "is-open" : "" }),
        "Submissions · " +
          { open: "Open", closed: "Closed", unknown: "Checking" }[state],
      );
    siteEditor.refreshCall();
  }
  function overview() {
    const seq = ++epoch;
    const area = $("#overview"),
      config = publication.live;
    const current = config?.site || {},
      now = new Date(publication.now());
    const status = config
      ? publication.isOpen()
        ? "Open"
        : "Closed"
      : "Checking";
    const date = now.toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    const photo = publication.media.find((m) => m.key === "hero1");
    const total = el("strong", {}, "—");
    const hero = box(
      "desk-hero",
      el("img", {
        src: publication.imageURL(photo, current.media?.hero1),
        alt: "",
      }),
      box(
        "hero-overlay",
        el("span", { className: "caps" }, current.issue || "Issue 01"),
        el("h3", {}, current.title || "The First Gaze"),
        box(
          "gate-state",
          el("i", { className: publication.isOpen() ? "is-open" : "" }),
          "Submissions · " + status,
        ),
        button("Manage call", () => showDesk("settings"), "glass", "settings"),
      ),
    );
    const stats = box("overview-stats"),
      activity = box("panel routes");
    const title = box(
      "split-head",
      heading("Overview", date),
      button(
        "Refresh",
        () => {
          loadDeadline();
          overview();
        },
        "tool",
        "refresh",
      ),
    );
    const banner = note("Fetching current totals…");
    const totalButton = el(
      "button",
      { type: "button", onclick: () => inbox(""), className: "all-count" },
      total,
      " submissions ",
      icon("arrow"),
    );
    const jobs = box(
      "panel routes",
      row("issues", "Manage issues", "Issue 02 · Second Skin", () => showDesk("issues")),
      row("contributors", "Contributor packs", "Tearsheets, certificates and delivery records", () => showDesk("contributors")),
      row("site", "Edit website", "Photos, copy and page previews", () =>
        showDesk("site"),
      ),
      row("featured", "Curate features", "Stories and homepage picks", () =>
        showDesk("featured"),
      ),
      row(
        "settings",
        "Page visibility",
        config
          ? Object.keys(publication.pages).length -
              config.hiddenPages.length +
              " public pages visible"
          : "Check settings",
        () => showDesk("settings"),
      ),
    );
    area.replaceChildren(
      title,
      hero,
      box(
        "split-head review-heading",
        el("h3", {}, "Review queue"),
        totalButton,
      ),
      stats,
      banner,
      box(
        "desk-columns",
        box("", el("h3", {}, "Quick actions"), jobs),
        box("", el("h3", {}, "Activity"), activity),
      ),
    );
    if (siteEditor.hasDraft())
      area.insertBefore(
        row(
          "site",
          "Resume website draft",
          "Continue editing in this tab",
          () => showDesk("site"),
        ),
        hero,
      );
    const claims=row("claims","Access requests","Checking for older submissions…",()=>showDesk("claims"));
    activity.prepend(claims);
    const meter=row("analytics","Storage & delivery","Check photo storage, database size and pending alerts",async()=>{
      const output=meter.querySelector("small");
      meter.disabled=true;
      output.textContent="Reading the private bucket…";
      try{
        const {bucket:b,databaseBytes,entries,pending,at}=await api("capacity");
        const size=n=>n>=1e9?(n/1e9).toFixed(2)+" GB":(n/1e6).toFixed(1)+" MB";
        const lines=[
          size(b.bytes)+" across "+b.objects+" objects · "+entries+" entries",
          "Submissions area "+size(b.archive)+" · Site and features "+size(b.site),
          "Temporary "+size(b.temporary)+" · Older than 48h "+size(b.expired),
          "Other objects "+size(b.other)+" · Database "+size(databaseBytes),
          pending+" pending alerts · "+new Date(at).toLocaleTimeString(),
          "Snapshot only. R2 Standard includes 10 GB-month across the account. Tap to refresh after 5 minutes."
        ];
        output.style.cssText="white-space:pre-line;overflow:visible;line-height:1.6;text-overflow:clip;display:block";
        output.textContent=lines.join("\n");
      }catch(e){output.textContent=e.message}
      finally{meter.disabled=false}
    });
    activity.append(meter);
    activity.append(
      row("settings", "Admin password", "Change password and sign out all devices", () => openSecurity("password")),
      row("settings", "Two-step sign-in", twoStep ? "On · Manage your authenticator" : "Off · Pair an authenticator app", () => openSecurity(twoStep ? "disable" : "setup")),
    );
    api("member-claims").then(({requests})=>{
      if(epoch!==seq)return;
      const pending=requests.filter(item=>!item.expiresAt||Date.parse(item.expiresAt)<=publication.now()).length;
      claims.querySelector("small").textContent=pending?pending+" awaiting a code":"No new requests";
    }).catch(()=>claims.querySelector("small").textContent="Open requests to retry");
    const statuses = [
      ["received", "Received"],
      ["reviewing", "In review"],
      ["shortlist", "Shortlist"],
      ["accepted", "Accepted"],
    ];
    const counters = statuses.map(([key, label]) => {
      const number = el("strong", {}, "—");
      stats.append(
        el(
          "button",
          { type: "button", onclick: () => inbox(key) },
          number,
          el("small", {}, label),
        ),
      );
      return number;
    });
    api("stats")
      .then((data) => {
        if (seq !== epoch) return;
        total.textContent = fmt(data.total);
        counters.forEach((n, i) => (n.textContent = fmt(data[statuses[i][0]])));
        banner.remove();
      })
      .catch(
        () => (banner.textContent = "Could not load totals. Try Refresh."),
      );
    const visits = row("analytics", "Reader activity", "Checking views…", () =>
      showDesk("analytics"),
    );
    const delivery = row(
      "alerts",
      "Discord delivery",
      "Checking receipts…",
      () => showDesk("alerts"),
    );
    activity.append(
      visits,
      delivery,
      row("open", "View website", "See what readers see", () => go("home")),
    );
    api("traffic?days=7")
      .then((data) => {
        visits.querySelector("small").textContent =
          current.analytics === false
            ? "Analytics paused"
            : fmt(sum(data.rows, "view")) + " page views in 7 days";
      })
      .catch(
        () =>
          (visits.querySelector("small").textContent = "Traffic unavailable"),
      );
    api("submission-alerts")
      .then(({ alerts }) => {
        if (seq !== epoch) return;
        const pending = alerts.filter(
          (a) => !a.deliveredAt && a.retryAt,
        ).length;
        delivery.querySelector("small").textContent =
          alerts.filter((a) => a.deliveredAt).length +
          " confirmed · " +
          pending +
          " pending";
        $("#alert-badge").textContent = pending || "";
      })
      .catch(
        () =>
          (delivery.querySelector("small").textContent =
            "Receipts unavailable"),
      );
  }
  function sum(rows, event) {
    return rows.reduce(
      (n, r) => n + (r.event === event ? Number(r.total) : 0),
      0,
    );
  }
  function bars(counts) {
    const result = box("breakdown"),
      peak = Math.max(...Object.values(counts), 1);
    for (const [key, n] of Object.entries(counts).sort(
      ([, a], [, b]) => b - a,
    )) {
      const fill = el("i");
      fill.style.width = (n / peak) * 100 + "%";
      result.append(
        box(
          "measure",
          el("span", {}, key),
          box("track", fill),
          el("b", {}, fmt(n)),
        ),
      );
    }
    return result;
  }
  async function traffic() {
    const seq = ++epoch;
    const area = $("#audience");
    const periods = box(
      "periods",
      ...[7, 30, 90].map((n) => {
        const b = button(n + " days", () => {
          days = n;
          traffic();
        });
        b.setAttribute("aria-pressed", String(days === n));
        return b;
      }),
    );
    const report = box("traffic-body", note("Loading traffic…"));
    area.replaceChildren(
      heading("Audience", "Website analytics"),
      periods,
      report,
    );
    try {
      const { rows } = await api("traffic?days=" + days);
      if (epoch !== seq) return;
      const pages = {},
        devices = { phone: 0, tablet: 0, desktop: 0 };
      const calendar = {};
      for (let i = days - 1; i >= 0; i--)
        calendar[
          new Date(publication.now() - 86400000 * i).toISOString().slice(0, 10)
        ] = 0;
      for (const r of rows.filter((r) => r.event === "view")) {
        const name = publication.pages[r.page] || "Feature stories";
        pages[name] = (pages[name] || 0) + r.total;
        devices[r.device] += r.total;
        calendar[r.day] = (calendar[r.day] || 0) + r.total;
      }
      const chart = box("view-chart");
      const max = Math.max(1, ...Object.values(calendar));
      const point = el("output", {}, "Choose a bar to see daily views");
      for (const [day, n] of Object.entries(calendar)) {
        const label = day + " · " + fmt(n) + " views";
        const bar = button(
          "",
          () => {
            point.textContent = label;
          },
          "day-bar",
        );
        bar.title = label;
        bar.setAttribute("aria-label", label);
        const mark = el("i");
        mark.style.height = Math.max((n / max) * 100, 1) + "%";
        bar.append(mark);
        chart.append(bar);
      }
      const metrics = box(
        "audience-totals",
        ...[
          ["view", "Page views"],
          ["visit", "Tab visits"],
          ["photo", "Photo opens"],
        ].map(([key, name]) =>
          box("", el("strong", {}, fmt(sum(rows, key))), el("small", {}, name)),
        ),
      );
      const explainer =
        publication.live?.site?.analytics === false
          ? "Analytics paused. Past counts remain available."
          : "Opted-in visits only · UTC days · No personal identifiers";
      const actions = bars({
        "Form starts": sum(rows, "form_start"),
        Submitted: sum(rows, "submitted"),
        "Status checks": sum(rows, "status_check"),
        "Contact clicks": sum(rows, "contact"),
      });
      report.replaceChildren(metrics, note(explainer));
      if (!rows.length) {
        report.append(
          box(
            "panel",
            note(
              "No activity recorded for this period. Counts begin after readers allow analytics.",
            ),
          ),
        );
        return;
      }
      const save = button("Export traffic CSV", () => {
        const url = URL.createObjectURL(
          new Blob(
            [
              [
                "day,page,event,device,count",
                ...rows.map((r) =>
                  [r.day, r.page, r.event, r.device, r.total].join(","),
                ),
              ].join("\n"),
            ],
            { type: "text/csv" },
          ),
        );
        el("a", {
          href: url,
          download: "revele-traffic-" + days + "d.csv",
        }).click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      });
      report.append(
        box("panel", el("h3", {}, "Daily views"), chart, point),
        box(
          "desk-columns",
          box("panel", el("h3", {}, "Top pages"), bars(pages)),
          box(
            "panel",
            el("h3", {}, "Devices"),
            bars(devices),
            el("h3", {}, "Reader actions"),
            actions,
          ),
        ),
        save,
      );
    } catch {
      if (seq === epoch)
        report.replaceChildren(
          note("Could not load traffic."),
          button("Retry", traffic),
        );
    }
  }
  return {
    start,
    open,
    logout,
    settingsReady,
    refreshCall,
    icon,
    box,
    note,
    button,
    heading,
    row,
    api,
  };
})();

