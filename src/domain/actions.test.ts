import { describe, expect, it } from "vitest";
import { applyAction, type Action } from "./actions";
import { buildTree } from "./tree";
import type { UserData } from "./types";
import { deepFreeze, emptyData, expectFields, FIXTURE, NOW, nextId } from "../../tests/fixtures";

const run = (data: UserData, action: Action) => applyAction(FIXTURE, deepFreeze(data), action);
const add = (data: UserData, nodeId: string, points = 1, extra: Partial<Extract<Action, { type: "ADD_ENTRY" }>> = {}) =>
  run(data, { type: "ADD_ENTRY", id: nextId(), nodeId, points, source: "plus", now: NOW, ...extra });
const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return undefined;
};

describe("ADD_ENTRY", () => {
  it("records points, source and the time, bumps rev, and never mutates its input", () => {
    const d0 = deepFreeze(emptyData());
    const d1 = add(d0, "aptitude/quant/pct", 1, { source: "tick" });
    expect(d1.entries).toHaveLength(1);
    expectFields(d1.entries[0], { nodeId: "aptitude/quant/pct", points: 1, source: "tick", studiedAt: NOW, createdAt: NOW });
    expect(d1.rev).toBe(d0.rev + 1);
    expect(d0.entries).toHaveLength(0);
  });
  it("accepts any positive whole number of points, however large", () => {
    expect(add(emptyData(), "aptitude/quant/pct", 1_000_000_000).entries[0]?.points).toBe(1_000_000_000);
  });
  it("rejects zero, negative, fractional, non-finite and non-numeric points", () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "3" as unknown as number]) {
      expect(code(() => add(emptyData(), "aptitude/quant/pct", bad))).toBe("invalid-points");
    }
  });
  it("has no limit on the number of entries", () => {
    let d = emptyData();
    for (let i = 0; i < 1000; i++) d = add(d, "dsa/arrays/two-sum", 1);
    expect(d.entries).toHaveLength(1000);
    expect(buildTree(FIXTURE, d).overall.points).toBe(1000);
  });
  it("only accepts subtopics that exist and are not archived", () => {
    expect(code(() => add(emptyData(), "aptitude/quant"))).toBe("not-a-subtopic");
    expect(code(() => add(emptyData(), "aptitude"))).toBe("not-a-subtopic");
    expect(code(() => add(emptyData(), "nope"))).toBe("unknown-node");
    const archived = run(emptyData(), { type: "ARCHIVE_NODE", nodeId: "aptitude/quant", now: NOW });
    expect(code(() => add(archived, "aptitude/quant/pct"))).toBe("node-archived");
  });
  it("allows an Easy/Medium/Hard tag on DSA entries only", () => {
    expect(add(emptyData(), "dsa/arrays/two-sum", 1, { difficulty: "medium" }).entries[0]?.difficulty).toBe("medium");
    expect(code(() => add(emptyData(), "aptitude/quant/pct", 1, { difficulty: "easy" }))).toBe("invalid-difficulty");
    expect(code(() => add(emptyData(), "dsa/arrays/two-sum", 1, { difficulty: "extreme" as never }))).toBe("invalid-difficulty");
    expect(add(emptyData(), "dsa/arrays/two-sum").entries[0]?.difficulty).toBeUndefined();
  });
  it("trims notes, drops empty ones and limits their length", () => {
    expect(add(emptyData(), "aptitude/quant/pct", 1, { note: "  did 10 questions  " }).entries[0]?.note).toBe("did 10 questions");
    expect("note" in (add(emptyData(), "aptitude/quant/pct", 1, { note: "   " }).entries[0] ?? {})).toBe(false);
    expect(code(() => add(emptyData(), "aptitude/quant/pct", 1, { note: "x".repeat(1001) }))).toBe("invalid-note");
  });
  it("allows backdating but not the future, and rejects malformed dates", () => {
    expect(add(emptyData(), "aptitude/quant/pct", 1, { studiedAt: "2026-11-01T08:00:00+05:30" }).entries[0]?.studiedAt).toBe("2026-11-01T08:00:00+05:30");
    expect(code(() => add(emptyData(), "aptitude/quant/pct", 1, { studiedAt: "2027-01-01T00:00:00+05:30" }))).toBe("invalid-date");
    expect(code(() => add(emptyData(), "aptitude/quant/pct", 1, { studiedAt: "yesterday" }))).toBe("invalid-date");
    expect(code(() => add(emptyData(), "aptitude/quant/pct", 1, { studiedAt: "2026-02-30T00:00:00Z" }))).toBe("invalid-date");
    expect(code(() => add(emptyData(), "aptitude/quant/pct", 1, { studiedAt: "2026-04-31T00:00:00Z" }))).toBe("invalid-date");
    expect(code(() => add(emptyData(), "aptitude/quant/pct", 1, { studiedAt: "2026-11-01T24:30:00Z" }))).toBe("invalid-date");
    expect(add(emptyData(), "aptitude/quant/pct", 1, { studiedAt: "2024-02-29T08:00:00+05:30" }).entries).toHaveLength(1); // real leap day
  });
  it("rejects a duplicate entry id", () => {
    const d = run(emptyData(), { type: "ADD_ENTRY", id: "same", nodeId: "aptitude/quant/pct", points: 1, source: "tick", now: NOW });
    expect(code(() => run(d, { type: "ADD_ENTRY", id: "same", nodeId: "aptitude/quant/pct", points: 1, source: "tick", now: NOW }))).toBe("duplicate-id");
  });
});

