// Homepage photos are selected by story ID and storage key, never by a temporary URL.
window.homePicks = (() => {
  const limit = 5;
  let available = [],
    chosen = [],
    saved = [];
  let loading = 0,
    revision = 0,
    saving = null,
    unavailable = 0;

  async function load() {
    const version = ++loading;
    const section = $("#home-selection");
    try {
      const response = await fetch(API + "/api/home-picks", { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw Error();
      const { photos } = await response.json();
      let slugs = new Map();
      try {
        const features = await fetch(API + "/api/featured", {signal:AbortSignal.timeout(5000)});
        if (features.ok) slugs = reveleFeatureLinks.map((await features.json()).featured || []);
      } catch {}
      if (loading !== version) return;
      const cards = photos.slice(0, limit).map((photo) => {
        const source = el("img", {
          src: photo.url,
          alt: photo.series + " by " + photo.photographer,
          loading: "lazy",
        });
        const card = el(
          "a",
          { href: "/featured/" + encodeURIComponent(slugs.get(String(photo.storyId)) || photo.storyId) },
          source,
          el("em", {}, photo.series),
          el("span", {}, "By " + photo.photographer),
        );
        source.onerror = () => {
          card.remove();
          section.hidden = !$("#home-photos").childElementCount;
        };
        return card;
      });
      $("#home-photos").replaceChildren(...cards);
      section.hidden = !cards.length;
    } catch {
      if (loading === version) section.hidden = true;
    }
  }

  function reset() {
    revision++;
    available = [];
    saved = [];
    chosen = [];
    saving = null;
    unavailable = 0;
    $("#pick-controls").hidden = true;
    $("#pick-controls").inert = false;
    for (const id of ["pick-options", "pick-order", "pick-total", "pick-story", "pick-status"]) {
      $("#" + id).replaceChildren();
    }
  }

  async function beginRefresh() {
    // A tab change during a save must not fetch an older selection.
    if (saving) await saving;
    if (!adminToken) return;
    $("#pick-controls").inert = true;
    $("#pick-status").textContent = "Loading photographs…";
  }

  function loadFailed() {
    $("#pick-controls").hidden = true;
    $("#pick-status").replaceChildren(
      "Could not load the homepage selection. ",
      el("button", { type: "button", textContent: "Try again", onclick: loadAdminFeatured }),
    );
  }

  function hasChanges() {
    return chosen.length !== saved.length || chosen.some((photo, i) => photo !== saved[i]);
  }

  function edit(stories, refs) {
    if (!Array.isArray(refs)) {
      loadFailed();
      return;
    }
    const select = $("#pick-story");
    const previous = select.value;
    const draft = hasChanges() ? chosen : null;
    select.replaceChildren();
    available = [];
    for (const story of stories) {
      if (story.status !== "published" || !story.photographer?.trim() || !story.series?.trim()) continue;
      // Browsers cannot reliably render TIFF originals.
      const images = (story.imageUrls || []).filter((photo) => photo.url && /\.(?:jpe?g|png|webp)$/i.test(photo.key));
      if (!images.length) continue;
      select.append(new Option(story.series + " — " + story.photographer, story.id));
      images.forEach(({ key, url }, i) =>
        available.push({
          key,
          url,
          storyId: story.id,
          caption: story.photographer + " · " + (i + 1),
        }),
      );
    }
    if (available.some((photo) => photo.storyId === previous)) select.value = previous;
    // Refresh expiring URLs without discarding the order or unsaved removals.
    const resolve = (ref) => available.find((photo) => photo.storyId === ref.storyId && photo.key === ref.key);
    saved = refs.map(resolve).filter(Boolean);
    unavailable = refs.length - saved.length;
    chosen = draft ? draft.map(resolve).filter(Boolean) : [...saved];
    $("#pick-controls").inert = false;
    $("#pick-controls").hidden = !available.length && !unavailable;
    select.disabled = !available.length;
    select.onchange = draw;
    $("#restore-picks").onclick = () => {
      chosen = [...saved];
      draw();
    };
    $("#save-picks").onclick = () => {
      if (!saving && adminToken) saving = save();
    };
    draw();
    if (draft && draft.length > chosen.length && !unavailable)
      $("#pick-status").textContent = "Some photographs are no longer available and have been removed from your draft.";
  }

  function draw() {
    $("#pick-status").textContent = "";
    if (unavailable) {
      $("#pick-status").textContent = "Some saved photos are no longer available. Save to remove them from the homepage selection.";
    } else if (!available.length) {
      $("#pick-status").textContent = "Publish a credited series with JPG, PNG or WebP photographs to begin.";
    }
    $("#pick-total").textContent = chosen.length + " / " + limit;
    $("#restore-picks").disabled = !hasChanges();
    $("#save-picks").disabled = !hasChanges() && !unavailable;
    const rows = chosen.map((photo, index) => {
      function action(text, step) {
        const target = index + step;
        const button = el("button", {
          type: "button",
          textContent: text,
          disabled: target < 0 || target >= chosen.length,
          onclick() {
            chosen.splice(index, 1);
            if (step) chosen.splice(target, 0, photo);
            draw();
            const row = $("#pick-order").children[Math.min(target, chosen.length - 1)];
            (row?.querySelector("button:enabled") || $("#pick-story")).focus({ preventScroll: true });
          },
        });
        button.setAttribute("aria-label", text + " · " + photo.caption);
        return button;
      }
      return el(
        "li",
        {},
        el("img", { src: photo.url, alt: "" }),
        el("span", {}, index + 1 + ". " + photo.caption),
        action("Earlier", -1),
        action("Later", 1),
        action("Remove", 0),
      );
    });
    $("#pick-order").replaceChildren(...rows);
    const buttons = available
      .filter((p) => p.storyId === $("#pick-story").value)
      .map((photo) => {
        const index = chosen.findIndex((p) => p.key === photo.key);
        const button = el(
          "button",
          {
            type: "button",
            disabled: index < 0 && chosen.length >= limit,
            onclick() {
              if (index >= 0) chosen.splice(index, 1);
              else if (chosen.length < limit) chosen.push(photo);
              const pos = Array.from($("#pick-options").children).indexOf(button);
              draw();
              $("#pick-options").children[pos].focus({ preventScroll: true });
              if (chosen.length === limit)
                $("#pick-status").textContent = "Five selected. Remove a photo to choose another.";
            },
          },
          el("img", { src: photo.url, loading: "lazy", alt: photo.caption }),
          el("span", {}, index < 0 ? "Select" : "Selected " + (index + 1)),
        );
        button.setAttribute("aria-pressed", String(index >= 0));
        return button;
      });
    $("#pick-options").replaceChildren(...buttons);
  }

  async function save() {
    const version = revision;
    const status = $("#pick-status");
    const picks = chosen.map(({ storyId, key }) => ({ storyId, key }));
    $("#pick-controls").inert = true;
    status.textContent = "Saving selection…";
    try {
      const response = await fetch(API + "/api/admin/home-picks", {
        method: "PUT",
        signal: AbortSignal.timeout(30000),
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + adminToken },
        body: JSON.stringify({ picks }),
      });
      const data = await response.json();
      if (version !== revision) return;
      if (!response.ok || !data.success) {
        status.textContent = data.error || "Could not save. Please try again.";
        return;
      }
      saved = [...chosen];
      unavailable = 0;
      $("#pick-controls").hidden = !available.length;
      draw();
      status.textContent =
        data.notified === false ? "Saved. Discord delivery unconfirmed." : "Homepage selection saved.";
      load();
    } catch {
      if (version === revision)
        status.textContent = "Could not confirm the save. Check your connection and retry.";
    } finally {
      if (version === revision) {
        saving = null;
        $("#pick-controls").inert = false;
      }
    }
  }
  return { load, edit, reset, beginRefresh, loadFailed };
})();
