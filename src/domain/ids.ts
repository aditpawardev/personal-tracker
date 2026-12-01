/** Random id with a type prefix, e.g. "e_3f2a...". Injected into actions so tests stay deterministic. */
export function newId(prefix: "e" | "c"): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  const rand =
    g.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${rand}`;
}