describe("EDIT_ENTRY and DELETE_ENTRY", () => {
  const later = "2026-11-24T10:00:00+05:30";
  const base = () => add(emptyData(), "dsa/arrays/two-sum", 2, { note: "first", difficulty: "easy" });
  it("edits points, note, date and difficulty and touches updatedAt only", () => {
    const d0 = base();
    const id = d0.entries[0]!.id;
    const d1 = run(d0, { type: "EDIT_ENTRY", id, patch: { points: 5, note: "second", studiedAt: "2026-11-20T09:00:00+05:30", difficulty: "hard" }, now: later });
    expectFields(d1.entries[0], { points: 5, note: "second", studiedAt: "2026-11-20T09:00:00+05:30", difficulty: "hard", createdAt: NOW, updatedAt: later });
  });
  it("can clear the note and the difficulty", () => {
    const d0 = base();
    const id = d0.entries[0]!.id;
    const d1 = run(d0, { type: "EDIT_ENTRY", id, patch: { note: null, difficulty: null }, now: later });
    expect("note" in d1.entries[0]!).toBe(false);
    expect("difficulty" in d1.entries[0]!).toBe(false);
  });
  it("validates edits like new entries", () => {
    const d0 = base();
    const id = d0.entries[0]!.id;
    expect(code(() => run(d0, { type: "EDIT_ENTRY", id: "missing", patch: { points: 2 }, now: later }))).toBe("unknown-entry");
    expect(code(() => run(d0, { type: "EDIT_ENTRY", id, patch: { points: 0 }, now: later }))).toBe("invalid-points");
    expect(code(() => run(d0, { type: "EDIT_ENTRY", id, patch: { studiedAt: "2030-01-01T00:00:00Z" }, now: later }))).toBe("invalid-date");
  });
  it("deletes one entry and leaves the rest", () => {
    let d = emptyData();
    d = add(d, "aptitude/quant/pct", 1);
    d = add(d, "aptitude/quant/pct", 2);
    const gone = d.entries[0]!.id;
    const d2 = run(d, { type: "DELETE_ENTRY", id: gone, now: NOW });
    expect(d2.entries.map((e) => e.points)).toEqual([2]);
    expect(code(() => run(d2, { type: "DELETE_ENTRY", id: gone, now: NOW }))).toBe("unknown-entry");
  });
});

