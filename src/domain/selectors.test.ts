import { describe, expect, it } from "vitest";
import { applyAction, type Action } from "./actions";
import {
  activitySeries, buildNotesIndex, DEFAULT_VIEW, filterSection, leastRecentlyStudied, mostStudied,
  neverStudied, recentEntries, recentlyStudied, recentlyUpdated, sectionTotals, type ViewOptions,
} from "./selectors";
import { buildTree, type SectionNode } from "./tree";
import type { UserData } from "./types";
import { emptyData, FIXTURE, NOW, nextId } from "../../tests/fixtures";

const A = (d: UserData, a: Action) => applyAction(FIXTURE, d, a);
const add = (d: UserData, nodeId: string, points: number, studiedAt: string, note?: string) =>
  A(d, { type: "ADD_ENTRY", id: nextId(), nodeId, points, source: "plus", studiedAt, now: NOW, ...(note ? { note } : {}) });
const view = (o: Partial<ViewOptions> = {}): ViewOptions => ({ ...DEFAULT_VIEW, ...o });
const apt = (d: UserData): SectionNode => buildTree(FIXTURE, d).sections[0]!;
const names = (d: UserData, o: Partial<ViewOptions> = {}) =>
  filterSection(apt(d), view(o), buildNotesIndex(d.entries)).map((v) => [v.topic.name, v.subtopics.map((l) => l.name)] as const);

describe("filterSection: default view", () => {
  it("lists every topic and subtopic in syllabus order", () => {
    expect(names(emptyData())).toEqual([
      ["Quant", ["Percentages", "Logarithms", "Average"]],
      ["Verbal", ["Synonyms", "Antonyms"]],
    ]);
  });
  it("hides archived topics and subtopics", () => {
    let d = A(emptyData(), { type: "ARCHIVE_NODE", nodeId: "aptitude/verbal", now: NOW });
    d = A(d, { type: "ARCHIVE_NODE", nodeId: "aptitude/quant/avg", now: NOW });
    expect(names(d)).toEqual([["Quant", ["Percentages", "Logarithms"]]]);
  });
});

describe("filterSection: search", () => {
  it("matches subtopic names case-insensitively and shows only the matches", () => {
    expect(names(emptyData(), { query: "LOG" })).toEqual([["Quant", ["Logarithms"]]]);
  });
  it("a topic-name match shows all of its subtopics and flags searching", () => {
    const v = filterSection(apt(emptyData()), view({ query: "verbal" }), new Map());
    expect(v.map((x) => x.topic.name)).toEqual(["Verbal"]);
    expect(v[0]?.subtopics).toHaveLength(2);
    expect(v[0]?.searching).toBe(true);
  });
  it("also searches study notes", () => {
    const d = add(emptyData(), "aptitude/verbal/ant", 1, NOW, "revised opposites chapter");
    expect(names(d, { query: "opposites" })).toEqual([["Verbal", ["Antonyms"]]]);
  });
  it("returns nothing for no match", () => {
    expect(names(emptyData(), { query: "zzz" })).toEqual([]);
  });
  it("finds renamed items by their new name", () => {
    const d = A(emptyData(), { type: "RENAME_NODE", nodeId: "aptitude/quant/pct", name: "Percent tricks", now: NOW });
    expect(names(d, { query: "tricks" })).toEqual([["Quant", ["Percent tricks"]]]);
  });
});

describe("filterSection: priority", () => {
  const d = () => {
    let x = A(emptyData(), { type: "SET_PRIORITY", nodeId: "aptitude/quant/log", priority: "high", now: NOW });
    x = A(x, { type: "SET_PRIORITY", nodeId: "aptitude/verbal", priority: "low", now: NOW });
    return x;
  };
  it("a subtopic priority shows that subtopic inside its topic", () => {
    expect(names(d(), { priority: "high" })).toEqual([["Quant", ["Logarithms"]]]);
  });
  it("a topic priority shows the whole topic", () => {
    expect(names(d(), { priority: "low" })).toEqual([["Verbal", ["Synonyms", "Antonyms"]]]);
  });
  it("'unset' shows items without their own priority (a topic with no priority shows all its subtopics)", () => {
    expect(names(d(), { priority: "unset" })).toEqual([
      ["Quant", ["Percentages", "Logarithms", "Average"]],
      ["Verbal", ["Synonyms", "Antonyms"]],
    ]);
  });
  it("combines with search", () => {
    expect(names(d(), { priority: "high", query: "avg" })).toEqual([]);
    expect(names(d(), { priority: "high", query: "log" })).toEqual([["Quant", ["Logarithms"]]]);
  });
});

