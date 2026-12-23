// Homepage photos are selected by story ID and storage key, never by a temporary URL.
window.homePicks = (() => {
  const limit = 5;
  let available = [],
    chosen = [],
    saved = [];
  let loading = 0,
    revision = 0,
    saving = false;

  async function load() {
    const version = ++loading;
    const section = $("#home-selection");
    try {
      const response = await fetch(API + "/api/home-picks", { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw Error();
      const { photos } = await response.json();
      if (loading !== version) return;
      const cards = photos.slice(0, limit).map((photo) => {
        const source = el("img", {
          src: photo.url,
          alt: photo.series + " by " + photo.photographer,
          loading: "lazy",
        });
        const card = el(
          "a",
          { href: "/featured/" + encodeURIComponent(photo.storyId) },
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
    saving = false;
    $("#pick-controls").hidden = true;
    $("#pick-controls").inert = false;
    for (const id of ["pick-options", "pick-order", "pick-total", "pick-story", "pick-status"]) {
      $("#" + id).replaceChildren();
    }
  }

  function edit(stories, refs) {
    if (!Array.isArray(refs)) {
      $("#pick-status").textContent = "The photo picker needs the updated magazine API.";
      return;
    }
    const select = $("#pick-story");
    for (const story of stories) {
      if (story.status !== "published" || !story.photographer?.trim() || !story.series?.trim()) continue;
      // Browsers cannot reliably render TIFF originals.
      const images = (story.imageUrls || []).filter((photo) => photo.url && !/\.tiff?$/i.test(photo.key));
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
    saved = refs
      .map((ref) => available.find((photo) => photo.storyId === ref.storyId && photo.key === ref.key))
      .filter(Boolean);
    chosen = [...saved];
    if (!available.length) {
      $("#pick-status").textContent = "Publish a credited series with JPG, PNG or WebP photographs to begin.";
      return;
    }
    $("#pick-controls").hidden = false;
    select.onchange = draw;
    $("#restore-picks").onclick = () => {
      chosen = [...saved];
      draw();
    };
    $("#save-picks").onclick = save;
    draw();
  }

  function draw() {
    $("#pick-status").textContent = "";
    $("#pick-total").textContent = chosen.length + " / " + limit;
    const same = chosen.length === saved.length && chosen.every((p, i) => p === saved[i]);
    $("#restore-picks").disabled = $("#save-picks").disabled = same;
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
    if (!adminToken || saving) return;
    const version = revision;
    const status = $("#pick-status");
    const picks = chosen.map(({ storyId, key }) => ({ storyId, key }));
    saving = true;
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
      draw();
      status.textContent =
        data.notified === false ? "Saved. Discord delivery unconfirmed." : "Homepage selection saved.";
      load();
    } catch {
      if (version === revision)
        status.textContent = "Could not confirm the save. Check your connection and retry.";
    } finally {
      if (version === revision) {
        saving = false;
        $("#pick-controls").inert = false;
      }
    }
  }
  return { load, edit, reset };
})();
