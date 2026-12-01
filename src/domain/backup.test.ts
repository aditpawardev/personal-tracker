import { describe, expect, it } from "vitest";
import { applyImport, backupFileName, createBackup, importImpact, MAX_BACKUP_BYTES, parseBackup, summarize } from "./backup";
import { migrateToCurrent } from "./migrations";
import { applyAction, type Action } from "./actions";
import type { UserData } from "./types";
import { emptyData, FIXTURE, NOW, nextId } from "../../tests/fixtures";

const A = (d: UserData, a: Action) => applyAction(FIXTURE, d, a);
const add = (d: UserData, nodeId: string, points = 1, now = NOW, extra: Record<string, unknown> = {}) =>
  A(d, { type: "ADD_ENTRY", id: nextId(), nodeId, points, source: "plus", now, ...extra } as Action);

function populated(): UserData {
  let d = emptyData();
  d = add(d, "aptitude/quant/log", 1, "2026-11-01T08:00:00+05:30", { studiedAt: "2026-11-01T08:00:00+05:30", note: "first" });
  d = add(d, "aptitude/quant/log", 2, "2026-11-05T08:00:00+05:30", { studiedAt: "2026-11-05T08:00:00+05:30" });
  d = add(d, "dsa/arrays/two-sum", 3, NOW, { difficulty: "medium" });
  d = A(d, { type: "SET_PRIORITY", nodeId: "dsa/arrays", priority: "high", now: NOW });
  d = A(d, { type: "RENAME_NODE", nodeId: "aptitude/verbal", name: "Verbal Ability", now: NOW });
  d = A(d, { type: "ADD_TOPIC", id: "c_topic", sectionId: "aptitude", name: "Custom", now: NOW });
  d = A(d, { type: "ADD_SUBTOPIC", id: "c_sub", topicId: "c_topic", name: "Custom sub", now: NOW });
  d = A(d, { type: "ARCHIVE_NODE", nodeId: "aptitude/verbal/ant", now: NOW });
  return d;
}
const text = (d: UserData) => JSON.stringify(createBackup(FIXTURE, d, NOW));
const mutate = (fn: (b: any) => void) => {
  const b = JSON.parse(text(populated()));
  fn(b);
  return JSON.stringify(b);
};
const failure = (t: string) => {
  const r = parseBackup(t, FIXTURE);
  return r.ok ? [] : r.errors;
};

describe("export -> import round trip", () => {
  it("restores identical data", () => {
    const d = populated();
    const r = parseBackup(text(d), FIXTURE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toEqual(d);
    expect(r.warnings).toEqual([]);
    expect(r.summary).toEqual(summarize(d));
  });
  it("summarises totals, dates and custom items for the preview", () => {
    const s = summarize(populated());
    expect(s.entries).toBe(3);
    expect(s.points).toBe(6);
    expect(s.customTopics).toBe(1);
    expect(s.customSubtopics).toBe(1);
    expect(s.archivedItems).toBe(1);
    expect(s.firstStudiedAt).toBe("2026-11-01T08:00:00+05:30");
    expect(s.lastStudiedAt).toBe(NOW);
  });
  it("names the backup file with a local timestamp", () => {
    expect(backupFileName("2026-11-23T10:05:00+05:30")).toMatch(/^placement-tracker-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);
  });
});

describe("import validation rejects bad files with readable errors", () => {
  it("not JSON", () => expect(failure("{nope")[0]).toContain("not valid JSON"));
  it("JSON that is not a backup", () => expect(failure(JSON.stringify({ hello: 1 }))[0]).toContain("not a Placement Tracker backup"));
  it("wrong app id", () => expect(failure(mutate((b) => (b.appId = "other"))).length).toBeGreaterThan(0));
  it("a newer data format", () => expect(failure(mutate((b) => (b.schemaVersion = 99)))[0]).toContain("newer version"));
  it("negative, zero, fractional and non-numeric points", () => {
    for (const bad of [-3, 0, 2.5, "7", null]) {
      const errors = failure(mutate((b) => (b.data.entries[0].points = bad)));
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.join(" ")).toContain("entries.0.points");
    }
  });
  it("invalid dates", () => {
    for (const bad of ["yesterday", "2026-13-40T00:00:00Z", "2026-11-01", 5]) {
      expect(failure(mutate((b) => (b.data.entries[0].studiedAt = bad))).join(" ")).toContain("entries.0.studiedAt");
    }
  });
  it("unknown difficulty and unknown fields", () => {
    expect(failure(mutate((b) => (b.data.entries[2].difficulty = "brutal"))).length).toBeGreaterThan(0);
    expect(failure(mutate((b) => (b.data.entries[0].extra = 1))).length).toBeGreaterThan(0);
    expect(failure(mutate((b) => (b.data.overrides["dsa/arrays"].priority = "urgent"))).length).toBeGreaterThan(0);
  });
  it("duplicate entry ids", () => {
    expect(failure(mutate((b) => (b.data.entries[1].id = b.data.entries[0].id))).join(" ")).toContain("duplicate entry id");
  });
  it("a difficulty tag on a non-DSA entry", () => {
    expect(failure(mutate((b) => (b.data.entries[0].difficulty = "easy"))).join(" ")).toContain("not a DSA entry");
  });
  it("custom nodes with unknown parents or colliding ids", () => {
    expect(failure(mutate((b) => (b.data.customNodes[1].parentId = "nowhere"))).join(" ")).toContain("unknown parent");
    expect(failure(mutate((b) => (b.data.customNodes[0].id = "dsa/arrays"))).join(" ")).toContain("collides");
  });
  it("an entry that points at a topic", () => {
    expect(failure(mutate((b) => (b.data.entries[0].nodeId = "aptitude/quant"))).join(" ")).toContain("topic or section");
  });
  it("invalid settings", () => {
    expect(failure(mutate((b) => (b.data.settings.saturationK = 0))).length).toBeGreaterThan(0);
    expect(failure(mutate((b) => (b.data.settings.colourStops = { orange: 9, yellow: 5, green: 1 }))).length).toBeGreaterThan(0);
  });
  it("oversized files", () => {
    expect(failure("x".repeat(MAX_BACKUP_BYTES + 1))[0]).toContain("larger than");
  });
  it("keeps (and warns about) entries for subtopics that no longer exist instead of dropping them", () => {
    const text2 = mutate((b) => (b.data.entries[0].nodeId = "removed/in/future/version"));
    const r = parseBackup(text2, FIXTURE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.entries).toHaveLength(3);
    expect(r.warnings.join(" ")).toContain("no longer exist");
  });
});