describe("priority, rename and custom nodes", () => {
  it("sets, changes and unsets the user's priority without touching the source labels", () => {
    let d = run(emptyData(), { type: "SET_PRIORITY", nodeId: "dsa/arrays", priority: "low", now: NOW });
    let topic = buildTree(FIXTURE, d).nodes.get("dsa/arrays");
    expect(topic?.kind === "topic" && topic.priority).toBe("low");
    expect(topic?.kind === "topic" && topic.sourceLabels).toEqual(["P1 – Essential"]);
    d = run(d, { type: "SET_PRIORITY", nodeId: "dsa/arrays", priority: null, now: NOW });
    topic = buildTree(FIXTURE, d).nodes.get("dsa/arrays");
    expect(topic?.kind === "topic" && topic.priority).toBeNull();
    expect(code(() => run(d, { type: "SET_PRIORITY", nodeId: "dsa/arrays", priority: "urgent" as never, now: NOW }))).toBe("invalid-priority");
    expect(code(() => run(d, { type: "SET_PRIORITY", nodeId: "dsa", priority: "high", now: NOW }))).toBe("unknown-node");
  });
  it("renames seeded and custom nodes, normalising whitespace and rejecting bad names", () => {
    let d = run(emptyData(), { type: "RENAME_NODE", nodeId: "aptitude/quant/log", name: "  Logs   and   Surds ", now: NOW });
    expect(d.overrides["aptitude/quant/log"]?.name).toBe("Logs and Surds");
    d = run(d, { type: "ADD_TOPIC", id: "c1", sectionId: "dsa", name: "Mine", now: NOW });
    d = run(d, { type: "RENAME_NODE", nodeId: "c1", name: "Mine v2", now: NOW });
    expect(d.customNodes[0]?.name).toBe("Mine v2");
    expect(code(() => run(d, { type: "RENAME_NODE", nodeId: "c1", name: "   ", now: NOW }))).toBe("invalid-name");
    expect(code(() => run(d, { type: "RENAME_NODE", nodeId: "c1", name: "x".repeat(121), now: NOW }))).toBe("invalid-name");
    expect(code(() => run(d, { type: "RENAME_NODE", nodeId: "aptitude", name: "Nope", now: NOW }))).toBe("unknown-node");
  });
  it("adds custom topics to sections and custom subtopics to any topic, and tracks progress on them", () => {
    let d = run(emptyData(), { type: "ADD_TOPIC", id: "c_topic", sectionId: "aptitude", name: "Custom topic", now: NOW });
    d = run(d, { type: "ADD_SUBTOPIC", id: "c_sub1", topicId: "c_topic", name: "A", now: NOW });
    d = run(d, { type: "ADD_SUBTOPIC", id: "c_sub2", topicId: "dsa/arrays", name: "Custom under a seeded topic", now: NOW });
    d = add(d, "c_sub1", 3);
    d = add(d, "c_sub2", 2, { difficulty: "hard" }); // custom subtopic under a DSA topic is DSA
    expect(buildTree(FIXTURE, d).overall.points).toBe(5);
    expect(code(() => run(d, { type: "ADD_TOPIC", id: "c_x", sectionId: "nope", name: "x", now: NOW }))).toBe("invalid-parent");
    expect(code(() => run(d, { type: "ADD_SUBTOPIC", id: "c_y", topicId: "aptitude", name: "x", now: NOW }))).toBe("invalid-parent");
    expect(code(() => run(d, { type: "ADD_SUBTOPIC", id: "aptitude/quant", topicId: "c_topic", name: "x", now: NOW }))).toBe("duplicate-id");
  });
});

