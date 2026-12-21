// One CSV cell. A leading = + - @ (or tab/CR) would be run as a formula by Excel/Sheets,
// and submitter-typed fields reach the export, so neutralise it with a leading apostrophe.
export function csvCell(val: unknown): string {
  let s = val === null || val === undefined ? "" : String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
