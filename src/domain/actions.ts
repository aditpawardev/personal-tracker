import { isValidIso, toMillis } from "./dates";
import { DomainError } from "./errors";
import { validateSettings } from "./progress";
import { buildTree, type Tree, type TreeNode } from "./tree";
import {
  DIFFICULTIES,
  DIFFICULTY_SECTION_ID,
  MAX_FUTURE_MS,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  PRIORITIES,
  type CustomNode,
  type Difficulty,
  type Entry,
  type EntrySource,
  type NodeOverride,
  type Priority,
  type Settings,
  type Syllabus,
  type UserData,
} from "./types";

// ---------------------------------------------------------------------------
// Every change to the user's data is one of these actions, applied by a pure function.
// Ids and timestamps are passed in, so behaviour is deterministic and testable.
// applyAction never mutates its input and throws DomainError on invalid input.
// ---------------------------------------------------------------------------

export type Action =
  | { type: "ADD_ENTRY"; id: string; nodeId: string; points: number; source: EntrySource; note?: string; difficulty?: Difficulty; studiedAt?: string; now: string }
  | { type: "EDIT_ENTRY"; id: string; patch: { points?: number; note?: string | null; difficulty?: Difficulty | null; studiedAt?: string }; now: string }
  | { type: "DELETE_ENTRY"; id: string; now: string }
  | { type: "SET_PRIORITY"; nodeId: string; priority: Priority | null; now: string }
  | { type: "RENAME_NODE"; nodeId: string; name: string; now: string }
  | { type: "ADD_TOPIC"; id: string; sectionId: string; name: string; now: string }
  | { type: "ADD_SUBTOPIC"; id: string; topicId: string; name: string; now: string }
  | { type: "ARCHIVE_NODE"; nodeId: string; now: string }
  | { type: "RESTORE_NODE"; nodeId: string; now: string }
  | { type: "DELETE_NODE_PERMANENTLY"; nodeId: string; now: string }
  | { type: "RESTORE_SYLLABUS_NODE"; nodeId: string; now: string }
  | { type: "UPDATE_SETTINGS"; settings: Partial<Omit<Settings, "colourStops">> & { colourStops?: Partial<Settings["colourStops"]> }; now: string }
  | { type: "REPLACE_DATA"; data: UserData; now: string };

function bump(data: UserData, now: string): UserData {
  return { ...data, rev: data.rev + 1, updatedAt: now };
}

function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) throw new DomainError("invalid-name", "Name cannot be empty.");
  if (name.length > MAX_NAME_LENGTH) throw new DomainError("invalid-name", `Name is longer than ${MAX_NAME_LENGTH} characters.`);
  return name;
}

function cleanNote(raw: string | null | undefined): string | undefined {
  if (raw == null) return undefined;
  const note = raw.trim();
  if (!note) return undefined;
  if (note.length > MAX_NOTE_LENGTH) throw new DomainError("invalid-note", `Note is longer than ${MAX_NOTE_LENGTH} characters.`);
  return note;
}

function checkPoints(points: number): number {
  if (typeof points !== "number" || !Number.isSafeInteger(points) || points < 1) {
    throw new DomainError("invalid-points", "Points must be a whole number of at least 1.");
  }
  return points;
}

function checkDate(iso: string, now: string): string {
  if (!isValidIso(iso)) throw new DomainError("invalid-date", "Not a valid date and time.");
  if (toMillis(iso) > toMillis(now) + MAX_FUTURE_MS) throw new DomainError("invalid-date", "Study date cannot be in the future.");
  return iso;
}

function checkDifficulty(d: Difficulty | undefined, sectionId: string): Difficulty | undefined {
  if (d === undefined) return undefined;
  if (!DIFFICULTIES.includes(d)) throw new DomainError("invalid-difficulty", "Difficulty must be easy, medium or hard.");
  if (sectionId !== DIFFICULTY_SECTION_ID) throw new DomainError("invalid-difficulty", "Difficulty tags are only for DSA entries.");
  return d;
}

function requireNode(tree: Tree, id: string): TreeNode {
  const n = tree.nodes.get(id);
  if (!n) throw new DomainError("unknown-node", `Unknown topic or subtopic: ${id}`);
  return n;
}

function setOverride(data: UserData, id: string, patch: Partial<NodeOverride>, now: string): Record<string, NodeOverride> {
  return { ...data.overrides, [id]: { ...data.overrides[id], ...patch, updatedAt: now } };
}

