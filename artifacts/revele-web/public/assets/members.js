// Clear sensitive screens locally, including on return from a suspended mobile tab.
// Only genuine interaction may extend a session while a long form is being edited.
function inactivityGuard(expire, refresh) {
  let last = 0, synced = 0;
  function check() {
    if (!last) return;
    if (Date.now() - last >= 30 * 60 * 1000) {
      last = 0;
      expire();
    }
  }
  function input(event) {
    if (!last || !event.isTrusted || document.hidden) return;
    check();
    if (!last) return;
    last = Date.now();
    if (last - synced >= 60000) {
      synced = last;
      refresh();
    }
  }
  for (const kind of ["pointerdown", "keydown", "touchmove", "wheel", "input"])
    document.addEventListener(kind, input, {capture:true, passive:true});
  setInterval(check, 10000);
  window.addEventListener("pageshow", check);
  document.addEventListener("visibilitychange", check);
  return {
    start() { last = synced = Date.now(); },
    stop() { last = 0; },
  };
}

// Photographer sessions stay in an HttpOnly first-party cookie. Only render
// personal data on the account page, and release it when leaving that page.
const members = (() => {
  let draftOwner = null,
    page = "",
    root,
    account = null,
    series = [],
    generation = 0,
    queueVersion = 0,
    ready = false;
  const idle = inactivityGuard(() => {
    generation++;
    clearForm();
    $("#member-photo")?.remove();
    ready = false;
    account = null;
    series = [];
    gate();
    if (root) auth("login", "Your session expired. Sign in again.");
  }, () => {
    const serial = generation;
    request("session", { identityOnly: true }).then(data => {
      if (serial === generation && (!data.member || (account && data.member.username !== account.username)))
        visit(page);
    }).catch(() => {});
  });
  const box = (className, ...children) => el("div", { className }, ...children);
  const note = (text) => el("p", { className: "member-note" }, text);
  const small = (text) => el("span", { className: "member-label" }, text);
  const title = (first, last) => el("h2", {}, first + " ", el("i", {}, last));
  const button = (text, onclick, style = "member-link") =>
    el("button", { type: "button", className: style, onclick }, text);
  const message = () =>
    el("p", { className: "member-message", role: "status" });
  const date = (value) =>
    value
      ? new Date(value).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : "";
  const labels = {
    received: "Received",
    reviewing: "In review",
    shortlist: "Shortlisted",
    accepted: "Accepted",
    declined: "Not selected",
    published: "Published",
  };
  const next = {
    received:
      "Your series is with the editors. We usually reply within 7 to 10 days.",
    reviewing: "An editor is reviewing your photographs. No action is needed.",
    shortlist:
      "Your series is on the shortlist. The final decision is still pending.",
    accepted:
      "Your series has been selected. Look out for a message from the editors.",
    declined:
      "Your series was not selected for this issue. Thank you for sharing it with us.",
    published:
      "Your series is marked as published. Contact the editors for your tearsheet.",
  };
  const statusLabel = (s) => labels[s] || "Awaiting update";
  const channel =
    typeof BroadcastChannel !== "undefined"
      ? new BroadcastChannel("revele-member-session")
      : null;
  if (channel)
    channel.onmessage = () => {
      clearForm();
      visit(page);
    };

  async function request(action, fields = {}) {
    const res = await fetch("/api/member", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-Revele-Client": "member",
      },
      body: JSON.stringify({ ...fields, action }),
      signal: AbortSignal.timeout(45000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) {
      if (res.status === 401 && action !== "login") {
        $("#member-photo")?.remove();
        clearForm();
        account = null;
        series = [];
        generation++;
        gate();
        if (root) auth("login", "Your session expired. Sign in again.");
      }
      throw Object.assign(
        new Error(
          (data?.error || "Could not reach your account. Please try again.") +
          (data?.requestId && (res.status===404 || res.status>=429) ? " · Ref: "+data.requestId : ""),
        ),
        { status: res.status, requestId: data?.requestId },
      );
    }
    return data;
  }
  function clearForm() {
    checkpoints.release();
    draftOwner = null;
    for (const field of $("#sf").querySelectorAll("input,textarea")) {
      if (field.type === "checkbox") field.checked = false;
      else field.value = "";
    }
    for (const img of sheet.querySelectorAll("img"))
      if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
    picked = [];
    sheet.replaceChildren();
    tally();
    $("#pct").textContent = "0%";
    $("#form-progress").style.setProperty("--p", "0");
    $("#f-status").textContent = "";
    $("#f-upload-progress").textContent = "";
  }
  function gate() {
    $("#sub-form-card").classList.toggle(
      "sign-in-required",
      !publication.previewing && !(ready && account && page === "submit"),
    );
  }
  function callChanged(state) {
    gate();
    if (page === "submit") visit(page);
  }
  function visit(k) {
    idle.stop();
    const serial = ++generation;
    page = k;
    ready = false;
    account = null;
    series = [];
    $("#member-photo")?.remove();
    $("#account-area").replaceChildren();
    $("#submit-account").replaceChildren();
    root =
      k === "status"
        ? $("#account-area")
        : k === "submit" && publication.isOpen()
          ? $("#submit-account")
          : null;
    gate();
    if (!root) return;
    if (publication.previewing) {
      if (k === "status")
        auth("login", "Account actions are disabled during preview.");
      return;
    }
    root.append(note("Opening your account…"));
    request("session", { identityOnly: k === "submit" })
      .then(async (data) => {
        if (serial !== generation) return;
        if (draftOwner && draftOwner !== data.member?.username) clearForm();
        account = data.member || null;
        series = data.submissions || [];
        if(k==="submit"&&account)await checkpoints.start(account.username,request);
        if(serial!==generation)return;
        ready = true;
        gate();
        if (!account) return auth();
        idle.start();
        if (k === "submit") {
          draftOwner = account.username;
          return submitBar();
        }
        publication.count("status_check");
        dashboard();
      })
      .catch(() => {
        if (serial === generation)
          root.replaceChildren(
            note("Could not load your account. Check your connection."),
            button("Try again", () => visit(k)),
          );
      });
  }
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && root) visit(page);
  });
  window.addEventListener("pagehide", () => {
    if (root) {
      generation++;
      root.replaceChildren();
      $("#member-photo")?.remove();
      ready = false;
      gate();
    }
  });
  function input(
    name,
    label,
    type = "text",
    autocomplete = "off",
    placeholder = "",
  ) {
    const node = el("input", {
      type,
      name,
      required: true,
      autocomplete,
      placeholder,
      autocapitalize: "none",
      spellcheck: false,
      maxLength: 200,
    });
    if (type === "password") {
      node.minLength = 12;
      node.maxLength = 128;
    }
    if (name === "username") {
      node.maxLength = 32;
      node.minLength = 3;
      node.pattern = "[a-zA-Z0-9][a-zA-Z0-9_.\\-]{2,31}";
      node.title =
        "3–32 letters, numbers, dots, underscores or hyphens. Start with a letter or number.";
    }
    return el("label", { className: "member-input" }, label, node);
  }
  function form(action, fields, text, done) {
    const error = message();
    const send = el(
      "button",
      { type: "submit", className: "member-primary" },
      text,
      el("span", { ariaHidden: "true" }, "→"),
    );
    const f = el("form", { className: "member-form", method: "post" }, ...fields, error, send);
    if (publication.previewing) send.disabled = true;
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (send.disabled || publication.previewing) return;
      const params = Object.fromEntries(new FormData(f));
      if (params.confirm !== undefined && params.password !== params.confirm) {
        error.textContent = "Those passwords don’t match.";
        return;
      }
      delete params.confirm;
      const serial = generation;
      send.disabled = true;
      f.setAttribute("aria-busy", "true");
      error.textContent = "Please wait…";
      try {
        const result = await request(action, params);
        if (["login", "signup", "recover", "password"].includes(action))
          channel?.postMessage("changed");
        if (serial === generation && f.isConnected) {
          error.textContent = "";
          done(result, f);
        }
      } catch (err) {
        if (serial === generation)
          error.textContent =
            err.message || "Check your connection and try again.";
      } finally {
        send.disabled = publication.previewing;
        f.removeAttribute("aria-busy");
      }
    };
    return f;
  }
  function auth(mode = "login", notice = "") {
    idle.stop();
    const recovering = mode === "recover",
      signup = mode === "signup";
    const photo = publication.media.find((slot) => slot.key === "hero1");
    const pic = publication.live?.site?.media?.hero1;
    const img = el("img", { src: publication.imageURL(photo, pic), alt: "" });
    img.style.objectPosition = (pic?.x ?? 50) + "% " + (pic?.y ?? 35) + "%";
    const lead = box(
      "member-cover",
      img,
      box("", small("Photographer account"), title("Your", "work.")),
    );
    const tabs = box("member-tabs");
    for (const [key, name] of [
      ["login", "Sign in"],
      ["signup", "Create account"],
    ]) {
      const b = button(name, () => {
        if (!root.querySelector("[aria-busy=true]")) auth(key);
      });
      b.setAttribute("aria-pressed", String(key === mode));
      tabs.append(b);
    }
    const fields = [
      input(
        "username",
        "Username",
        "text",
        "username",
        signup ? "Choose a username" : "Your username",
      ),
    ];
    if (signup)
      fields.push(
        note("Use 3–32 letters, numbers, dots, underscores or hyphens."),
      );
    if (recovering) fields.push(input("recovery", "Recovery key"));
    fields.push(
      input(
        "password",
        recovering ? "New password" : "Password",
        "password",
        mode === "login" ? "current-password" : "new-password",
        mode === "login" ? "Your password" : "At least 12 characters",
      ),
    );
    if (mode !== "login")
      fields.push(
        input("confirm", "Confirm password", "password", "new-password"),
      );
    const f = form(
      mode,
      fields,
      signup ? "Create my account" : recovering ? "Reset password" : "Sign in",
      (result) => {
        if (result.recovery) saveKey(result);
        else visit(page);
      },
    );
    const copy = recovering
      ? "Enter the recovery key you saved when you created your account."
      : signup
        ? "Your new submissions will appear here. Already submitted? Link earlier work after signup."
        : page === "submit"
          ? "Sign in or create an account to submit a series."
          : "Track decisions, read your credits and access your original photographs.";
    const right = box(
      "member-auth-panel",
      recovering ? el("h3", {}, "Recover access") : tabs,
      note(copy),
      f,
    );
    if (notice) right.insertBefore(note(notice), f);
    if (!signup)
      right.append(
        button(recovering ? "Back to sign in" : "Forgot your password?", () =>
          auth(recovering ? "login" : "recover"),
        ),
      );
    if (!recovering && !signup)
      right.append(
        box(
          "member-hint",
          el("b", {}, "Submitted before accounts?"),
          note(
            "Create an account, then choose “Link earlier work” to request a code.",
          ),
        ),
      );
    root.replaceChildren(box("member-auth", lead, right));
  }
  function saveKey(result) {
    idle.start();
    const status = message();
    const value =
      "Révèle Magazine\nUsername: " +
      result.username +
      "\nRecovery key: " +
      result.recovery +
      "\nhttps://www.revelemagazine.com/status";
    const panel = box(
      "member-receipt",
      small("Account · @" + result.username),
      title("Save your", "key."),
      note(
        "This key is shown once. Save it with your username in a password manager. You’ll need both to reset your password. Never share the key.",
      ),
      el("code", {}, result.recovery),
      box(
        "member-actions",
        button("Copy details", async () => {
          try {
            await navigator.clipboard.writeText(value);
            status.textContent = "Copied.";
          } catch {
            status.textContent = "Select and copy the key above.";
          }
        }),
        button("Download key", () => {
          const url = URL.createObjectURL(
            new Blob([value], { type: "text/plain" }),
          );
          el("a", { href: url, download: "Revele-recovery.txt" }).click();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
        }),
      ),
      status,
      button("I’ve saved my key", () => visit(page), "member-primary"),
    );
    root.replaceChildren(panel);
    panel.scrollIntoView({ block: "start" });
  }
  async function logout(all = false) {
    const serial = generation;
    try {
      await request("logout", { all });
    } catch {
      say(
        "Could not confirm server sign-out. Reconnect and check this device.",
      );
    }
    if (serial === generation) {
      clearForm();
      channel?.postMessage("logout");
      visit(page);
    }
  }
  function submitBar() {
    const row = box("member-bar", small("Signed in as @" + account.username));
    if (!hiddenPages.has("status"))
      row.append(el("a", { href: "/status" }, "My submissions"));
    row.append(button("Sign out", () => logout()));
    root.replaceChildren(row);
  }
  function dashboard() {
    const body = box("member-body");
    const head = box(
      "member-bar",
      small("@" + account.username),
      button("Refresh", () => visit("status")),
      button("Sign out", () => logout()),
    );
    const nav = box("member-tabs");
    const sections = {
      "My submissions": archive,
      "Link earlier work": claim,
      Security: security,
    };
    const open = (label) => {
      for (const b of nav.children)
        b.setAttribute("aria-pressed", String(b.textContent === label));
      body.replaceChildren(sections[label]());
    };
    for (const label of Object.keys(sections))
      nav.append(button(label, () => open(label)));
    root.replaceChildren(head, title("My", "archive."), nav, body);
    open("My submissions");
  }
  function archive() {
    const list = box("member-list");
    if (!series.length) {
      list.append(
        box(
          "member-empty",
          el("h3", {}, "No series yet"),
          note("Your submitted work and editorial decisions will appear here."),
          button("Link earlier work →", () =>
            root.querySelector(".member-tabs button:nth-child(2)").click(),
          ),
        ),
      );
    } else {
      const pending = series.filter((item) =>
        ["received", "reviewing", "shortlist"].includes(item.status),
      ).length;
      const selected = series.filter((item) =>
        ["accepted", "published"].includes(item.status),
      ).length;
      list.append(
        box(
          "member-totals",
          ...[
            [series.length, "Submitted"],
            [pending, "Pending"],
            [selected, "Selected"],
          ].map(([count, label]) =>
            box("", el("strong", {}, String(count)), small(label)),
          ),
        ),
      );
      const cards = box("member-cards");
      for (const item of series) cards.append(card(item));
      if (series.length > 3) {
        const search = el("input", {
          type: "search",
          placeholder: "Find a series, issue or decision",
        });
        search.setAttribute("aria-label", search.placeholder);
        const empty = note("No matching series.");
        empty.hidden = true;
        search.oninput = () => {
          series.forEach(
            (item, i) =>
              (cards.children[i].hidden = ![
                item.series,
                item.issue,
                statusLabel(item.status),
              ]
                .join(" ")
                .toLowerCase()
                .includes(search.value.toLowerCase())),
          );
          empty.hidden = !!cards.querySelector("article:not([hidden])");
        };
        list.append(search, empty);
      }
      list.append(cards);
    }
    if (publication.isOpen())
      list.append(
        el("a", { href: "/submit", className: "go" }, "Submit a series"),
      );
    return list;
  }
  function card(item) {
    const badge = el(
      "span",
      { className: "member-badge" },
      statusLabel(item.status),
    );
    badge.dataset.status = item.status;
    const details = box("member-detail");
    details.hidden = true;
    const trigger = button(
      "",
      async () => {
        const expanded = details.hidden;
        details.hidden = !expanded;
        trigger.setAttribute("aria-expanded", String(expanded));
        if (!expanded || details.children.length) return;
        async function load() {
          details.replaceChildren(note("Loading series…"));
          try {
            const { entry } = await request("detail", { id: item.id });
            if (details.isConnected) renderEntry(details, entry);
          } catch {
            details.replaceChildren(
              note("Could not open this entry."),
              button("Retry", load),
            );
          }
        }
        await load();
      },
      "member-entry",
    );
    trigger.setAttribute("aria-expanded", "false");
    trigger.append(
      box("member-line", small(item.issue || "Révèle"), badge),
      el("strong", {}, item.series || "Untitled series"),
      box(
        "member-line",
        note(
          date(item.createdAt) +
            " · " +
            (item.photoCount || 0) +
            (item.photoCount === 1 ? " photograph" : " photographs"),
        ),
        el("span", { className: "member-expand", ariaHidden: "true" }, "+"),
      ),
    );
    return el("article", {}, trigger, details);
  }
  function renderEntry(target, entry) {
    const id = entry.id.slice(0, 8).toUpperCase();
    target.replaceChildren(
      el("h3", {}, statusLabel(entry.status)),
      note(
        next[entry.status] || "Contact us with your reference for an update.",
      ),
    );
    const receipt = [
      "RÉVÈLE  /  Submission receipt",
      entry.series,
      entry.issue,
      "Reference  " + entry.id,
      "Submitted  " + date(entry.createdAt),
      "Photographs  " + entry.formats.length,
      "Status  " + statusLabel(entry.status),
      "Saved  " + date(Date.now()),
    ];
    const timeline = el("ol", { className: "member-history" });
    for (const point of [
      { status: "received", at: entry.createdAt },
      ...(entry.history || []),
    ]) {
      timeline.append(
        el("li", {}, el("b", {}, statusLabel(point.status)), date(point.at)),
      );
    }
    if (!entry.history?.length && entry.status !== "received") {
      timeline.append(
        el("li", {}, el("b", {}, statusLabel(entry.status)), "Current status"),
      );
    }
    target.append(timeline, small("Photographs"));
    if (entry.formats.length) {
      target.append(
        note(
          "Open one original at a time. Large photos can use substantial mobile data.",
        ),
      );
      const images = box("member-frames");
      entry.formats.forEach((format, index) => {
        const b = button("", () => viewer(entry, index), "member-frame");
        b.disabled = !format;
        b.append(
          el("strong", {}, String(index + 1).padStart(2, "0")),
          small(format || "Unavailable"),
        );
        images.append(b);
      });
      target.append(images);
    } else target.append(note("No original files are available."));
    for (const [key, label] of Object.entries({
      name: "Photographer",
      email: "Contact",
      instagram: "Instagram",
      credits: "Credits",
      story: "Story",
    })) {
      if (entry[key])
        target.append(
          small(label),
          el("p", { className: "member-prose" }, entry[key]),
        );
    }
    const help = el(
      "a",
      {
        href:
          "mailto:submissions@revelemagazine.com?subject=" +
          encodeURIComponent("Submission " + id + " · " + entry.series),
      },
      "Contact the editors →",
    );
    const save = button("Save receipt", () => {
      const text = [
        ...receipt,
        "",
        entry.name,
        entry.instagram,
        entry.credits,
        entry.story,
      ]
        .filter((v) => v != null)
        .join("\n");
      const url = URL.createObjectURL(
        new Blob([text], { type: "text/plain;charset=utf-8" }),
      );
      el("a", { href: url, download: "Revele-" + id + "-receipt.txt" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    });
    target.append(
      box("member-actions", small("Reference · " + id), save, help),
    );
  }
  function viewer(entry, index) {
    const modal = el("dialog", {
      id: "member-photo",
      className: "member-area",
    });
    modal.setAttribute("aria-label", "Original photograph");
    const panel = box("member-image"),
      counter = small("");
    const serial = generation;
    let seq = 0;
    async function display(i) {
      const current = ++seq;
      index = (i + entry.formats.length) % entry.formats.length;
      counter.textContent =
        String(index + 1).padStart(2, "0") + " / " + entry.formats.length;
      panel.replaceChildren(note("Opening photograph…"));
      if (!entry.formats[index]) {
        panel.replaceChildren(note("This original is unavailable."));
        return;
      }
      if (entry.formats[index].startsWith("TIF")) {
        panel.replaceChildren(
          note("Download this TIFF to view it in a compatible app."),
        );
        return;
      }
      try {
        const { url } = await request("photo", { id: entry.id, index });
        if (current !== seq || serial !== generation || !modal.open) return;
        const img = el("img", {
          src: url,
          alt: entry.series + " · " + (index + 1),
          referrerPolicy: "no-referrer",
        });
        img.onerror = () => {
          if (current === seq)
            panel.replaceChildren(
              note("Could not display this photo."),
              button("Retry", () => display(index)),
            );
        };
        panel.replaceChildren(img);
      } catch {
        if (current === seq)
          panel.replaceChildren(
            note("Could not load the original."),
            button("Retry", () => display(index)),
          );
      }
    }
    const download = button("Download", async () => {
      download.disabled = true;
      try {
        const { url } = await request("photo", {
          id: entry.id,
          index,
          download: true,
        });
        if (modal.open && serial === generation)
          el("a", { href: url, rel: "noreferrer", download: "" }).click();
      } catch {
        say("Could not download this photo.");
      } finally {
        download.disabled = false;
      }
    });
    modal.append(
      box(
        "member-line",
        counter,
        button("Close ×", () => modal.close()),
      ),
      panel,
      box(
        "member-line",
        button("← Previous", () => display(index - 1)),
        download,
        button("Next →", () => display(index + 1)),
      ),
    );
    modal.onclose = () => modal.remove();
    modal.onkeydown = (e) => {
      if (e.key === "ArrowRight") display(index + 1);
      if (e.key === "ArrowLeft") display(index - 1);
    };
    document.body.append(modal);
    modal.showModal();
    display(index);
  }
  function claim() {
    const address = () =>
      input("email", "Original submission email", "email", "email");
    const codeForm = form(
      "claim",
      [address(), input("code", "One-time code", "text", "one-time-code")],
      "Link my submissions",
      ({ linked }) => {
        say(
          (linked === 1 ? "One series" : linked + " series") +
            " linked to your account.",
        );
        visit(page);
        root.scrollIntoView({ block: "start" });
      },
    );
    const requestForm = form(
      "request",
      [address()],
      "Request a code",
      ({ message }, f) => {
        codeForm.elements.namedItem("email").value =
          f.elements.namedItem("email").value;
        f.replaceChildren(note(message));
      },
    );
    return box(
      "member-columns",
      box(
        "member-panel",
        el("h3", {}, "01 · Request access"),
        note(
          "Enter the address you used before accounts launched. An editor handles requests manually, so delivery isn’t instant.",
        ),
        requestForm,
      ),
      box(
        "member-panel",
        el("h3", {}, "02 · Enter your code"),
        note(
          "A code works once for 24 hours. It links all unclaimed series from that email to @" +
            account.username +
            ".",
        ),
        codeForm,
      ),
    );
  }
  function security() {
    return box(
      "member-columns",
      box(
        "member-panel",
        el("h3", {}, "Change password"),
        note("This replaces your recovery key and signs out other devices."),
        form(
          "password",
          [
            input(
              "oldPassword",
              "Current password",
              "password",
              "current-password",
            ),
            input(
              "password",
              "New password",
              "password",
              "new-password",
              "At least 12 characters",
            ),
            input("confirm", "Confirm password", "password", "new-password"),
          ],
          "Update password",
          saveKey,
        ),
      ),
      box(
        "member-panel",
        el("h3", {}, "Signed in as @" + account.username),
        note(
          "Member since " +
            date(account.joined) +
            ". Sessions expire after 30 days.",
        ),
        button("Sign out everywhere", () => {
          if (confirm("Sign out on every device, including this one?"))
            logout(true);
        }),
      ),
    );
  }
  function clearAdmin() {
    queueVersion++;
    $("#member-claims").replaceChildren();
  }
  async function claimQueue() {
    const v = ++queueVersion;
    const area = $("#member-claims");
    const list = box("editor-stack", desk.note("Loading requests…"));
    area.replaceChildren(
      box(
        "split-head",
        desk.heading("Access requests", "Earlier submissions"),
        desk.button("Refresh", claimQueue, "tool", "refresh"),
      ),
      desk.note(
        "Send a code only to the original address shown. The photographer signs in and enters it under Link earlier work. Codes expire in 24 hours. Redeemed requests disappear.",
      ),
      list,
    );
    try {
      const { requests } = await desk.api("member-claims");
      if (v !== queueVersion) return;
      list.replaceChildren();
      if (!requests.length) list.append(desk.note("No pending requests."));
      for (const item of requests) {
        const result = box("claim-result");
        const live = () =>
          item.expiresAt && Date.parse(item.expiresAt) > publication.now();
        const generate = desk.button(
          live() ? "Replace code" : "Prepare email",
          async () => {
            if (
              live() &&
              !confirm("Cancel the previous code and create another one?")
            )
              return;
            generate.disabled = true;
            try {
              const data = await desk.api("member-claims", "POST", {
                id: item.id,
              });
              if (v !== queueVersion) return;
              item.expiresAt = data.expiresAt;
              generate.textContent = "Replace code";
              const body =
                "Your Révèle access code is " +
                data.code +
                ".\n\nSign in at https://www.revelemagazine.com/status and choose Link earlier work. Enter this email address and the code within 24 hours. Never forward the code. If you did not request it, ignore this email.";
              const link = el(
                "a",
                {
                  href:
                    "mailto:" +
                    encodeURIComponent(data.email).replace("%40", "@") +
                    "?subject=" +
                    encodeURIComponent("Révèle · Link your earlier work") +
                    "&body=" +
                    encodeURIComponent(body),
                },
                "Open email draft →",
              );
              result.replaceChildren(
                desk.note("Prepared for " + data.email + ". Not sent yet."),
                link,
                desk.button("Copy message", async () => {
                  try {
                    await navigator.clipboard.writeText(body);
                    say("Copied.");
                  } catch {
                    result.append(el("p", {}, body));
                  }
                }),
              );
            } catch (e) {
              result.replaceChildren(desk.note(e.message));
            } finally {
              generate.disabled = false;
            }
          },
          "tool",
        );
        list.append(
          box(
            "panel",
            el("h3", {}, item.email),
            desk.note(
              item.total +
                (item.total === 1 ? " entry" : " entries") +
                " · Requested " +
                formatTime(item.requestedAt),
            ),
            generate,
            result,
          ),
        );
      }
    } catch {
      if (v === queueVersion)
        list.replaceChildren(
          desk.note("Could not load requests."),
          desk.button("Retry", claimQueue),
        );
    }
  }
  return {
    visit,
    request,
    callChanged,
    claimQueue,
    clearAdmin,
    get username() {
      return ready ? account?.username : null;
    },
  };
})();
