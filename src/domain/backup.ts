import { laterIso, toMillis } from "./dates";
import { DomainError } from "./errors";
import { migrateToCurrent, type MigrationMap, MIGRATIONS } from "./migrations";
import { BACKUP_FORMAT, backupEnvelopeSchema, formatZodIssues, userDataSchema } from "./schema";
import { validateSemantics } from "./validate";
import { APP_ID, SCHEMA_VERSION, type CustomNode, type Entry, type NodeOverride, type Syllabus, type UserData } from "./types";

export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  appId: typeof APP_ID;
  schemaVersion: number;
  exportedAt: string;
  syllabusVersion: number;
  data: UserData;
}

export function createBackup(syl: Syllabus, data: UserData, now: string): BackupFile {
  return {
    format: BACKUP_FORMAT,
    appId: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now,
    syllabusVersion: syl.syllabusVersion,
    data,
  };
}

export function backupFileName(nowIso: string): string {
  const d = new Date(nowIso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `placement-tracker-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}

export interface DataSummary {
  entries: number;
  points: number;
  customTopics: number;
  customSubtopics: number;
  archivedItems: number;
  firstStudiedAt: string | null;
  lastStudiedAt: string | null;
}

export function summarize(data: UserData): DataSummary {
  let points = 0;
  let first: string | null = null;
  let last: string | null = null;
  for (const e of data.entries) {
    points += e.points;
    last = laterIso(last, e.studiedAt);
    if (first === null || toMillis(e.studiedAt) < toMillis(first)) first = e.studiedAt;
  }
  return {
    entries: data.entries.length,
    points,
    customTopics: data.customNodes.filter((c) => c.kind === "topic").length,
    customSubtopics: data.customNodes.filter((c) => c.kind === "subtopic").length,
    archivedItems:
      data.customNodes.filter((c) => c.archivedAt).length + Object.values(data.overrides).filter((o) => o.archivedAt).length,
    firstStudiedAt: first,
    lastStudiedAt: last,
  };
}

export type ParseResult =
  | { ok: true; data: UserData; summary: DataSummary; warnings: string[]; migratedFrom: number | null }
  | { ok: false; errors: string[] };

/** Validate a backup file's text. Nothing is applied here; the caller shows a preview first. */
export function parseBackup(text: string, syl: Syllabus, migrations: MigrationMap = MIGRATIONS): ParseResult {
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) {
    return { ok: false, errors: [`File is larger than ${MAX_BACKUP_BYTES / 1024 / 1024} MB, which is far more than this app ever writes.`] };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["This file is not valid JSON."] };
  }
  const env = backupEnvelopeSchema.safeParse(json);
  if (!env.success) {
    return { ok: false, errors: ["This is not a Placement Tracker backup.", ...formatZodIssues(env.error, 5)] };
  }
  const migrated = migrateToCurrent(env.data.data, env.data.schemaVersion, migrations);
  if (!migrated.ok) {
    return {
      ok: false,
      errors: [
        migrated.reason === "newer"
          ? `This backup was made by a newer version of the app (data format ${migrated.from}; this version understands up to ${SCHEMA_VERSION}). Update the app first.`
          : `No upgrade path from data format ${migrated.from}.`,
      ],
    };
  }
  const parsed = userDataSchema.safeParse(migrated.data);
  if (!parsed.success) return { ok: false, errors: formatZodIssues(parsed.error) };
  const data = parsed.data as UserData;
  const report = validateSemantics(syl, data);
  if (report.errors.length) return { ok: false, errors: report.errors.slice(0, 20) };
  return {
    ok: true,
    data,
    summary: summarize(data),
    warnings: report.warnings,
    migratedFrom: migrated.from === migrated.to ? null : migrated.from,
  };
}

// ---------------------------------------------------------------------------

export type ImportMode = "replace" | "merge";

export interface ImportImpact {
  /** Entries in the current data that the import would remove (replace only). */
  entriesLost: number;
  pointsLost: number;
  customNodesLost: number;
  /** True when the user must be offered "export a backup first". */
  destructive: boolean;
}

export function importImpact(current: UserData, incoming: UserData, mode: ImportMode): ImportImpact {
  if (mode === "merge") return { entriesLost: 0, pointsLost: 0, customNodesLost: 0, destructive: false };
  const keep = new Set(incoming.entries.map((e) => e.id));
  const lost = current.entries.filter((e) => !keep.has(e.id));
  const keepNodes = new Set(incoming.customNodes.map((c) => c.id));
  const customNodesLost = current.customNodes.filter((c) => !keepNodes.has(c.id)).length;
  const pointsLost = lost.reduce((n, e) => n + e.points, 0);
  return { entriesLost: lost.length, pointsLost, customNodesLost, destructive: lost.length > 0 || customNodesLost > 0 || current.entries.length > 0 };
}

export interface MergeSummary {
  entriesAdded: number;
  entriesUpdated: number;
  customNodesAdded: number;
  customNodesUpdated: number;
  overridesUpdated: number;
  warnings: string[];
}

export interface ImportOutcome {
  data: UserData;
  merge: MergeSummary | null;
}

const newer = (a: { updatedAt: string }, b: { updatedAt: string }) => toMillis(a.updatedAt) > toMillis(b.updatedAt);

/**
 * Replace: the backup becomes the data (the caller has already offered an export first).
 * Merge: union of both. Merge never deletes anything; the later edit wins per item; current
 * settings are kept. An item deleted on one device can therefore reappear after a merge.
 */
export function applyImport(syl: Syllabus, current: UserData, incoming: UserData, mode: ImportMode, now: string): ImportOutcome {
  if (mode === "replace") {
    return { data: { ...incoming, schemaVersion: SCHEMA_VERSION, rev: current.rev + 1, updatedAt: now }, merge: null };
  }

  const summary: MergeSummary = { entriesAdded: 0, entriesUpdated: 0, customNodesAdded: 0, customNodesUpdated: 0, overridesUpdated: 0, warnings: [] };

  const entries = new Map<string, Entry>(current.entries.map((e) => [e.id, e]));
  for (const e of incoming.entries) {
    const have = entries.get(e.id);
    if (!have) {
      entries.set(e.id, e);
      summary.entriesAdded += 1;
    } else if (newer(e, have)) {
      entries.set(e.id, e);
      summary.entriesUpdated += 1;
    }
  }

  const nodes = new Map<string, CustomNode>(current.customNodes.map((c) => [c.id, c]));
  for (const c of incoming.customNodes) {
    const have = nodes.get(c.id);
    if (!have) {
      nodes.set(c.id, c);
      summary.customNodesAdded += 1;
    } else if (newer(c, have)) {
      nodes.set(c.id, c);
      summary.customNodesUpdated += 1;
    }
  }

  const overrides: Record<string, NodeOverride> = { ...current.overrides };
  for (const [id, ov] of Object.entries(incoming.overrides)) {
    const have = overrides[id];
    if (!have || newer(ov, have)) {
      overrides[id] = ov;
      summary.overridesUpdated += 1;
    }
  }

  // Data beats deletion: a tombstoned syllabus item that still has entries is revived.
  const entryList = [...entries.values()];
  for (const [id, ov] of Object.entries(overrides)) {
    if (!ov.deletedAt) continue;
    if (entryList.some((e) => e.nodeId === id || e.nodeId.startsWith(`${id}/`))) {
      const { deletedAt: _d, ...rest } = ov;
      void _d;
      overrides[id] = { ...rest, updatedAt: now };
      summary.warnings.push(`"${id}" was deleted on one device but has study entries on another; it was kept.`);
    }
  }

  const merged: UserData = {
    ...current,
    createdAt: toMillis(incoming.createdAt) < toMillis(current.createdAt) ? incoming.createdAt : current.createdAt,
    rev: current.rev + 1,
    updatedAt: now,
    overrides,
    customNodes: [...nodes.values()],
    entries: entryList,
  };
  const report = validateSemantics(syl, merged);
  if (report.errors.length) throw new DomainError("merge-invalid", `Merging would produce inconsistent data: ${report.errors[0]}`);
  summary.warnings.push(...report.warnings);
  return { data: merged, merge: summary };
}