describe("migrations framework", () => {
  it("runs each step in order", () => {
    const r = migrateToCurrent({ v: 1 }, 1, { 1: (d) => ({ ...(d as object), a: 1 }), 2: (d) => ({ ...(d as object), b: 2 }) }, 3);
    expect(r).toEqual({ ok: true, data: { v: 1, a: 1, b: 2 }, from: 1, to: 3 });
  });
  it("refuses newer data and missing steps", () => {
    expect(migrateToCurrent({}, 5, {}, 3)).toEqual({ ok: false, reason: "newer", from: 5 });
    expect(migrateToCurrent({}, 1, {}, 2)).toEqual({ ok: false, reason: "missing-migration", from: 1 });
  });
  it("rejects a data format below 1 instead of guessing", () => {
    const old = JSON.parse(text(populated()));
    old.schemaVersion = 0;
    expect(parseBackup(JSON.stringify(old), FIXTURE).ok).toBe(false);
  });
});

describe("replace import", () => {
  it("makes the backup the data and reports what would be lost", () => {
    const current = add(emptyData(), "aptitude/quant/pct", 9);
    const incoming = populated();
    const impact = importImpact(current, incoming, "replace");
    expect(impact).toEqual({ entriesLost: 1, pointsLost: 9, customNodesLost: 0, destructive: true });
    const out = applyImport(FIXTURE, current, incoming, "replace", NOW);
    expect(out.data.entries).toEqual(incoming.entries);
    expect(out.data.rev).toBe(current.rev + 1);
    expect(out.merge).toBeNull();
  });
  it("replacing empty data is not destructive", () => {
    expect(importImpact(emptyData(), populated(), "replace").destructive).toBe(false);
  });
});

describe("merge import", () => {
  const phone = () => add(add(emptyData(), "aptitude/quant/pct", 2), "dsa/arrays/kadane", 4);
  it("unions entries from both devices without deleting anything", () => {
    const laptop = add(emptyData(), "aptitude/quant/log", 5);
    const out = applyImport(FIXTURE, laptop, phone(), "merge", NOW);
    expect(out.data.entries).toHaveLength(3);
    expect(out.data.entries.reduce((n, e) => n + e.points, 0)).toBe(11);
    expect(out.merge?.entriesAdded).toBe(2);
    expect(importImpact(laptop, phone(), "merge").destructive).toBe(false);
  });
  it("is idempotent: merging the same backup twice adds nothing", () => {
    const base = phone();
    const once = applyImport(FIXTURE, emptyData(), base, "merge", NOW).data;
    const twice = applyImport(FIXTURE, once, base, "merge", NOW);
    expect(twice.data.entries).toHaveLength(2);
    expect(twice.merge?.entriesAdded).toBe(0);
  });
  it("the later edit wins for the same entry", () => {
    const a = add(emptyData(), "aptitude/quant/pct", 2);
    const id = a.entries[0]!.id;
    const b = A(a, { type: "EDIT_ENTRY", id, patch: { points: 8 }, now: "2026-11-25T10:00:00+05:30" });
    const out = applyImport(FIXTURE, a, b, "merge", NOW);
    expect(out.data.entries[0]?.points).toBe(8);
    expect(out.merge?.entriesUpdated).toBe(1);
    const back = applyImport(FIXTURE, b, a, "merge", NOW);
    expect(back.data.entries[0]?.points).toBe(8);
  });
  it("keeps current settings and merges custom nodes and overrides", () => {
    const mine = A(emptyData(), { type: "UPDATE_SETTINGS", settings: { saturationK: 25 }, now: NOW });
    const out = applyImport(FIXTURE, mine, populated(), "merge", NOW);
    expect(out.data.settings.saturationK).toBe(25);
    expect(out.data.customNodes.map((c) => c.id).sort()).toEqual(["c_sub", "c_topic"]);
    expect(out.data.overrides["dsa/arrays"]?.priority).toBe("high");
  });
  it("revives a deleted syllabus item that still has entries elsewhere rather than losing data", () => {
    let deleter = add(emptyData(), "aptitude/quant/pct", 1);
    deleter = A(deleter, { type: "ARCHIVE_NODE", nodeId: "aptitude/quant/pct", now: NOW });
    deleter = A(deleter, { type: "DELETE_NODE_PERMANENTLY", nodeId: "aptitude/quant/pct", now: NOW });
    const keeper = add(emptyData(), "aptitude/quant/pct", 6);
    const out = applyImport(FIXTURE, deleter, keeper, "merge", NOW);
    expect(out.data.overrides["aptitude/quant/pct"]?.deletedAt).toBeUndefined();
    expect(out.merge?.warnings.join(" ")).toContain("was kept");
    expect(out.data.entries).toHaveLength(1);
  });
});