function patchCustom(data: UserData, id: string, patch: Partial<CustomNode>, now: string): CustomNode[] {
  return data.customNodes.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: now } : c));
}

/** Remove a key from an optional property without leaving `undefined` behind. */
function without<T extends object, K extends keyof T>(obj: T, key: K): Omit<T, K> {
  const { [key]: _removed, ...rest } = obj;
  void _removed;
  return rest;
}

export function applyAction(syl: Syllabus, data: UserData, action: Action): UserData {
  const now = action.now;
  if (action.type === "REPLACE_DATA") return { ...action.data, rev: data.rev + 1, updatedAt: now };

  if (action.type === "UPDATE_SETTINGS") {
    const merged: Settings = {
      ...data.settings,
      ...action.settings,
      colourStops: { ...data.settings.colourStops, ...action.settings.colourStops },
    };
    const problems = validateSettings(merged);
    if (problems.length) throw new DomainError("invalid-settings", problems.join("; "));
    return bump({ ...data, settings: merged }, now);
  }

  const tree = buildTree(syl, data);

  switch (action.type) {
    case "ADD_ENTRY": {
      const node = requireNode(tree, action.nodeId);
      if (node.kind !== "subtopic") throw new DomainError("not-a-subtopic", "Progress can only be added to a subtopic.");
      if (node.hidden) throw new DomainError("node-archived", "This subtopic is archived. Restore it first.");
      if (data.entries.some((e) => e.id === action.id)) throw new DomainError("duplicate-id", "Entry id already exists.");
      const studiedAt = checkDate(action.studiedAt ?? now, now);
      const entry: Entry = {
        id: action.id,
        nodeId: action.nodeId,
        points: checkPoints(action.points),
        source: action.source,
        studiedAt,
        createdAt: now,
        updatedAt: now,
      };
      const note = cleanNote(action.note);
      if (note !== undefined) entry.note = note;
      const difficulty = checkDifficulty(action.difficulty, node.sectionId);
      if (difficulty !== undefined) entry.difficulty = difficulty;
      return bump({ ...data, entries: [...data.entries, entry] }, now);
    }

    case "EDIT_ENTRY": {
      const existing = data.entries.find((e) => e.id === action.id);
      if (!existing) throw new DomainError("unknown-entry", "Entry not found.");
      const node = tree.nodes.get(existing.nodeId);
      let next: Entry = { ...existing, updatedAt: now };
      const p = action.patch;
      if (p.points !== undefined) next.points = checkPoints(p.points);
      if (p.studiedAt !== undefined) next.studiedAt = checkDate(p.studiedAt, now);
      if (p.note !== undefined) {
        const note = cleanNote(p.note);
        next = note === undefined ? (without(next, "note") as Entry) : { ...next, note };
      }
      if (p.difficulty !== undefined) {
        if (p.difficulty === null) next = without(next, "difficulty") as Entry;
        else {
          if (!node || node.kind !== "subtopic") throw new DomainError("invalid-difficulty", "Cannot tag difficulty on an entry whose subtopic no longer exists.");
          next = { ...next, difficulty: checkDifficulty(p.difficulty, node.sectionId) };
        }
      }
      return bump({ ...data, entries: data.entries.map((e) => (e.id === action.id ? next : e)) }, now);
    }

    case "DELETE_ENTRY": {
      if (!data.entries.some((e) => e.id === action.id)) throw new DomainError("unknown-entry", "Entry not found.");
      return bump({ ...data, entries: data.entries.filter((e) => e.id !== action.id) }, now);
    }

    case "SET_PRIORITY": {
      const node = requireNode(tree, action.nodeId);
      if (node.kind === "section") throw new DomainError("unknown-node", "Sections have no priority.");
      if (action.priority !== null && !PRIORITIES.includes(action.priority)) throw new DomainError("invalid-priority", "Priority must be high, medium or low.");
      if (node.origin === "custom") {
        const c = data.customNodes.find((x) => x.id === action.nodeId)!;
        const next = action.priority === null ? (without(c, "priority") as CustomNode) : { ...c, priority: action.priority };
        return bump({ ...data, customNodes: data.customNodes.map((x) => (x.id === c.id ? { ...next, updatedAt: now } : x)) }, now);
      }
      const cur = data.overrides[action.nodeId] ?? { updatedAt: now };
      const next = action.priority === null ? (without(cur, "priority") as NodeOverride) : { ...cur, priority: action.priority };
      return bump({ ...data, overrides: { ...data.overrides, [action.nodeId]: { ...next, updatedAt: now } } }, now);
    }

    case "RENAME_NODE": {
      const node = requireNode(tree, action.nodeId);
      if (node.kind === "section") throw new DomainError("unknown-node", "Sections cannot be renamed.");
      const name = cleanName(action.name);
      if (node.origin === "custom") return bump({ ...data, customNodes: patchCustom(data, node.id, { name }, now) }, now);
      return bump({ ...data, overrides: setOverride(data, node.id, { name }, now) }, now);
    }

    case "ADD_TOPIC": {
      const sec = tree.nodes.get(action.sectionId);
      if (!sec || sec.kind !== "section") throw new DomainError("invalid-parent", "Main topics are added to a section.");
      if (tree.nodes.has(action.id)) throw new DomainError("duplicate-id", "Id already exists.");
      const node: CustomNode = { id: action.id, kind: "topic", parentId: action.sectionId, name: cleanName(action.name), createdAt: now, updatedAt: now };
      return bump({ ...data, customNodes: [...data.customNodes, node] }, now);
    }

    case "ADD_SUBTOPIC": {
      const topic = tree.nodes.get(action.topicId);
      if (!topic || topic.kind !== "topic") throw new DomainError("invalid-parent", "Subtopics are added to a main topic.");
      if (topic.archived) throw new DomainError("node-archived", "This topic is archived. Restore it first.");
      if (tree.nodes.has(action.id)) throw new DomainError("duplicate-id", "Id already exists.");
      const node: CustomNode = { id: action.id, kind: "subtopic", parentId: action.topicId, name: cleanName(action.name), createdAt: now, updatedAt: now };
      return bump({ ...data, customNodes: [...data.customNodes, node] }, now);
    }

    case "ARCHIVE_NODE": {
      const node = requireNode(tree, action.nodeId);
      if (node.kind === "section") throw new DomainError("unknown-node", "Sections cannot be archived.");
      if (node.origin === "custom") return bump({ ...data, customNodes: patchCustom(data, node.id, { archivedAt: now }, now) }, now);
      return bump({ ...data, overrides: setOverride(data, node.id, { archivedAt: now }, now) }, now);
    }

    case "RESTORE_NODE": {
      const node = requireNode(tree, action.nodeId);
      if (node.kind === "section" || !node.archived) throw new DomainError("not-archived", "This item is not archived.");
      if (node.origin === "custom") {
        return bump({ ...data, customNodes: data.customNodes.map((c) => (c.id === node.id ? { ...(without(c, "archivedAt") as CustomNode), updatedAt: now } : c)) }, now);
      }
      const cur = data.overrides[node.id]!;
      return bump({ ...data, overrides: { ...data.overrides, [node.id]: { ...(without(cur, "archivedAt") as NodeOverride), updatedAt: now } } }, now);
    }

    case "DELETE_NODE_PERMANENTLY": {
      const node = requireNode(tree, action.nodeId);
      if (node.kind === "section") throw new DomainError("unknown-node", "Sections cannot be deleted.");
      if (!node.archived) throw new DomainError("not-archived", "Archive it first; only archived items can be deleted permanently.");
      const doomed = new Set<string>([node.id]);
      if (node.kind === "topic") for (const l of node.subtopics) doomed.add(l.id);
      const entries = data.entries.filter((e) => !doomed.has(e.nodeId));
      const customNodes = data.customNodes.filter((c) => !doomed.has(c.id));
      const overrides: Record<string, NodeOverride> = {};
      for (const [id, ov] of Object.entries(data.overrides)) if (!doomed.has(id)) overrides[id] = ov;
      if (node.origin === "seed") overrides[node.id] = { deletedAt: now, updatedAt: now };
      return bump({ ...data, entries, customNodes, overrides }, now);
    }

    case "RESTORE_SYLLABUS_NODE": {
      const ov = data.overrides[action.nodeId];
      if (!ov?.deletedAt) throw new DomainError("not-deleted", "This syllabus item has not been deleted.");
      const overrides = { ...data.overrides };
      delete overrides[action.nodeId];
      return bump({ ...data, overrides }, now);
    }
  }
}
