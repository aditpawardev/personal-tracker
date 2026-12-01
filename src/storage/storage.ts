import { daysBetween } from "../domain/dates";
import { migrateToCurrent } from "../domain/migrations";
import { formatZodIssues, userDataSchema } from "../domain/schema";
import { createEmptyUserData } from "../domain/userData";
import { validateSemantics } from "../domain/validate";
import { BACKUP_REMINDER_DAYS, SCHEMA_VERSION, type Syllabus, type UserData } from "../domain/types";
import { PERSISTENCE_NOTE } from "../messages";

// ---------------------------------------------------------------------------
// localStorage behind a small adapter. Failures are RETURNED (never swallowed) so the UI
// can show them. Nothing here ever overwrites data it could not read.
// ---------------------------------------------------------------------------

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const KEYS = {
  data: "placementTracker:data",
  snapshots: "placementTracker:snapshots",
  meta: "placementTracker:meta",
  ui: "placementTracker:ui",
  corrupt: "placementTracker:corrupt",
} as const;

export const MAX_SNAPSHOTS = 3;
const REMINDER_SNOOZE_DAYS = 7;

export type SaveFailureKind = "quota" | "unavailable" | "verify-failed" | "unknown";
export type SaveResult = { ok: true; bytes: number } | { ok: false; kind: SaveFailureKind; message: string };

function classify(err: unknown): SaveFailureKind {
  const e = err as { name?: string; code?: number } | null;
  if (e?.name === "QuotaExceededError" || e?.name === "NS_ERROR_DOM_QUOTA_REACHED" || e?.code === 22 || e?.code === 1014) return "quota";
  if (e?.name === "SecurityError") return "unavailable";
  return "unknown";
}

/** Write a value and read it back. A write that does not read back is a failure, not a success. */
export function safeWrite(store: StorageLike, key: string, value: string): SaveResult {
  try {
    store.setItem(key, value);
    if (store.getItem(key) !== value) {
      return { ok: false, kind: "verify-failed", message: "The browser accepted the write but the data could not be read back." };
    }
    return { ok: true, bytes: new TextEncoder().encode(value).length };
  } catch (err) {
    const kind = classify(err);
    const message =
      kind === "quota"
        ? "Browser storage is full."
        : kind === "unavailable"
          ? "Browser storage is not available (private browsing or blocked by settings)."
          : `Saving failed: ${(err as Error)?.message ?? "unknown error"}`;
    return { ok: false, kind, message };
  }
}

export function saveData(store: StorageLike, data: UserData): SaveResult {
  return safeWrite(store, KEYS.data, JSON.stringify(data));
}

export type LoadResult =
  | { status: "empty" }
  | { status: "ok"; data: UserData; warnings: string[] }
  | { status: "corrupt"; raw: string; errors: string[] }
  | { status: "newer-schema"; foundVersion: number }
  | { status: "unavailable"; message: string };

/**
 * Read and validate saved data. On "corrupt" the raw text stays untouched in storage so the
 * user can export or recover it; the app must not overwrite it without asking.
 */
export function loadData(store: StorageLike, syl: Syllabus): LoadResult {
  let raw: string | null;
  try {
    raw = store.getItem(KEYS.data);
  } catch (err) {
    return { status: "unavailable", message: (err as Error)?.message ?? "Browser storage is not available." };
  }
  if (raw === null) return { status: "empty" };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { status: "corrupt", raw, errors: ["Saved data is not valid JSON."] };
  }
  const version = (json as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { status: "corrupt", raw, errors: ["Saved data has no valid schema version."] };
  }
  const migrated = migrateToCurrent(json, version);
  if (!migrated.ok) {
    return migrated.reason === "newer"
      ? { status: "newer-schema", foundVersion: migrated.from }
      : { status: "corrupt", raw, errors: [`No upgrade path from data format ${migrated.from}.`] };
  }
  const parsed = userDataSchema.safeParse(migrated.data);
  if (!parsed.success) return { status: "corrupt", raw, errors: formatZodIssues(parsed.error) };
  const data = parsed.data as UserData;
  const report = validateSemantics(syl, data);
  if (report.errors.length) return { status: "corrupt", raw, errors: report.errors.slice(0, 20) };
  return { status: "ok", data: { ...data, schemaVersion: SCHEMA_VERSION }, warnings: report.warnings };
}

