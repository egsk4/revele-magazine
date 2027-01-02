// Public copy, layout, photos and visibility are a single versioned publication.
const siteEditor = (() => {
  const { box, button, heading, api, note } = desk;
  const { pages, media, links, blocks, copy, imageURL } = publication;
  const groups = {
    home: "Home",
    global: "Brand & footer",
    ...pages,
    offline: "Offline screen",
  };
  const key = "revele.editor.v1";
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const clean = (config) =>
    clone({
      site: config.site || {},
      deadline: config.deadline,
      hiddenPages: config.hiddenPages,
      revision: config.revision,
    });
  let draft,
    base,
    place = "home",
    mode = "photos",
    busy = false,
    saving = false,
    root,
    report,
    tools,
    notice,
    dirty = false,
    stamp = 0,
    recoverable,
    updateCallSummary;
  const validLink = (v) =>
    /^(https:\/\/[^\s/]+\S*|mailto:[^\s@?]+@[^\s@?]+)$/i.test(v);
  const setting = () => activeDesk === "settings";
  function start() {
    window.addEventListener("beforeunload", (e) => {
      if (adminToken && (dirty || busy)) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  }
  function cachedDraft() {
    if (recoverable) return recoverable;
    try {
      return JSON.parse(sessionStorage.getItem(key));
    } catch {
      return null;
    }
  }
  const hasDraft = () => dirty || !!cachedDraft()?.site;
  function canSignOut() {
    if (busy || saving) {
      say("Wait for the current save to finish.");
      return false;
    }
    return (
      !hasDraft() ||
      confirm("Discard the unpublished website draft and sign out?")
    );
  }
  function logout(expired) {
    $("#photo-editor")?.remove();
    if (!expired) {
      recoverable = null;
      try {
        sessionStorage.removeItem(key);
      } catch {}
    } else if (dirty && draft) recoverable = clone({ ...draft, base });
    draft = base = tools = report = notice = root = updateCallSummary = null;
    busy = dirty = saving = false;
    stamp++;
    $(".desk-tabs").classList.remove("dirty");
  }
  function reset() {
    base = clean(publication.live);
    draft = clone(base);
  }
  function restore() {
    reset();
    const cached = cachedDraft();
    if (!cached?.site || !Array.isArray(cached.hiddenPages)) return;
    if (cached.base?.revision === cached.revision) base = clean(cached.base);
    else if (cached.revision !== base.revision) return;
    draft = clean(cached);
    dirty = !!changes().length;
  }
  const stale = () => publication.live?.revision !== base?.revision;
  async function rebase() {
    const session = stamp;
    try {
      const { reconcileDraft } = await import("/assets/publication-drafts.js");
      if (session !== stamp || !draft || !stale()) return;
      const current = clean(publication.live);
      const { merged, conflicts } = reconcileDraft(base, draft, current);
      if (
        conflicts.length &&
        !confirm(
          "Both versions changed " +
            conflicts.join(", ") +
            ". Keep your edits to those fields in the draft? Other published changes will be preserved.",
        )
      )
        return;
      base = current;
      draft = merged;
      render();
      info(
        dirty
          ? "Latest changes combined with your draft. Check the preview before publishing."
          : "These changes are already live.",
      );
    } catch {
      if (session === stamp)
        invalid(
          "Could not combine the changes. Your draft is still available.",
        );
    }
  }
  function conflictNotice() {
    info(
      "A newer version is live. Combine its changes with this draft or discard your edits.",
    );
    notice.append(
      box(
        "tool-line",
        button("Combine changes", rebase),
        button("Reload live version", () => {
          if (confirm("Discard this draft and load the published version?")) {
            reset();
            render();
          }
        }),
      ),
    );
  }
  function changes() {
    const a = draft.site,
      b = base.site;
    const list = [];
    if (
      draft.hiddenPages.length !== base.hiddenPages.length ||
      draft.hiddenPages.some((page) => !base.hiddenPages.includes(page))
    )
      list.push("page visibility");
    if (draft.deadline !== base.deadline) list.push("deadline");
    for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (JSON.stringify(a[name]) !== JSON.stringify(b[name]))
        list.push(
          {
            media: "photographs",
            copy: "page text",
            titles: "page titles",
            blocks: "sections",
            descriptions: "search descriptions",
            noticePage: "banner link",
          }[name] || name,
        );
    }
    return list;
  }
  function sync() {
    if (!draft) return;
    const diff = changes();
    dirty = !!diff.length;
    $(".desk-tabs").classList.toggle("dirty", dirty);
    let saved = true;
    recoverable = null;
    try {
      if (dirty)
        sessionStorage.setItem(key, JSON.stringify({ ...draft, base }));
      else sessionStorage.removeItem(key);
    } catch {
      saved = false;
    }
    if (!tools) return;
    tools.querySelector(".publish").disabled =
      !dirty || busy || saving || stale();
    tools.querySelector(".revert").disabled = !dirty || saving || busy;
    tools.querySelector(".preview").disabled = saving || busy;
    report.textContent = saving
      ? "Publishing…"
      : busy
        ? "Uploading photograph…"
        : dirty
          ? (saved ? "Draft in this tab" : "Unsaved draft") +
            " · " +
            diff.join(", ")
          : "Live · Version " + draft.revision;
    if (publication.live?.revision !== base.revision)
      report.textContent = "New version available · Review changes above";
  }
  function update(group, key, value) {
    if (value === undefined) {
      delete draft.site[group]?.[key];
      if (!Object.keys(draft.site[group] || {}).length)
        delete draft.site[group];
    } else (draft.site[group] ??= {})[key] = value;
    sync();
  }
  function info(text) {
    if (!notice) return;
    notice.textContent = text;
    notice.hidden = !text;
  }
  function pick(label, items, value, callback) {
    const s = el("select", { onchange: () => callback(s.value) });
    for (const [k, t] of Object.entries(items)) s.append(new Option(t, k));
    s.value = value;
    return el("label", { className: "entry" }, label, s);
  }
  function field(label, value, callback, opts = {}) {
    const area = opts.area || String(value).length > 58;
    const input = el(area ? "textarea" : "input", {
      value: value ?? "",
      maxLength: opts.max || 5000,
      placeholder: opts.placeholder || "",
      oninput: () => callback(input.value),
    });
    if (area)
      input.rows = Math.max(
        2,
        Math.min(7, Math.ceil(String(value).length / 38)),
      );
    else input.type = opts.type || "text";
    return el("label", { className: "entry" }, label, input);
  }
  function toggle(name, description, value, callback) {
    const check = el("input", {
      type: "checkbox",
      checked: value,
      onchange: () => callback(check.checked),
    });
    return el(
      "label",
      { className: "switch-line" },
      box("", el("b", {}, name), el("small", {}, description)),
      check,
    );
  }
  function card(name, ...fields) {
    return box("panel", el("h3", {}, name), ...fields);
  }
  function open(name) {
    root = $(name === "site" ? "#website" : "#site-settings");
    if (!publication.live || !Number.isInteger(publication.live.revision)) {
      root.replaceChildren(
        note("Waiting for the website settings…"),
        button("Retry", () => loadDeadline()),
      );
      return;
    }
    if (!draft) restore();
    if (!dirty && base.revision !== publication.live.revision) reset();
    render();
  }
  function render() {
    if (!draft || !root) return;
    const isSettings = setting();
    const title = heading(
      isSettings ? "Settings" : "Website",
      isSettings ? "Publishing controls" : "Site editor",
    );
    const top = box(
      "split-head",
      title,
      button(
        isSettings ? "Editor" : "Settings",
        () => showDesk(isSettings ? "site" : "settings"),
        "tool",
        isSettings ? "site" : "settings",
      ),
    );
    report = el("span", { className: "draft-state" });
    notice = el("div", {
      className: "editor-message",
      role: "status",
      hidden: true,
    });
    const undo = button(
      "Discard",
      () => {
        if (confirm("Discard all changes in this draft?")) {
          reset();
          render();
        }
      },
      "tool revert",
    );
    tools = box(
      "publish-tools",
      report,
      box(
        "tool-line",
        undo,
        button("Preview", () => preview(), "tool preview", "preview"),
        button("Publish", publish, "tool publish"),
      ),
    );
    root.replaceChildren(top, notice);
    if (isSettings) settings();
    else website();
    root.append(tools);
    sync();
    if (stale()) conflictNotice();
  }
  function validate() {
    const site = draft.site;
    if (Object.values(site.links || {}).some((u) => !validLink(u)))
      return "Use a full https:// or mailto: address in Links.";
    if (
      ["issue", "title"].some((k) => site[k] !== undefined && !site[k].trim())
    )
      return "Add the issue number and title under Brand & footer.";
    if (!draft.hiddenPages.includes("submit") && (!draft.deadline || Date.parse(draft.deadline) > publication.now()) && (window.issueDesk.issueKey(site.issue) !== "02" || !draft.deadline))
      return "Use Admin → Issues to activate Second Skin with an approved future deadline.";
    if (draft.deadline === "")
      return "Choose a valid date in Settings or open without a deadline.";
    return "";
  }
  function invalid(msg) {
    info(msg);
    notice.scrollIntoView({ block: "center" });
  }
  function preview(openForm = false) {
    const error = validate();
    if (error) return invalid(error);
    const k =
      setting() || place === "global"
        ? publication.fallback(new Set(draft.hiddenPages))
        : place;
    const config = clone(draft);
    config.hiddenPages = config.hiddenPages.filter((page) => page !== k);
    if (k === "offline") config.hiddenPages = Object.keys(pages);
    if (openForm) {
      config.deadline = null;
      config.hiddenPages = config.hiddenPages.filter((k) => k !== "submit");
    }
    publication.preview(config, k);
  }
  async function publish() {
    if (saving || busy || !dirty || stale()) return;
    const error = validate();
    if (error) return invalid(error);
    const warnings = [];
    if (draft.hiddenPages.length === Object.keys(pages).length)
      warnings.push("All public pages will be offline.");
    if (
      draft.hiddenPages.includes("submit") &&
      !base.hiddenPages.includes("submit")
    )
      warnings.push("The submission form will be unavailable.");
    if (
      !publication.isOpen() &&
      !draft.hiddenPages.includes("submit") &&
      (!draft.deadline || Date.parse(draft.deadline) > publication.now())
    )
      warnings.push("Submissions will reopen.");
    if (
      !confirm(
        [
          "Publish " + changes().join(", ") + " to the live website?",
          ...warnings,
        ].join("\n"),
      )
    )
      return;
    saving = true;
    sync();
    const session = adminToken;
    $("#admin-panel").inert = true;
    try {
      const result = await api("settings", "PATCH", draft);
      if (session !== adminToken) return;
      dirty = false;
      saving = false;
      publication.use(result);
      reset();
      render();
      say(
        result.notified === false
          ? "Published. Discord delivery unconfirmed."
          : "Website published.",
      );
      info("Published version " + result.revision + ".");
    } catch (err) {
      if (session !== adminToken) return;
      if (
        err.status === 409 &&
        (await loadDeadline()) &&
        session === adminToken &&
        draft &&
        stale()
      ) {
        conflictNotice();
        notice.scrollIntoView({ block: "center" });
        return;
      }
      if (session !== adminToken) return;
      invalid(err.message || "Could not confirm publication.");
      notice.append(
        button("Reload live version", async () => {
          if (
            confirm("Replace this draft with the latest published version?")
          ) {
            const loaded = await loadDeadline();
            if (session !== adminToken) return;
            if (!loaded)
              return invalid("Unable to refresh. Your draft has been kept.");
            reset();
            render();
          }
        }),
      );
    } finally {
      $("#admin-panel").inert = false;
      saving = false;
      sync();
    }
  }
  function settings() {
    const local = (iso) => {
      if (!iso) return "";
      const d = new Date(iso);
      return new Date(+d - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
    };
    const deadline = el("input", {
      type: "datetime-local",
      id: "deadline-input",
      value: local(draft.deadline),
    });
    const summary = note("");
    const status = () => {
      const closed =
        draft.hiddenPages.includes("submit") ||
        (draft.deadline && Date.parse(draft.deadline) <= publication.now());
      summary.textContent = draft.hiddenPages.includes("submit")
        ? "Submit is hidden. Entries are paused."
        : closed
          ? "Submissions closed"
          : draft.deadline
            ? "Accepting submissions until the deadline."
            : "Accepting submissions with no deadline.";
    };
    updateCallSummary = status;
    deadline.oninput = () => {
      draft.deadline = deadline.value
        ? new Date(deadline.value).toISOString()
        : "";
      status();
      sync();
    };
    function date(iso) {
      draft.deadline = iso;
      deadline.value = local(iso);
      status();
      sync();
    }
    status();
    const call = card(
      "Submissions",
      summary,
      el(
        "label",
        { className: "entry" },
        "Deadline · " + Intl.DateTimeFormat().resolvedOptions().timeZone,
        deadline,
      ),
      box(
        "tool-line",
        button("Close now", () =>
          date(new Date(publication.now()).toISOString()),
        ),
        button("Open indefinitely", () => date(null)),
      ),
    );
    const controls = box("switches");
    for (const [k, name] of Object.entries(pages)) {
      const togglePage = toggle(
        name,
        pathFor(k),
        !draft.hiddenPages.includes(k),
        (on) => {
          draft.hiddenPages = Object.keys(pages).filter((id) =>
            id === k ? !on : draft.hiddenPages.includes(id),
          );
          status();
          sync();
        },
      );
      togglePage.querySelector("input").id = "visible-" + k;
      controls.append(togglePage);
    }
    const pageCard = card(
      "Public pages",
      note(
        "Off removes a page from navigation, direct routes and the sitemap. Hide all pages for a holding screen. Admin stays available.",
      ),
      box(
        "tool-line",
        button("Hide all", () => {
          draft.hiddenPages = Object.keys(pages);
          render();
        }),
        button("Show all", () => {
          draft.hiddenPages = [];
          render();
        }),
      ),
      controls,
    );
    const privacy = card(
      "Privacy",
      toggle(
        "Audience analytics",
        "Ask before counting visits and activity.",
        draft.site.analytics !== false,
        (value) => {
          draft.site.analytics = value;
          sync();
        },
      ),
      note(
        "Terms and privacy text stay readable inside the consent dialogs even if the standalone pages are hidden.",
      ),
    );
    const layout = card(
      "Sections",
      ...Object.entries(blocks).map(([k, [name]]) =>
        toggle(name, "", draft.site.blocks?.[k] !== false, (v) =>
          update("blocks", k, v ? undefined : false),
        ),
      ),
    );
    const log = card(
      "Version history",
      note(
        "Restore a previous version as a draft. Publishing it also restores its deadline and page visibility.",
      ),
    );
    const getVersions = button("Show history", async () => {
      getVersions.disabled = true;
      try {
        const { versions } = await api("versions");
        if (!versions.length) log.append(note("This is the first version."));
        for (const version of versions)
          log.append(
            desk.row(
              "time",
              "Version " + version.revision,
              "Replaced " + formatTime(version.savedAt),
              () => {
                if (dirty && !confirm("Replace the current draft?")) return;
                draft = clean({ ...version, revision: base.revision });
                render();
                info("Version " + version.revision + " loaded for review.");
                window.scrollTo(0, 0);
              },
            ),
          );
        getVersions.remove();
      } catch (e) {
        log.append(note(e.message));
        getVersions.disabled = false;
      }
    });
    log.append(getVersions);
    root.append(
      box(
        "desk-columns",
        box("editor-stack", call, privacy, layout, log),
        pageCard,
      ),
    );
  }
  function website() {
    const fields = copy.filter((t) => t.page === place);
    const photos = media.filter((t) => t.page === place);
    const urls = links.filter((t) => t.page === place);
    const page = pick("Page", groups, place, (value) => {
      place = value;
      mode =
        value === "global"
          ? "brand"
          : media.some((t) => t.page === place)
            ? "photos"
            : "copy";
      render();
    });
    page.querySelector("select").id = "editor-page";
    const tabs = {};
    if (place === "global") tabs.brand = "Brand";
    if (photos.length) tabs.photos = "Photos";
    if (fields.length) tabs.copy = "Text";
    if (urls.length) tabs.links = "Links";
    if (pages[place]) tabs.search = "Search";
    if (!tabs[mode]) mode = Object.keys(tabs)[0];
    root.append(page);
    if (draft.hiddenPages.includes(place))
      root.append(note("Hidden from readers. Preview will show this page."));
    if (
      place === "submit" &&
      (draft.hiddenPages.includes("submit") ||
        (draft.deadline && Date.parse(draft.deadline) <= publication.now()))
    )
      root.append(
        button("Preview open form", () => preview(true), "tool", "preview"),
      );
    const nav = box("edit-tabs");
    for (const [k, t] of Object.entries(tabs)) {
      const b = button(t, () => {
        mode = k;
        render();
      });
      b.setAttribute("aria-pressed", String(mode === k));
      nav.append(b);
    }
    root.append(nav);
    if (mode === "brand") {
      const prop = (key, label, def, max, type) =>
        field(
          label,
          draft.site[key] ?? def,
          (value) => {
            if (value === def) delete draft.site[key];
            else draft.site[key] = value;
            sync();
          },
          { max, type },
        );
      root.append(
        box(
          "desk-columns",
          card(
            "Current issue",
            prop("issue", "Issue label", "Issue 01", 35),
            prop("title", "Issue title", "The First Gaze", 90),
            pick(
              "Default appearance",
              { dark: "Dark", light: "Light" },
              draft.site.theme || "dark",
              (v) => {
                draft.site.theme = v;
                sync();
              },
            ),
            prop("accent", "Accent colour", "#c8a06a", 7, "color"),
          ),
          card(
            "Announcement",
            prop("notice", "Banner text · leave blank to hide", "", 150),
            pick(
              "Link to",
              { "": "No link", ...pages },
              draft.site.noticePage || "",
              (v) => {
                draft.site.noticePage = v;
                sync();
              },
            ),
          ),
        ),
      );
    }
    if (mode === "photos") {
      if (place === "home")
        root.append(
          desk.row(
            "featured",
            "Editor’s picks",
            "Select photos from published stories",
            () => {
              showDesk("featured");
              $("#home-editor").open = true;
            },
          ),
        );
      const grid = box("photo-library");
      for (const slot of photos) {
        const override = draft.site.media?.[slot.key];
        const img = el("img", {
          src: imageURL(slot, override),
          loading: "lazy",
          alt: "",
        });
        img.style.objectPosition =
          (override?.x ?? 50) + "% " + (override?.y ?? 50) + "%";
        const tile = el(
          "button",
          {
            type: "button",
            className: "photo-tile",
            onclick: () => editPhoto(slot),
          },
          img,
          box(
            "",
            el("b", {}, slot.name),
            el("small", {}, override ? "Custom · Edit" : "Edit photo"),
          ),
        );
        tile.dataset.photo = slot.key;
        grid.append(tile);
      }
      root.append(grid);
    }
    if (mode === "copy" || mode === "links") {
      const list = box("copy-list"),
        items = mode === "copy" ? fields : urls;
      const find = el("input", {
        type: "search",
        placeholder: "Find words on this page…",
      });
      find.setAttribute("aria-label", "Find text");
      const fill = () => {
        list.replaceChildren();
        for (const item of items) {
          const saved = draft.site[mode]?.[item.key];
          if (
            !(item.original + " " + (saved || ""))
              .toLowerCase()
              .includes(find.value.toLowerCase())
          )
            continue;
          const input = field(
            item.label || item.node.textContent.trim(),
            saved ?? item.original,
            (v) => update(mode, item.key, v === item.original ? undefined : v),
            { max: mode === "copy" ? 5000 : 500 },
          );
          const control = input.lastChild;
          const revert = button(
            "Reset",
            () => {
              control.value = item.original;
              update(mode, item.key, undefined);
            },
            "inline-reset",
          );
          list.append(box("text-control", input, revert));
        }
        if (!list.childElementCount) list.append(note("No matching fields."));
      };
      find.oninput = fill;
      fill();
      if (mode === "links")
        root.append(
          note(
            "Edit each destination here. Change the displayed words under Text.",
          ),
        );
      if (items.length > 5) root.append(find);
      root.append(list);
    }
    if (place === "featured")
      root.append(
        desk.row(
          "featured",
          "Edit featured stories",
          "Images, bylines, credits and stories",
          () => showDesk("featured"),
        ),
      );
    if (mode === "search")
      root.append(
        card(
          "Search & sharing",
          field(
            "Page title",
            draft.site.titles?.[place],
            (v) => update("titles", place, v || undefined),
            { max: 100, placeholder: pages[place] + " — Révèle" },
          ),
          field(
            "Description",
            draft.site.descriptions?.[place],
            (v) => update("descriptions", place, v || undefined),
            {
              max: 250,
              area: true,
              placeholder: "Use the original description",
            },
          ),
          button("Change social image", () =>
            editPhoto(media.find((t) => t.key === "share")),
          ),
        ),
      );
  }
  // Decode locally and export a web-sized image without the camera's EXIF data.
  async function optimise(file) {
    const url = URL.createObjectURL(file),
      img = new Image();
    try {
      img.src = url;
      await img.decode().catch(() => {
        throw Error(
          "This browser could not read the photo. Try a JPG, PNG or WebP.",
        );
      });
      const scale = Math.min(
        1,
        2400 / Math.max(img.naturalWidth, img.naturalHeight),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const output = await new Promise((resolve) =>
        canvas.toBlob(
          resolve,
          file.type === "image/png" ? "image/png" : "image/jpeg",
          0.92,
        ),
      );
      canvas.width = canvas.height = 1;
      if (!output || output.size > 10 * 1024 * 1024)
        throw Error("The photo is too large. Try a smaller JPG.");
      return output;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function editPhoto(slot) {
    if (busy || saving) return;
    const version = stamp;
    let work = { ...draft.site.media?.[slot.key] };
    const modal = el("dialog", { id: "photo-editor" });
    modal.setAttribute("aria-label", slot.name);
    const img = el("img", { className: "crop-view", alt: "" });
    const message = note("");
    message.setAttribute("role", "status");
    const alt = field(
      "Image description",
      work.alt ?? (work.file ? "" : slot.alt),
      (v) => {
        work.alt = v;
      },
      { max: 250, area: true },
    );
    const sliders = ["x", "y"].map((axis, i) => {
      const slider = el("input", { type: "range", min: 0, max: 100 });
      slider.oninput = () => {
        work[axis] = Number(slider.value);
        position();
      };
      return el(
        "label",
        { className: "entry" },
        i ? "Vertical position" : "Horizontal position",
        slider,
      );
    });
    function position() {
      img.style.objectPosition = (work.x ?? 50) + "% " + (work.y ?? 50) + "%";
    }
    function show() {
      img.src = imageURL(slot, work);
      alt.lastChild.value = work.alt ?? (work.file ? "" : slot.alt);
      sliders[0].lastChild.value = work.x ?? 50;
      sliders[1].lastChild.value = work.y ?? 50;
      position();
    }
    const input = el("input", {
      type: "file",
      accept: "image/jpeg,image/png,image/webp,image/heic,image/heif",
      hidden: true,
    });
    const upload = button("Upload photo", () => input.click(), "tool publish");
    const cancel = button("Cancel", () => modal.close());
    const apply = button(
      "Use in draft",
      () => {
        if (busy) return;
        update("media", slot.key, Object.keys(work).length ? work : undefined);
        modal.close();
        render();
        root
          .querySelector('[data-photo="' + slot.key + '"]')
          ?.focus({ preventScroll: true });
      },
      "tool publish",
    );
    const library = box("media-grid");
    const recent = el(
      "details",
      {},
      el("summary", {}, "Media library"),
      library,
    );
    function add(file) {
      const b = button(
        "",
        () => {
          if (!busy) {
            work = { file };
            show();
            recent.open = false;
            modal.scrollTop = 0;
          }
        },
        "saved-photo",
      );
      b.append(
        el("img", {
          src: imageURL(slot, { file }),
          loading: "lazy",
          alt: "Use uploaded photo " + (library.children.length + 1),
        }),
      );
      library.append(b);
    }
    recent.ontoggle = async () => {
      if (!recent.open) return;
      try {
        const { files } = await api("site-images");
        library.replaceChildren();
        files.forEach(add);
        if (!files.length) library.append(note("No uploaded photos yet."));
      } catch (e) {
        library.replaceChildren(note(e.message));
      }
    };
    input.onchange = async () => {
      const file = input.files[0];
      input.value = "";
      if (!file || busy) return;
      busy = true;
      sync();
      modal
        .querySelectorAll("button,input,textarea")
        .forEach((e) => (e.disabled = true));
      message.textContent = "Preparing photo…";
      try {
        const body = await optimise(file);
        if (version !== stamp) return;
        message.textContent = "Uploading…";
        const result = await api("site-images", "POST", body);
        work = { file: result.file };
        show();
        recent.open = false;
        message.textContent = "Added to the media library.";
      } catch (e) {
        message.textContent = e.message;
      } finally {
        if (version === stamp) {
          busy = false;
          modal
            .querySelectorAll("button,input,textarea")
            .forEach((e) => (e.disabled = false));
          sync();
        }
      }
    };
    modal.oncancel = (e) => {
      if (busy) e.preventDefault();
    };
    modal.onclose = () => modal.remove();
    modal.append(
      box("split-head", el("h2", {}, slot.name), cancel),
      img,
      input,
      box(
        "tool-line",
        upload,
        button("Restore original", () => {
          work = {};
          show();
          message.textContent = "";
        }),
      ),
      message,
      recent,
      alt,
      ...sliders,
      note(
        "Position applies where a photograph is cropped. Preview the page to check the final framing.",
      ),
      box("tool-line", apply),
    );
    document.body.append(modal);
    show();
    modal.showModal();
  }
  return {
    start,
    open,
    logout,
    canSignOut,
    hasDraft,
    refreshCall: () => updateCallSummary?.(),
  };
})();
