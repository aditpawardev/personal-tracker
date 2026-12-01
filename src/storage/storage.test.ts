import { describe, expect, it } from "vitest";
import { SYNC_NOTICE, PERSISTENCE_NOTE, STORAGE_FAILURE_NOTICE } from "../messages";
import { applyAction } from "../domain/actions";
import type { UserData } from "../domain/types";
import {
  backupStatus, eraseEverything, initialiseEmpty, KEYS, listSnapshots, loadData, loadMeta, MAX_SNAPSHOTS,
  requestPersistence, safeWrite, saveData, saveMeta, takeSnapshot, type StorageLike,
} from "./storage";
import { emptyData, FIXTURE, NOW } from "../../tests/fixtures";

class FakeStore implements StorageLike {
  map = new Map<string, string>();
  failWith: { name: string; code?: number } | null = null;
  dropWrites = false;
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  setItem(k: string, v: string) {
    if (this.failWith) throw Object.assign(new Error("boom"), this.failWith);
    if (!this.dropWrites) this.map.set(k, v);
  }
  removeItem(k: string) { this.map.delete(k); }
}

const withEntry = (d: UserData = emptyData()) =>
  applyAction(FIXTURE, d, { type: "ADD_ENTRY", id: `e${d.entries.length}`, nodeId: "aptitude/quant/pct", points: 2, source: "tick", now: NOW });

describe("load and save", () => {
  it("starts empty, then initialises and reloads the same data", () => {
    const s = new FakeStore();
    expect(loadData(s, FIXTURE)).toEqual({ status: "empty" });
    const { data, save } = initialiseEmpty(s, NOW);
    expect(save.ok).toBe(true);
    const r = loadData(s, FIXTURE);
    expect(r.status).toBe("ok");
    if (r.status === "ok") expect(r.data).toEqual(data);
  });
  it("persists progress across a 'reload' (new load from the same store)", () => {
    const s = new FakeStore();
    const d = withEntry(withEntry());
    expect(saveData(s, d).ok).toBe(true);
    const r = loadData(s, FIXTURE);
    expect(r.status === "ok" && r.data.entries.length).toBe(2);
  });
  it("never overwrites corrupt data: it is reported and left exactly as found", () => {
    const s = new FakeStore();
    s.map.set(KEYS.data, "{not json");
    const r = loadData(s, FIXTURE);
    expect(r.status).toBe("corrupt");
    if (r.status === "corrupt") expect(r.raw).toBe("{not json");
    expect(s.map.get(KEYS.data)).toBe("{not json");
  });
  it("treats schema-invalid data as corrupt with readable errors, keeping the raw text", () => {
    const s = new FakeStore();
    const bad = JSON.parse(JSON.stringify(withEntry()));
    bad.entries[0].points = -4;
    s.map.set(KEYS.data, JSON.stringify(bad));
    const r = loadData(s, FIXTURE);
    expect(r.status).toBe("corrupt");
    if (r.status === "corrupt") expect(r.errors.join(" ")).toContain("entries.0.points");
  });
  it("refuses data written by a newer version instead of mangling it", () => {
    const s = new FakeStore();
    s.map.set(KEYS.data, JSON.stringify({ ...emptyData(), schemaVersion: 7 }));
    expect(loadData(s, FIXTURE)).toEqual({ status: "newer-schema", foundVersion: 7 });
  });
  it("keeps orphaned entries and reports a warning", () => {
    const s = new FakeStore();
    const d = emptyData();
    d.entries.push({ id: "x", nodeId: "old/removed", points: 3, source: "plus", studiedAt: NOW, createdAt: NOW, updatedAt: NOW });
    saveData(s, d);
    const r = loadData(s, FIXTURE);
    expect(r.status === "ok" && r.data.entries.length).toBe(1);
    expect(r.status === "ok" && r.warnings.length).toBe(1);
  });
  it("reports unavailable storage instead of throwing", () => {
    const broken: StorageLike = { getItem() { throw new Error("denied"); }, setItem() {}, removeItem() {} };
    expect(loadData(broken, FIXTURE).status).toBe("unavailable");
  });
});

describe("storage failures are visible, never silent", () => {
  it("reports a full browser store as a quota failure and leaves earlier data intact", () => {
    const s = new FakeStore();
    const good = withEntry();
    saveData(s, good);
    s.failWith = { name: "QuotaExceededError", code: 22 };
    const res = saveData(s, withEntry(good));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("quota");
    s.failWith = null;
    const r = loadData(s, FIXTURE);
    expect(r.status === "ok" && r.data.entries.length).toBe(1);
  });
  it("classifies blocked storage and unknown errors", () => {
    const s = new FakeStore();
    s.failWith = { name: "SecurityError" };
    const a = safeWrite(s, "k", "v");
    expect(!a.ok && a.kind).toBe("unavailable");
    s.failWith = { name: "Weird" };
    const b = safeWrite(s, "k", "v");
    expect(!b.ok && b.kind).toBe("unknown");
  });
  it("treats a write that cannot be read back as a failure", () => {
    const s = new FakeStore();
    s.dropWrites = true;
    const res = saveData(s, emptyData());
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("verify-failed");
  });
  it("has user-facing wording that says the change was NOT saved", () => {
    expect(STORAGE_FAILURE_NOTICE).toContain("could NOT be saved");
    expect(STORAGE_FAILURE_NOTICE).toContain("Export a backup");
  });
});

