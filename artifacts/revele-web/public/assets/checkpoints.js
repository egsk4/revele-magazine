// Only encrypted drafts are persistent. A signed-in account must unlock its own
// key, and temporary file keys carry no read or write credentials.
const checkpoints = (() => {
  const text = ["name", "email", "insta", "title", "story", "credits"];
  const enc = new TextEncoder();
  let active = null,
    version = 0;
  const note = (value) =>
    (document.getElementById("draft-state").textContent = value);
  function release() {
    version++;
    active = null;
    note("");
  }
  async function start(owner, request) {
    if (active?.owner === owner && membersDraftValid()) return;
    release();
    const serial = version;
    try {
      const { key } = await request("draftKey", { username: owner });
      const secret = await crypto.subtle.importKey(
        "jwk",
        { kty: "oct", alg: "A256GCM", k: key, ext: false },
        { name: "AES-GCM" },
        false,
        ["encrypt", "decrypt"],
      );
      const digest = await crypto.subtle.digest("SHA-256", enc.encode(key));
      const slot =
        "rv-draft-v1-" +
        Array.from(new Uint8Array(digest).slice(0, 16)).join("-");
      const snapshot = localStorage.getItem(slot);
      const state = {
        secret,
        slot,
        owner,
        snapshot,
        serial,
        intent: crypto.randomUUID(),
        seq: 0,
        pending: false,
        files: new WeakMap(),
      };
      let restored = null;
      if (snapshot) {
        const { iv, data } = JSON.parse(snapshot);
        const bytes = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: new Uint8Array(iv) },
          secret,
          new Uint8Array(data),
        );
        restored = JSON.parse(new TextDecoder().decode(bytes));
        if (restored.v !== 1) throw Error();
        state.intent = restored.intent;
        state.pending = restored.pending;
        if (state.pending) {
          const receipt = await request("receipt", { intent: state.intent });
          if (receipt.id) {
            if (serial !== version) return;
            if (localStorage.getItem(slot) !== snapshot) throw Error();
            localStorage.removeItem(slot);
            state.snapshot = null;
            state.intent = crypto.randomUUID();
            state.pending = false;
            restored = null;
            note("Your previous submission was received. It’s in My account.");
          }
        }
      }
      if (serial !== version) return;
      active = state;
      if (restored) {
        for (const name of text)
          document.getElementById("f-" + name).value =
            restored.text[name] || "";
        const retained = restored.files.filter(
          (f) => f.key && f.until > Date.now(),
        );
        for (const f of retained) state.files.set(f, f);
        if (!picked.length) add(retained);
        document.getElementById("agree").checked = false;
        const missing = restored.files.length - retained.length;
        note(
          "Draft restored on this device. Review your details and consent." +
            (missing
              ? " Select " + missing + " remaining or expired photos again."
              : ""),
        );
      } else if (!document.getElementById("draft-state").textContent)
        note(
          "Draft text is saved encrypted on this device. Photos are kept after upload for up to 24 hours.",
        );
    } catch {
      if (serial === version)
        note(
          "Cannot unlock local drafts. Check storage and connection, then reload before submitting.",
        );
    }
  }
  function membersDraftValid() {
    try {
      return localStorage.getItem(active.slot) === active.snapshot;
    } catch {
      return false;
    }
  }
  async function save() {
    const s = active;
    if (!s) return false;
    const seq = ++s.seq;
    try {
      const payload = {
        v: 1,
        intent: s.intent,
        pending: s.pending,
        text: Object.fromEntries(
          text.map((name) => [
            name,
            document.getElementById("f-" + name).value,
          ]),
        ),
        files: picked.map((f) => ({
          name: f.name,
          size: f.size,
          type: f.type,
          key: s.files.get(f)?.key,
          until: s.files.get(f)?.until,
        })),
      };
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv },
          s.secret,
          enc.encode(JSON.stringify(payload)),
        ),
      );
      if (active !== s || seq !== s.seq) return false;
      if (!membersDraftValid()) {
        note("Another tab changed this draft. Reload to see its version.");
        return false;
      }
      const next = JSON.stringify({
        iv: Array.from(iv),
        data: Array.from(data),
      });
      localStorage.setItem(s.slot, next);
      s.snapshot = next;
      note(
        "Draft saved on this device · " +
          payload.files.filter((f) => f.key && f.until > Date.now()).length +
          " photos uploaded",
      );
      return true;
    } catch {
      if (s === active)
        note(
          "Draft not saved. Free space or enable site storage, then try again.",
        );
      return false;
    }
  }
  function complete(s) {
    if (s !== active) return false;
    if (membersDraftValid())
      try {
        localStorage.removeItem(s.slot);
      } catch {}
    s.snapshot = null;
    s.intent = crypto.randomUUID();
    s.pending = false;
    s.files = new WeakMap();
    s.seq++;
    note("");
    return true;
  }
  document.addEventListener("input", (e) => {
    if (active && e.target.closest("#sf") && !e.target.closest("#sf").inert)
      void save();
  });
  return {
    start,
    release,
    save,
    complete,
    get current() {
      return active;
    },
  };
})();

// Best effort privacy during OS transitions. Safari controls snapshot timing.
function concealPrivate() {
  document.documentElement.classList.add("rv-away");
}
function updatePrivate() {
  if (document.hidden) concealPrivate();
  else
    requestAnimationFrame(() => {
      if (!document.hidden)
        document.documentElement.classList.remove("rv-away");
    });
}
window.addEventListener("pagehide", concealPrivate);
window.addEventListener("pageshow", updatePrivate);
document.addEventListener("visibilitychange", updatePrivate);
