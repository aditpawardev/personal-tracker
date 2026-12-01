import { describe, expect, it } from "vitest";
import { applyAction } from "./actions";
import { fillFor } from "./progress";
import { buildTree, dataLossSummary, entriesEarned, pointsEarned } from "./tree";
import type { Entry, UserData } from "./types";
import { emptyData, FIXTURE, NOW } from "../../tests/fixtures";

function entry(id: string, nodeId: string, points: number, studiedAt = NOW): Entry {
  return { id, nodeId, points, source: "plus", studiedAt, createdAt: studiedAt, updatedAt: studiedAt };
}
function withEntries(entries: Entry[]): UserData {
  return { ...emptyData(), entries };
}

describe("buildTree: empty data", () => {
  const tree = buildTree(FIXTURE, emptyData());
  it("has the syllabus structure and zeroed stats, with no fake progress", () => {
    expect(tree.sections.map((s) => s.id)).toEqual(["aptitude", "dsa"]);
    expect(tree.overall.points).toBe(0);
    expect(tree.overall.entries).toBe(0);
    expect(tree.overall.touched).toBe(0);
    expect(tree.overall.subtopicCount).toBe(7);
    expect(tree.overall.meanFill).toBe(0);
    expect(tree.overall.lastStudiedAt).toBeNull();
  });
});

describe("buildTree: cumulative points", () => {
  it("adds the user's Logarithms example to 7 points over 4 entries", () => {
    const id = "aptitude/quant/log";
    const tree = buildTree(FIXTURE, withEntries([entry("1", id, 1), entry("2", id, 2), entry("3", id, 1), entry("4", id, 3)]));
    const leaf = tree.nodes.get(id);
    expect(leaf?.kind).toBe("subtopic");
    if (leaf?.kind !== "subtopic") return;
    expect(leaf.points).toBe(7);
    expect(leaf.entryCount).toBe(4);
    expect(leaf.fill).toBeCloseTo(fillFor(7, 10), 10);
  });
  it("accepts thousands of entries with no cap", () => {
    const entries = Array.from({ length: 5000 }, (_, i) => entry(`e${i}`, "dsa/arrays/two-sum", 1));
    const tree = buildTree(FIXTURE, withEntries(entries));
    expect(tree.overall.points).toBe(5000);
    expect(tree.overall.entries).toBe(5000);
    expect(tree.nodes.get("dsa/arrays/two-sum")).toBeDefined();
  });
  it("sums up the hierarchy and counts touched subtopics", () => {
    const tree = buildTree(FIXTURE, withEntries([entry("1", "aptitude/quant/pct", 4), entry("2", "aptitude/quant/log", 6), entry("3", "dsa/arrays/kadane", 2)]));
    const quant = tree.nodes.get("aptitude/quant");
    const apt = tree.nodes.get("aptitude");
    if (quant?.kind !== "topic" || apt?.kind !== "section") throw new Error("shape");
    expect(quant.stats.points).toBe(10);
    expect(quant.stats.touched).toBe(2);
    expect(quant.stats.subtopicCount).toBe(3);
    expect(apt.stats.points).toBe(10);
    expect(tree.overall.points).toBe(12);
    expect(tree.overall.touched).toBe(3);
    expect(tree.overall.subtopicCount).toBe(7);
  });
  it("aggregate bars are the MEAN of subtopic fills, so one heavily studied subtopic cannot fill a topic", () => {
    const tree = buildTree(FIXTURE, withEntries([entry("1", "aptitude/quant/pct", 500)]));
    const quant = tree.nodes.get("aptitude/quant");
    if (quant?.kind !== "topic") throw new Error("shape");
    expect(quant.stats.meanFill).toBeCloseTo(fillFor(500, 10) / 3, 10);
    expect(quant.stats.meanFill).toBeLessThan(0.34);
  });
  it("uses the saturation rate from settings", () => {
    const data = { ...withEntries([entry("1", "aptitude/quant/pct", 10)]), settings: { ...emptyData().settings, saturationK: 20 } };
    const leaf = buildTree(FIXTURE, data).nodes.get("aptitude/quant/pct");
    if (leaf?.kind !== "subtopic") throw new Error("shape");
    expect(leaf.fill).toBeCloseTo(fillFor(10, 20), 10);
  });
});

describe("buildTree: dates", () => {
  it("compares study dates as instants, not as text", () => {
    const a = entry("1", "dsa/arrays/two-sum", 1, "2026-11-22T23:00:00+00:00"); // 23:00Z
    const b = entry("2", "dsa/arrays/two-sum", 1, "2026-11-23T01:00:00+05:30"); // 19:30Z the day before
    const leaf = buildTree(FIXTURE, withEntries([a, b])).nodes.get("dsa/arrays/two-sum");
    if (leaf?.kind !== "subtopic") throw new Error("shape");
    expect(leaf.lastStudiedAt).toBe("2026-11-22T23:00:00+00:00");
  });
});

