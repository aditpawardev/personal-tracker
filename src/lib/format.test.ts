import { describe, expect, it } from "vitest";
import { fromLocalInput, parsePoints, plural, relativeDays, toLocalInput } from "./format";

describe("parsePoints", () => {
  it("accepts whole numbers of at least 1", () => {
    expect(parsePoints("1")).toBe(1);
    expect(parsePoints(" 25 ")).toBe(25);
    expect(parsePoints("999999999")).toBe(999999999);
  });
  it("rejects everything else", () => {
    for (const bad of ["", "0", "-1", "1.5", "1e3", "abc", "1 2", "+3", "1000000000"]) expect(parsePoints(bad)).toBeNull();
  });
});

describe("local date input helpers", () => {
  it("round-trips through the datetime-local format (minute precision)", () => {
    const iso = "2026-11-23T04:30:00.000Z";
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
  });
  it("returns null for empty or invalid input", () => {
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("not a date")).toBeNull();
  });
});

describe("relativeDays", () => {
  const now = "2026-11-23T12:00:00";
  it("describes recent and older dates", () => {
    expect(relativeDays("2026-11-23T01:00:00", now)).toBe("today");
    expect(relativeDays("2026-11-22T23:00:00", now)).toBe("yesterday");
    expect(relativeDays("2026-11-18T10:00:00", now)).toBe("5 days ago");
    expect(relativeDays("2026-11-02T10:00:00", now)).toBe("3 weeks ago");
    expect(relativeDays("2026-06-01T10:00:00", now)).toBe("5 months ago");
  });
});

describe("plural", () => {
  it("uses the right form", () => {
    expect(plural(1, "entry", "entries")).toBe("1 entry");
    expect(plural(3, "entry", "entries")).toBe("3 entries");
    expect(plural(2, "point")).toBe("2 points");
  });
});