describe("filterSection: sort", () => {
  const d = () => {
    let x = add(emptyData(), "aptitude/verbal/syn", 9, NOW);
    x = add(x, "aptitude/quant/log", 2, NOW);
    x = add(x, "aptitude/quant/avg", 1, NOW);
    return x;
  };
  it("most studied first, for topics and subtopics", () => {
    expect(names(d(), { sort: "most" })).toEqual([
      ["Verbal", ["Synonyms", "Antonyms"]],
      ["Quant", ["Logarithms", "Average", "Percentages"]],
    ]);
  });
  it("least studied first, keeping syllabus order for ties", () => {
    expect(names(d(), { sort: "least" })).toEqual([
      ["Quant", ["Percentages", "Average", "Logarithms"]],
      ["Verbal", ["Antonyms", "Synonyms"]],
    ]);
  });
});

describe("filterSection: custom topics", () => {
  it("shows an empty custom topic so subtopics can be added to it", () => {
    const d = A(emptyData(), { type: "ADD_TOPIC", id: "c1", sectionId: "aptitude", name: "My new topic", now: NOW });
    expect(names(d).at(-1)).toEqual(["My new topic", []]);
    expect(names(d, { query: "my new" })).toEqual([["My new topic", []]]);
    expect(names(d, { query: "something else" })).toEqual([]);
  });
});

describe("recent and ranking lists", () => {
  const d = () => {
    let x = add(emptyData(), "aptitude/quant/pct", 3, "2026-11-10T09:00:00+05:30");
    x = add(x, "aptitude/quant/log", 5, "2026-11-20T09:00:00+05:30");
    x = add(x, "dsa/arrays/two-sum", 1, "2026-11-15T09:00:00+05:30");
    return x;
  };
  it("recentlyStudied orders by when you studied, newest first", () => {
    const t = buildTree(FIXTURE, d());
    expect(recentlyStudied(t, 10).map((i) => i.name)).toEqual(["Logarithms", "Two Sum", "Percentages"]);
    expect(recentlyStudied(t, 2)).toHaveLength(2);
  });
  it("recentlyStudied follows an edited study date", () => {
    let x = d();
    const id = x.entries.find((e) => e.nodeId === "aptitude/quant/pct")!.id;
    x = A(x, { type: "EDIT_ENTRY", id, patch: { studiedAt: "2026-11-22T09:00:00+05:30" }, now: NOW });
    expect(recentlyStudied(buildTree(FIXTURE, x), 1)[0]?.name).toBe("Percentages");
  });
  it("recentlyUpdated notices renames even when nothing was studied", () => {
    const x = A(d(), { type: "RENAME_NODE", nodeId: "aptitude/verbal/syn", name: "Synonyms+", now: "2026-11-23T11:00:00+05:30" });
    const top = recentlyUpdated(buildTree(FIXTURE, x), 3)[0];
    expect(top?.name).toBe("Synonyms+");
    expect(recentlyStudied(buildTree(FIXTURE, x), 10).map((i) => i.name)).not.toContain("Synonyms+");
  });
  it("mostStudied ranks by points", () => {
    const t = buildTree(FIXTURE, d());
    expect(mostStudied(t, "subtopic", 2).map((i) => [i.name, i.points])).toEqual([["Logarithms", 5], ["Percentages", 3]]);
    expect(mostStudied(t, "topic", 5).map((i) => [i.name, i.points])).toEqual([["Quant", 8], ["Arrays", 1]]);
  });
  it("leastRecentlyStudied lists the oldest studied items first; neverStudied counts the rest", () => {
    const t = buildTree(FIXTURE, d());
    expect(leastRecentlyStudied(t, 2).map((i) => i.name)).toEqual(["Percentages", "Two Sum"]);
    const never = neverStudied(t, 3);
    expect(never.total).toBe(4);
    expect(never.items).toHaveLength(3);
  });
  it("recentEntries resolves names and survives removed items", () => {
    let x = d();
    x = { ...x, entries: [...x.entries, { id: "o", nodeId: "gone", points: 1, source: "tick", studiedAt: "2026-11-23T08:00:00+05:30", createdAt: NOW, updatedAt: NOW }] };
    const r = recentEntries(x, buildTree(FIXTURE, x), 2);
    expect(r[0]?.name).toContain("no longer");
    expect(r[1]?.name).toBe("Logarithms");
    expect(r[1]?.path).toBe("Aptitude › Quant");
  });
});

