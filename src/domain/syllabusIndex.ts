import type { Syllabus } from "./types";

export interface SyllabusIndex {
  sections: Map<string, { id: string }>;
  topics: Map<string, { id: string; sectionId: string }>;
  subtopics: Map<string, { id: string; topicId: string; sectionId: string }>;
  groups: Map<string, { id: string; sectionId: string }>;
  allIds: Set<string>;
}

const cache = new WeakMap<Syllabus, SyllabusIndex>();

export function buildSyllabusIndex(syl: Syllabus): SyllabusIndex {
  const hit = cache.get(syl);
  if (hit) return hit;
  const idx: SyllabusIndex = { sections: new Map(), topics: new Map(), subtopics: new Map(), groups: new Map(), allIds: new Set() };
  for (const s of syl.sections) {
    idx.sections.set(s.id, { id: s.id });
    idx.allIds.add(s.id);
    for (const g of s.groups) {
      idx.groups.set(g.id, { id: g.id, sectionId: s.id });
      idx.allIds.add(g.id);
    }
    for (const t of s.topics) {
      idx.topics.set(t.id, { id: t.id, sectionId: s.id });
      idx.allIds.add(t.id);
      for (const st of t.subtopics) {
        idx.subtopics.set(st.id, { id: st.id, topicId: t.id, sectionId: s.id });
        idx.allIds.add(st.id);
      }
    }
  }
  cache.set(syl, idx);
  return idx;
}
