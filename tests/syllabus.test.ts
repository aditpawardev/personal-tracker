import { describe, expect, it } from "vitest";
import frozen from "../src/data/syllabus.ids.json";
import { syllabus } from "../src/domain/syllabus";

// Expected structure, recorded from the approved syllabus. A change here must be deliberate.
const TOPIC_COUNTS: Record<string, number[]> = {
  aptitude: [32, 28, 25, 14, 11, 13, 13, 8],
  dsa: [14, 20, 15, 16, 11, 10, 9, 14, 15, 15, 12, 20, 11, 11, 12, 22, 23, 18],
  gk: [14, 12, 13, 8],
  "tech-interview": [18, 15, 18, 15, 22, 17, 24, 18, 14, 9, 20, 12, 8, 9, 10, 10, 14, 10],
};
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

function allIds(): string[] {
  const ids: string[] = [];
  for (const s of syllabus.sections) {
    ids.push(s.id, ...s.groups.map((g) => g.id));
    for (const t of s.topics) ids.push(t.id, ...t.subtopics.map((x) => x.id));
  }
  return ids;
}

describe("syllabus totals", () => {
  it("has 4 sections, 48 main topics and 722 subtopics", () => {
    expect(syllabus.sections).toHaveLength(4);
    expect(sum(syllabus.sections.map((s) => s.topics.length))).toBe(48);
    expect(sum(syllabus.sections.flatMap((s) => s.topics.map((t) => t.subtopics.length)))).toBe(722);
  });
  it("has the agreed sections in order", () => {
    expect(syllabus.sections.map((s) => s.id)).toEqual(["aptitude", "dsa", "gk", "tech-interview"]);
    expect(syllabus.sections.map((s) => s.name)).toEqual([
      "Aptitude", "DSA / LeetCode", "General Knowledge & Technical Knowledge", "Technical & Interview Prep",
    ]);
  });
  it("has the exact subtopic count for every main topic", () => {
    for (const s of syllabus.sections) {
      expect(s.topics.map((t) => t.subtopics.length)).toEqual(TOPIC_COUNTS[s.id]);
    }
  });
});

describe("syllabus structure", () => {
  it("keeps exactly three trackable levels; groups are visual only", () => {
    for (const s of syllabus.sections) {
      for (const g of s.groups) expect(Object.keys(g).sort()).toEqual(["id", "name", "notes", "sourceLabels"]);
      for (const t of s.topics) {
        expect(Object.keys(t).sort()).toEqual(["groupId", "id", "name", "notes", "sourceLabels", "subtopics"]);
        for (const st of t.subtopics) expect(Object.keys(st).sort()).toEqual(["id", "name"]);
        if (t.groupId !== null) expect(s.groups.some((g) => g.id === t.groupId)).toBe(true);
      }
    }
    expect(syllabus.sections.flatMap((s) => s.groups)).toHaveLength(3);
    expect(syllabus.sections.filter((s) => s.groups.length > 0).map((s) => s.id)).toEqual(["tech-interview"]);
  });
  it("stores the document's labels read-only and has no editable priority anywhere", () => {
    expect(JSON.stringify(syllabus)).not.toMatch(/"priority"/);
    const dsa = syllabus.sections.find((s) => s.id === "dsa")!;
    expect(dsa.topics.find((t) => t.name === "Arrays")?.sourceLabels).toEqual(["P1 – Essential"]);
    expect(dsa.topics.find((t) => t.name === "Dynamic Programming (DP)")?.sourceLabels).toEqual(["P2 – Important", "Advanced"]);
    expect(dsa.topics.find((t) => t.name === "Advanced Data Structures and Algorithms")?.sourceLabels).toEqual(["P3 – Advanced"]);
  });
  it("keeps the docx wording for names that differ from the brief", () => {
    const names = syllabus.sections.flatMap((s) => s.topics.map((t) => t.name));
    expect(names).toContain("Binary Search Trees (BST)");
    expect(names).toContain("Dynamic Programming (DP)");
    expect(names.some((n) => /^\d+\.\s/.test(n))).toBe(false);
  });
  it("keeps the suspected source typo verbatim, for review", () => {
    const dbms = syllabus.sections.find((s) => s.id === "tech-interview")!.topics.find((t) => t.name.startsWith("DBMS"))!;
    expect(dbms.subtopics.map((s) => s.name)).toContain("Keys (Primary, Foreign, Candidate, Foreign, Composite)");
  });
});

describe("syllabus ids", () => {
  it("are unique", () => {
    const ids = allIds();
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(777);
  });
  it("are frozen: every id ever released still exists (ids may be added, never removed or changed)", () => {
    const current = new Set(allIds());
    const missing = frozen.ids.filter((id) => !current.has(id));
    expect(missing).toEqual([]);
    expect(frozen.count).toBe(frozen.ids.length);
  });
  it("nest under their parents", () => {
    for (const s of syllabus.sections)
      for (const t of s.topics) {
        expect(t.id.startsWith(`${s.id}/`)).toBe(true);
        for (const st of t.subtopics) expect(st.id.startsWith(`${t.id}/`)).toBe(true);
      }
  });
  it("keep duplicate-named subtopics independent", () => {
    const hits = syllabus.sections.flatMap((s) => s.topics.flatMap((t) => t.subtopics.filter((x) => x.name === "Kth Largest Element")));
    expect(hits).toHaveLength(3);
    expect(new Set(hits.map((h) => h.id)).size).toBe(3);
  });
});