describe("sectionTotals", () => {
  it("includes archived points so history never shrinks", () => {
    let x = add(emptyData(), "aptitude/quant/pct", 4, NOW);
    x = add(x, "dsa/arrays/two-sum", 2, NOW);
    x = A(x, { type: "ARCHIVE_NODE", nodeId: "aptitude/quant", now: NOW });
    const t = sectionTotals(buildTree(FIXTURE, x));
    expect(t.map((s) => [s.id, s.points, s.entries])).toEqual([["aptitude", 4, 1], ["dsa", 2, 1]]);
    expect(t[0]?.subtopicCount).toBe(2);
  });
});

describe("activitySeries", () => {
  const now = "2026-11-23T10:00:00+05:30"; // Monday
  const d = () => {
    let x = add(emptyData(), "aptitude/quant/pct", 3, "2026-11-23T08:00:00+05:30");
    x = add(x, "aptitude/quant/log", 2, "2026-11-23T23:30:00+05:30");
    x = add(x, "dsa/arrays/two-sum", 4, "2026-11-20T09:00:00+05:30");
    x = add(x, "aptitude/verbal/syn", 7, "2026-10-05T09:00:00+05:30");
    return x;
  };
  it("buckets by day, zero-filled, split by section", () => {
    const s = activitySeries(d(), buildTree(FIXTURE, d()), "daily", now, 330);
    expect(s).toHaveLength(30);
    expect(s.at(-1)).toEqual({ key: "2026-11-23", label: "23 Nov", entries: 2, total: 5, bySection: { aptitude: 5, dsa: 0 } });
    expect(s.find((b) => b.key === "2026-11-20")?.bySection.dsa).toBe(4);
    expect(s.find((b) => b.key === "2026-11-21")?.total).toBe(0);
  });
  it("follows the viewer's time zone for day boundaries", () => {
    const x = add(emptyData(), "aptitude/quant/pct", 1, "2026-11-23T20:00:00Z"); // 01:30 next day in India
    const t = buildTree(FIXTURE, x);
    expect(activitySeries(x, t, "daily", "2026-11-24T10:00:00+05:30", 330).at(-1)?.total).toBe(1);
    expect(activitySeries(x, t, "daily", "2026-11-23T23:00:00Z", 0).at(-1)?.total).toBe(1);
    expect(activitySeries(x, t, "daily", "2026-11-23T23:00:00Z", 0).find((b) => b.key === "2026-11-24")).toBeUndefined();
  });
  it("buckets by week starting Monday", () => {
    const s = activitySeries(d(), buildTree(FIXTURE, d()), "weekly", now, 330);
    expect(s).toHaveLength(12);
    expect(s.at(-1)?.key).toBe("2026-11-23");
    expect(s.at(-1)?.total).toBe(5);
    expect(s.at(-2)?.key).toBe("2026-11-16");
    expect(s.at(-2)?.total).toBe(4);
    expect(s.find((b) => b.key === "2026-10-05")?.total).toBe(7);
  });
  it("buckets by month", () => {
    const s = activitySeries(d(), buildTree(FIXTURE, d()), "monthly", now, 330);
    expect(s).toHaveLength(12);
    expect(s.at(-1)).toEqual({ key: "2026-11", label: "Nov 26", entries: 3, total: 9, bySection: { aptitude: 5, dsa: 4 } });
    expect(s.find((b) => b.key === "2026-10")?.total).toBe(7);
  });
  it("ignores entries outside the window and orphans", () => {
    const x = { ...d(), entries: [...d().entries, { id: "z", nodeId: "gone", points: 50, source: "tick" as const, studiedAt: now, createdAt: now, updatedAt: now }] };
    const total = activitySeries(x, buildTree(FIXTURE, x), "monthly", now, 330).reduce((n, b) => n + b.total, 0);
    expect(total).toBe(16);
  });
});
