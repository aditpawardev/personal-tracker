const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Strict ISO 8601 date-time with an explicit offset and a REAL calendar date.
 * (Date.parse alone is not enough: some engines roll "2026-02-30" over into March.)
 */
export function isValidIso(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_RE.test(value)) return false;
  const y = Number(value.slice(0, 4));
  const mo = Number(value.slice(5, 7));
  const d = Number(value.slice(8, 10));
  const h = Number(value.slice(11, 13));
  const mi = Number(value.slice(14, 16));
  const s = Number(value.slice(17, 19));
  if (h > 23 || mi > 59 || s > 59) return false;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return false;
  const offset = /([+-])(\d{2}):(\d{2})$/.exec(value);
  if (offset && (Number(offset[2]) > 23 || Number(offset[3]) > 59)) return false;
  return !Number.isNaN(Date.parse(value));
}

export function toMillis(iso: string): number {
  return Date.parse(iso);
}

/** Later of two ISO strings (compared as instants, not as text). Undefined-safe. */
export function laterIso(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return toMillis(b) > toMillis(a) ? b : a;
}

export function daysBetween(fromIso: string, toIso: string): number {
  return (toMillis(toIso) - toMillis(fromIso)) / 86_400_000;
}
