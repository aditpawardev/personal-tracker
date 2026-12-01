import { buildSyllabusIndex } from "./syllabusIndex";
import { DIFFICULTY_SECTION_ID, type Syllabus, type UserData } from "./types";

export interface SemanticReport {
  /** Problems that make the data unsafe to load. */
  errors: string[];
  /** Things worth telling the user about; the data is still kept as-is. */
  warnings: string[];
}

/**
 * Checks that go beyond field shapes: unique ids, valid parents, entries that point at
 * real subtopics, difficulty only on DSA. Orphans are warned about, never dropped.
 */
export function validateSemantics(syl: Syllabus, data: UserData): SemanticReport {
  const idx = buildSyllabusIndex(syl);
  const errors: string[] = [];
  const warnings: string[] = [];

  const entryIds = new Set<string>();
  for (const e of data.entries) {
    if (entryIds.has(e.id)) errors.push(`duplicate entry id: ${e.id}`);
    entryIds.add(e.id);
  }

  const customById = new Map<string, UserData["customNodes"][number]>();
  for (const c of data.customNodes) {
    if (customById.has(c.id)) errors.push(`duplicate custom node id: ${c.id}`);
    if (idx.allIds.has(c.id)) errors.push(`custom node id collides with a syllabus id: ${c.id}`);
    customById.set(c.id, c);
  }

  const topicSection = new Map<string, string>();
  for (const [tid, t] of idx.topics) topicSection.set(tid, t.sectionId);
  for (const c of data.customNodes) {
    if (c.kind === "topic") {
      if (!idx.sections.has(c.parentId)) errors.push(`custom topic "${c.name}" has unknown section: ${c.parentId}`);
      else topicSection.set(c.id, c.parentId);
    }
  }
  for (const c of data.customNodes) {
    if (c.kind === "subtopic") {
      if (!topicSection.has(c.parentId)) errors.push(`custom subtopic "${c.name}" has unknown parent topic: ${c.parentId}`);
      else if (data.overrides[c.parentId]?.deletedAt) errors.push(`custom subtopic "${c.name}" belongs to a deleted topic`);
    }
  }

  const leafSection = new Map<string, string>();
  for (const [sid, s] of idx.subtopics) leafSection.set(sid, s.sectionId);
  for (const c of data.customNodes) {
    if (c.kind === "subtopic" && topicSection.has(c.parentId)) leafSection.set(c.id, topicSection.get(c.parentId)!);
  }

  for (const key of Object.keys(data.overrides)) {
    if (!idx.allIds.has(key) && !customById.has(key)) {
      warnings.push(`edits for an item that no longer exists in the syllabus were kept: ${key}`);
    }
  }

  let orphans = 0;
  for (const e of data.entries) {
    const section = leafSection.get(e.nodeId);
    if (section === undefined) {
      if (idx.topics.has(e.nodeId) || idx.sections.has(e.nodeId) || customById.get(e.nodeId)?.kind === "topic") {
        errors.push(`entry ${e.id} points at a topic or section instead of a subtopic`);
      } else {
        orphans += 1;
      }
      continue;
    }
    if (e.difficulty !== undefined && section !== DIFFICULTY_SECTION_ID) {
      errors.push(`entry ${e.id} has a difficulty tag but is not a DSA entry`);
    }
  }
  if (orphans > 0) {
    warnings.push(`${orphans} entr${orphans === 1 ? "y points" : "ies point"} at subtopics that no longer exist; they were kept and will be listed for review`);
  }
  return { errors, warnings };
}
