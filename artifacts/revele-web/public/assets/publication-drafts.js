// Apply just this tab's changes to the latest publication. A photograph, its
// description and its crop move together. Distinct pages can change separately.
export function reconcileDraft(previous, draft, latest) {
  const merged = structuredClone(latest);
  const conflicts = [];
  function put(target, key, original, local, remote, label) {
    if (equal(local, original) || equal(local, remote)) return;
    if (!equal(original, remote)) conflicts.push(label);
    if (local === undefined) delete target[key];
    else target[key] = structuredClone(local);
  }
  put(
    merged,
    "deadline",
    previous.deadline,
    draft.deadline,
    latest.deadline,
    "deadline",
  );
  const hidden = new Set(latest.hiddenPages);
  for (const page of previous.hiddenPages)
    if (!draft.hiddenPages.includes(page)) hidden.delete(page);
  for (const page of draft.hiddenPages)
    if (!previous.hiddenPages.includes(page)) hidden.add(page);
  merged.hiddenPages = [...hidden];
  const keys = (a, b) =>
    new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const key of keys(previous.site, draft.site)) {
    const old = previous.site[key],
      mine = draft.site[key],
      live = latest.site[key];
    if (
      ["media", "copy", "blocks", "titles", "descriptions", "links"].includes(
        key,
      )
    ) {
      const target = (merged.site[key] ??= {});
      for (const field of keys(old, mine)) {
        put(
          target,
          field,
          old?.[field],
          mine?.[field],
          live?.[field],
          key + " · " + field,
        );
      }
      if (!Object.keys(target).length) delete merged.site[key];
    } else {
      put(merged.site, key, old, mine, live, key);
    }
  }
  return { merged, conflicts };
}

// PostgreSQL may return JSON object keys in a different order after a save.
function equal(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const fields = Object.keys(a);
  return (
    fields.length === Object.keys(b).length &&
    fields.every((key) => Object.hasOwn(b, key) && equal(a[key], b[key]))
  );
}