describe("archive, restore and permanent deletion", () => {
  const seeded = () => {
    let d = emptyData();
    d = add(d, "aptitude/quant/pct", 5);
    d = add(d, "aptitude/quant/log", 2);
    return d;
  };
  it("archiving keeps every entry; restoring brings the topic back with its points", () => {
    const d1 = run(seeded(), { type: "ARCHIVE_NODE", nodeId: "aptitude/quant", now: NOW });
    expect(d1.entries).toHaveLength(2);
    expect(buildTree(FIXTURE, d1).overall.points).toBe(0);
    const d2 = run(d1, { type: "RESTORE_NODE", nodeId: "aptitude/quant", now: NOW });
    expect(buildTree(FIXTURE, d2).overall.points).toBe(7);
    expect(code(() => run(d2, { type: "RESTORE_NODE", nodeId: "aptitude/quant", now: NOW }))).toBe("not-archived");
  });
  it("archives and restores custom nodes too", () => {
    let d = run(emptyData(), { type: "ADD_TOPIC", id: "c1", sectionId: "dsa", name: "Mine", now: NOW });
    d = run(d, { type: "ARCHIVE_NODE", nodeId: "c1", now: NOW });
    expect(d.customNodes[0]?.archivedAt).toBe(NOW);
    d = run(d, { type: "RESTORE_NODE", nodeId: "c1", now: NOW });
    expect("archivedAt" in d.customNodes[0]!).toBe(false);
  });
  it("cannot archive a section", () => {
    expect(code(() => run(emptyData(), { type: "ARCHIVE_NODE", nodeId: "dsa", now: NOW }))).toBe("unknown-node");
  });
  it("permanent deletion is refused unless the item is archived first", () => {
    expect(code(() => run(seeded(), { type: "DELETE_NODE_PERMANENTLY", nodeId: "aptitude/quant", now: NOW }))).toBe("not-archived");
  });
  it("permanently deleting a topic removes its entries and leaves a tombstone so it does not reappear", () => {
    let d = run(seeded(), { type: "ARCHIVE_NODE", nodeId: "aptitude/quant", now: NOW });
    d = run(d, { type: "DELETE_NODE_PERMANENTLY", nodeId: "aptitude/quant", now: NOW });
    expect(d.entries).toHaveLength(0);
    expect(d.overrides["aptitude/quant"]?.deletedAt).toBe(NOW);
    expect(buildTree(FIXTURE, d).nodes.has("aptitude/quant")).toBe(false);
  });
  it("permanently deleting a custom topic removes it and its custom subtopics", () => {
    let d = run(emptyData(), { type: "ADD_TOPIC", id: "c1", sectionId: "dsa", name: "T", now: NOW });
    d = run(d, { type: "ADD_SUBTOPIC", id: "c2", topicId: "c1", name: "S", now: NOW });
    d = add(d, "c2", 4);
    d = run(d, { type: "ARCHIVE_NODE", nodeId: "c1", now: NOW });
    d = run(d, { type: "DELETE_NODE_PERMANENTLY", nodeId: "c1", now: NOW });
    expect(d.customNodes).toHaveLength(0);
    expect(d.entries).toHaveLength(0);
  });
  it("a deleted syllabus item can be restored, empty", () => {
    let d = run(seeded(), { type: "ARCHIVE_NODE", nodeId: "aptitude/quant/pct", now: NOW });
    d = run(d, { type: "DELETE_NODE_PERMANENTLY", nodeId: "aptitude/quant/pct", now: NOW });
    d = run(d, { type: "RESTORE_SYLLABUS_NODE", nodeId: "aptitude/quant/pct", now: NOW });
    const leaf = buildTree(FIXTURE, d).nodes.get("aptitude/quant/pct");
    expect(leaf?.kind === "subtopic" && leaf.points).toBe(0);
    expect(code(() => run(d, { type: "RESTORE_SYLLABUS_NODE", nodeId: "aptitude/quant/pct", now: NOW }))).toBe("not-deleted");
  });
});

describe("UPDATE_SETTINGS and REPLACE_DATA", () => {
  it("updates valid settings and refuses invalid ones without changing anything", () => {
    const d1 = run(emptyData(), { type: "UPDATE_SETTINGS", settings: { saturationK: 20, colourStops: { green: 15 } }, now: NOW });
    expect(d1.settings.saturationK).toBe(20);
    expect(d1.settings.colourStops).toEqual({ orange: 3, yellow: 6, green: 15 });
    expect(code(() => run(d1, { type: "UPDATE_SETTINGS", settings: { saturationK: -1 }, now: NOW }))).toBe("invalid-settings");
    expect(code(() => run(d1, { type: "UPDATE_SETTINGS", settings: { colourStops: { orange: 9 } }, now: NOW }))).toBe("invalid-settings");
    expect(d1.settings.saturationK).toBe(20);
  });
  it("replaces all data and still bumps rev", () => {
    const d = add(emptyData(), "aptitude/quant/pct", 3);
    const replaced = run(d, { type: "REPLACE_DATA", data: emptyData(), now: NOW });
    expect(replaced.entries).toHaveLength(0);
    expect(replaced.rev).toBe(d.rev + 1);
  });
});