/** First run: create and save empty data. Returns the save result so a failure is visible. */
export function initialiseEmpty(store: StorageLike, now: string): { data: UserData; save: SaveResult } {
  const data = createEmptyUserData(now);
  return { data, save: saveData(store, data) };
}

// ----------------------------- safety snapshots -----------------------------

export interface Snapshot {
  takenAt: string;
  reason: string;
  data: UserData;
}

export function listSnapshots(store: StorageLike): Snapshot[] {
  try {
    const raw = store.getItem(KEYS.snapshots);
    if (!raw) return [];
    const arr = JSON.parse(raw) as Snapshot[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

/** Keep the newest MAX_SNAPSHOTS. Called before imports, migrations and permanent deletions. */
export function takeSnapshot(store: StorageLike, data: UserData, reason: string, now: string): SaveResult {
  const next = [{ takenAt: now, reason, data }, ...listSnapshots(store)].slice(0, MAX_SNAPSHOTS);
  return safeWrite(store, KEYS.snapshots, JSON.stringify(next));
}

// ----------------------------- backup bookkeeping ---------------------------

export interface AppMeta {
  lastBackupAt?: string;
  reminderDismissedAt?: string;
}

export function loadMeta(store: StorageLike): AppMeta {
  try {
    const raw = store.getItem(KEYS.meta);
    return raw ? (JSON.parse(raw) as AppMeta) : {};
  } catch {
    return {};
  }
}

export function saveMeta(store: StorageLike, meta: AppMeta): SaveResult {
  return safeWrite(store, KEYS.meta, JSON.stringify(meta));
}

export interface BackupStatus {
  /** Date of the last export from this browser, or null if there never was one. */
  lastBackupAt: string | null;
  daysSince: number | null;
  /** Show the gentle reminder: there is data, and no backup for 14+ days. */
  showReminder: boolean;
}

export function backupStatus(meta: AppMeta, data: UserData, now: string): BackupStatus {
  const lastBackupAt = meta.lastBackupAt ?? null;
  const reference = lastBackupAt ?? data.createdAt;
  const daysSince = lastBackupAt ? Math.floor(daysBetween(lastBackupAt, now)) : null;
  const stale = daysBetween(reference, now) >= BACKUP_REMINDER_DAYS;
  const snoozed = meta.reminderDismissedAt ? daysBetween(meta.reminderDismissedAt, now) < REMINDER_SNOOZE_DAYS : false;
  return { lastBackupAt, daysSince, showReminder: data.entries.length > 0 && stale && !snoozed };
}

// ----------------------------- reset ----------------------------------------

/** Erase everything this app stores, including snapshots. The caller has confirmed. */
export function eraseEverything(store: StorageLike): void {
  for (const key of Object.values(KEYS)) store.removeItem(key);
}

// ----------------------------- persistence request --------------------------

export interface PersistenceResult {
  supported: boolean;
  /** Whether the browser says storage is marked persistent; null when unknown. */
  persisted: boolean | null;
  /** Always shown with the result: persistence is a request, not a promise. */
  note: string;
}

interface StorageManagerLike {
  persist?: () => Promise<boolean>;
  persisted?: () => Promise<boolean>;
}

/** Ask the browser to treat storage as persistent. A "yes" lowers eviction risk; it guarantees nothing. */
export async function requestPersistence(manager?: StorageManagerLike): Promise<PersistenceResult> {
  if (!manager?.persist) return { supported: false, persisted: null, note: PERSISTENCE_NOTE };
  try {
    const already = manager.persisted ? await manager.persisted() : false;
    const persisted = already || (await manager.persist());
    return { supported: true, persisted, note: PERSISTENCE_NOTE };
  } catch {
    return { supported: true, persisted: null, note: PERSISTENCE_NOTE };
  }
}

// ----------------------------- helpers for the app shell --------------------

export type SaveFailure = Extract<SaveResult, { ok: false }>;

/** In-memory stand-in used only when the user chooses to continue without browser storage. */
export function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

/** The browser's localStorage, or a stand-in whose reads throw (so the app reports it instead of crashing). */
export function getBrowserStorage(): StorageLike {
  try {
    const s = window.localStorage;
    s.getItem(KEYS.data);
    return s;
  } catch (err) {
    const fail = () => {
      throw err instanceof Error ? err : new Error("Browser storage is not available.");
    };
    return { getItem: fail, setItem: fail, removeItem: fail };
  }
}
