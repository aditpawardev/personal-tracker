// ---------------------------------------------------------------------------
// Shared domain types. Hierarchy is exactly: Section -> Main topic -> Subtopic.
// "Groups" are visual captions only; they are never trackable and hold no data.
// ---------------------------------------------------------------------------

export const APP_ID = "placement-tracker" as const;
export const SCHEMA_VERSION = 1;

export const PRIORITIES = ["high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export type EntrySource = "tick" | "plus";

/** Difficulty tags are only allowed on study entries of DSA subtopics. */
export const DIFFICULTY_SECTION_ID = "dsa";

export const MAX_NAME_LENGTH = 120;
export const MAX_NOTE_LENGTH = 1000;
/** A study date may be at most this far in the future (time-zone slack). */
export const MAX_FUTURE_MS = 24 * 60 * 60 * 1000;
export const BACKUP_REMINDER_DAYS = 14;

// ----------------------------- syllabus (static, in code) -------------------

export interface SyllabusNote {
  text: string;
  placement: "before" | "after";
}
export interface SyllabusSubtopic {
  id: string;
  name: string;
}
export interface SyllabusGroup {
  id: string;
  name: string;
  /** Read-only labels copied from the source document (e.g. "High priority"). */
  sourceLabels: string[];
  notes: SyllabusNote[];
}
export interface SyllabusTopic {
  id: string;
  name: string;
  groupId: string | null;
  /** Read-only labels from the source document (P1/P2/P3 ...). Never editable. */
  sourceLabels: string[];
  notes: SyllabusNote[];
  subtopics: SyllabusSubtopic[];
}
export interface SyllabusSection {
  id: string;
  name: string;
  source: string;
  groups: SyllabusGroup[];
  topics: SyllabusTopic[];
}
export interface Syllabus {
  syllabusVersion: number;
  sections: SyllabusSection[];
}

// ----------------------------- user data (stored in the browser) ------------

export interface ColourStops {
  /** Per-subtopic points at which the bar colour reaches orange / yellow / green. */
  orange: number;
  yellow: number;
  green: number;
}
export interface Settings {
  /** Bar saturation rate k: fill = 1 - exp(-points / k). */
  saturationK: number;
  colourStops: ColourStops;
}

export interface Entry {
  id: string;
  /** Always the id of a subtopic (seeded or custom). */
  nodeId: string;
  /** Whole number >= 1. There is no upper limit. */
  points: number;
  note?: string;
  difficulty?: Difficulty;
  source: EntrySource;
  /** When the study happened. Editable (ISO 8601). */
  studiedAt: string;
  createdAt: string;
  updatedAt: string;
}

/** Edits to a seeded node. The user's own priority lives here, never in the syllabus. */
export interface NodeOverride {
  name?: string;
  priority?: Priority;
  /** Archived: hidden, recoverable, entries and points kept. */
  archivedAt?: string;
  /** Permanently deleted seeded node (tombstone so it does not reappear). */
  deletedAt?: string;
  updatedAt: string;
}

export interface CustomNode {
  id: string;
  kind: "topic" | "subtopic";
  /** Topic: a section id. Subtopic: a topic id (seeded or custom). */
  parentId: string;
  name: string;
  priority?: Priority;
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserData {
  appId: typeof APP_ID;
  schemaVersion: number;
  /** Incremented on every change (used to detect writes from another tab). */
  rev: number;
  createdAt: string;
  updatedAt: string;
  settings: Settings;
  overrides: Record<string, NodeOverride>;
  customNodes: CustomNode[];
  entries: Entry[];
}

export const DEFAULT_SETTINGS: Settings = {
  saturationK: 10,
  colourStops: { orange: 3, yellow: 6, green: 10 },
};