describe("buildTree: edits, custom nodes and read-only source labels", () => {
  it("keeps the document's labels and notes read-only and the user's priority separate and unset", () => {
    const tree = buildTree(FIXTURE, emptyData());
    const arrays = tree.nodes.get("dsa/arrays");
    if (arrays?.kind !== "topic") throw new Error("shape");
    expect(arrays.sourceLabels).toEqual(["P1 – Essential"]);
    expect(arrays.notes[0]?.text).toBe("a read-only note");
    expect(arrays.priority).toBeNull();
  });
  it("applies renames and priorities from overrides and includes custom nodes", () => {
    let d = emptyData();
    d = applyAction(FIXTURE, d, { type: "RENAME_NODE", nodeId: "aptitude/quant/pct", name: "Percentages (revised)", now: NOW });
    d = applyAction(FIXTURE, d, { type: "SET_PRIORITY", nodeId: "aptitude/quant", priority: "high", now: NOW });
    d = applyAction(FIXTURE, d, { type: "ADD_TOPIC", id: "c_t", sectionId: "aptitude", name: "My topic", now: NOW });
    d = applyAction(FIXTURE, d, { type: "ADD_SUBTOPIC", id: "c_s", topicId: "c_t", name: "My subtopic", now: NOW });
    const tree = buildTree(FIXTURE, d);
    expect(tree.nodes.get("aptitude/quant/pct")?.kind === "subtopic" && (tree.nodes.get("aptitude/quant/pct") as { name: string }).name).toBe("Percentages (revised)");
    const quant = tree.nodes.get("aptitude/quant");
    expect(quant?.kind === "topic" && quant.priority).toBe("high");
    const custom = tree.nodes.get("c_t");
    if (custom?.kind !== "topic") throw new Error("shape");
    expect(custom.origin).toBe("custom");
    expect(custom.subtopics.map((s) => s.name)).toEqual(["My subtopic"]);
  });
  it("a custom topic with no subtopics has zero fill and zero count", () => {
    const d = applyAction(FIXTURE, emptyData(), { type: "ADD_TOPIC", id: "c_t", sectionId: "dsa", name: "Empty", now: NOW });
    const t = buildTree(FIXTURE, d).nodes.get("c_t");
    if (t?.kind !== "topic") throw new Error("shape");
    expect(t.stats.subtopicCount).toBe(0);
    expect(t.stats.meanFill).toBe(0);
  });
});

describe("buildTree: archived and deleted nodes", () => {
  const base = withEntries([entry("1", "aptitude/quant/pct", 5), entry("2", "aptitude/verbal/syn", 3)]);
  it("archiving a topic hides it from active stats but keeps its entries and points", () => {
    const d = applyAction(FIXTURE, base, { type: "ARCHIVE_NODE", nodeId: "aptitude/quant", now: NOW });
    const tree = buildTree(FIXTURE, d);
    const apt = tree.nodes.get("aptitude");
    if (apt?.kind !== "section") throw new Error("shape");
    expect(apt.stats.points).toBe(3);
    expect(apt.stats.archivedPoints).toBe(5);
    expect(apt.stats.subtopicCount).toBe(2);
    expect(pointsEarned(apt.stats)).toBe(8);
    expect(entriesEarned(apt.stats)).toBe(2);
    expect(tree.overall.touched).toBe(1);
    expect(d.entries).toHaveLength(2);
  });
  it("a subtopic archived on its own is hidden individually", () => {
    const d = applyAction(FIXTURE, base, { type: "ARCHIVE_NODE", nodeId: "aptitude/quant/pct", now: NOW });
    const quant = buildTree(FIXTURE, d).nodes.get("aptitude/quant");
    if (quant?.kind !== "topic") throw new Error("shape");
    expect(quant.stats.subtopicCount).toBe(2);
    expect(quant.stats.archivedPoints).toBe(5);
  });
  it("permanently deleted seeded nodes are excluded", () => {
    let d = applyAction(FIXTURE, base, { type: "ARCHIVE_NODE", nodeId: "aptitude/verbal", now: NOW });
    d = applyAction(FIXTURE, d, { type: "DELETE_NODE_PERMANENTLY", nodeId: "aptitude/verbal", now: NOW });
    const tree = buildTree(FIXTURE, d);
    expect(tree.nodes.has("aptitude/verbal")).toBe(false);
    expect(tree.nodes.has("aptitude/verbal/syn")).toBe(false);
  });
  it("reports entries whose subtopic no longer exists as orphans and does not count them", () => {
    const d = withEntries([entry("1", "aptitude/quant/pct", 2), entry("2", "gone/node", 9)]);
    const tree = buildTree(FIXTURE, d);
    expect(tree.orphanEntries.map((e) => e.id)).toEqual(["2"]);
    expect(tree.overall.points).toBe(2);
    expect(d.entries).toHaveLength(2);
  });
});

describe("dataLossSummary", () => {
  it("states what permanent deletion would destroy", () => {
    const tree = buildTree(FIXTURE, withEntries([entry("1", "aptitude/quant/pct", 5), entry("2", "aptitude/quant/pct", 2), entry("3", "aptitude/quant/log", 1)]));
    expect(dataLossSummary(tree, "aptitude/quant")).toEqual({ kind: "topic", name: "Quant", topics: 1, subtopics: 3, entries: 3, points: 8 });
    expect(dataLossSummary(tree, "aptitude/quant/pct")).toEqual({ kind: "subtopic", name: "Percentages", topics: 0, subtopics: 1, entries: 2, points: 7 });
    expect(dataLossSummary(tree, "aptitude")).toBeNull();
    expect(dataLossSummary(tree, "nope")).toBeNull();
  });
});