describe("snapshots", () => {
  it("keeps only the newest few", () => {
    const s = new FakeStore();
    for (let i = 0; i < 5; i++) takeSnapshot(s, emptyData(), `reason ${i}`, `2026-11-2${i}T10:00:00+05:30`);
    const snaps = listSnapshots(s);
    expect(snaps).toHaveLength(MAX_SNAPSHOTS);
    expect(snaps.map((x) => x.reason)).toEqual(["reason 4", "reason 3", "reason 2"]);
  });
  it("copes with a missing or damaged snapshot list", () => {
    const s = new FakeStore();
    expect(listSnapshots(s)).toEqual([]);
    s.map.set(KEYS.snapshots, "garbage");
    expect(listSnapshots(s)).toEqual([]);
  });
});

describe("backup bookkeeping and the 14-day reminder", () => {
  const day = (n: number) => `2026-11-${String(n).padStart(2, "0")}T10:00:00+05:30`;
  const data = (created = day(1), hasEntry = true): UserData => ({ ...(hasEntry ? withEntry() : emptyData()), createdAt: created });
  it("shows the last backup date and days since", () => {
    const st = backupStatus({ lastBackupAt: day(10) }, data(), day(15));
    expect(st.lastBackupAt).toBe(day(10));
    expect(st.daysSince).toBe(5);
    expect(st.showReminder).toBe(false);
  });
  it("reminds at 14 days since the last backup, not before", () => {
    expect(backupStatus({ lastBackupAt: day(1) }, data(), day(14)).showReminder).toBe(false);
    expect(backupStatus({ lastBackupAt: day(1) }, data(), day(15)).showReminder).toBe(true);
  });
  it("reminds when there has never been a backup, counting from when the data was created", () => {
    const st = backupStatus({}, data(day(1)), day(20));
    expect(st.lastBackupAt).toBeNull();
    expect(st.daysSince).toBeNull();
    expect(st.showReminder).toBe(true);
    expect(backupStatus({}, data(day(10)), day(20)).showReminder).toBe(false);
  });
  it("does not nag when there is nothing to lose", () => {
    expect(backupStatus({}, data(day(1), false), day(25)).showReminder).toBe(false);
  });
  it("can be dismissed for a week", () => {
    expect(backupStatus({ lastBackupAt: day(1), reminderDismissedAt: day(18) }, data(), day(20)).showReminder).toBe(false);
    expect(backupStatus({ lastBackupAt: day(1), reminderDismissedAt: day(10) }, data(), day(20)).showReminder).toBe(true);
  });
  it("round-trips meta and survives damage", () => {
    const s = new FakeStore();
    expect(loadMeta(s)).toEqual({});
    expect(saveMeta(s, { lastBackupAt: day(3) }).ok).toBe(true);
    expect(loadMeta(s)).toEqual({ lastBackupAt: day(3) });
    s.map.set(KEYS.meta, "###");
    expect(loadMeta(s)).toEqual({});
  });
});

describe("reset", () => {
  it("erases data, snapshots, meta and UI state", () => {
    const s = new FakeStore();
    saveData(s, withEntry());
    takeSnapshot(s, emptyData(), "x", NOW);
    saveMeta(s, { lastBackupAt: NOW });
    s.map.set(KEYS.ui, "{}");
    eraseEverything(s);
    expect([...s.map.keys()]).toEqual([]);
  });
});

describe("storage persistence request", () => {
  it("reports when the browser does not support it", async () => {
    const r = await requestPersistence(undefined);
    expect(r).toEqual({ supported: false, persisted: null, note: PERSISTENCE_NOTE });
  });
  it("a granted request still carries the warning that data can be cleared", async () => {
    const r = await requestPersistence({ persist: async () => true, persisted: async () => false });
    expect(r.persisted).toBe(true);
    expect(r.note).toContain("may still clear");
    expect(r.note).not.toMatch(/guarantee/i);
  });
  it("a refused or failing request is reported honestly", async () => {
    expect((await requestPersistence({ persist: async () => false })).persisted).toBe(false);
    expect((await requestPersistence({ persist: async () => { throw new Error("x"); } })).persisted).toBeNull();
  });
});

describe("wording that must stay true", () => {
  it("says plainly that data does not sync across devices", () => {
    expect(SYNC_NOTICE).toContain("does not sync");
    expect(SYNC_NOTICE).toContain("Export");
  });
});
