import { SCHEMA_VERSION } from "./types";

/**
 * Data migrations. migrations[n] upgrades a stored document from schema version n to n+1.
 * Rules: never delete user data in a migration; always add a test with a fixture of the old shape.
 * (Version 1 is the first release, so there are no migrations yet.)
 */
export type MigrationMap = Record<number, (data: unknown) => unknown>;

export const MIGRATIONS: MigrationMap = {};

export type MigrationResult =
  | { ok: true; data: unknown; from: number; to: number }
  | { ok: false; reason: "newer" | "missing-migration"; from: number };

export function migrateToCurrent(
  data: unknown,
  fromVersion: number,
  migrations: MigrationMap = MIGRATIONS,
  target: number = SCHEMA_VERSION,
): MigrationResult {
  if (fromVersion > target) return { ok: false, reason: "newer", from: fromVersion };
  let current = data;
  for (let v = fromVersion; v < target; v++) {
    const step = migrations[v];
    if (!step) return { ok: false, reason: "missing-migration", from: v };
    current = step(current);
  }
  return { ok: true, data: current, from: fromVersion, to: target };
}
