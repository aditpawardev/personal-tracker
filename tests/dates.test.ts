import { describe, expect, it } from "vitest";
import { daysBetween, isValidIso, laterIso } from "../src/domain/dates";

describe("isValidIso", () => {
  it("accepts real timestamps with an offset", () => {
    for (const ok of ["2026-11-23T10:00:00+05:30", "2026-11-23T10:00:00Z", "2026-11-23T10:00:00.123Z", "2024-02-29T00:00:00Z"]) {
      expect(isValidIso(ok)).toBe(true);
    }
  });
  it("rejects impossible calendar dates, bad clocks, missing offsets and non-strings", () => {
    for (const bad of ["2026-02-30T00:00:00Z", "2026-02-29T00:00:00Z", "2026-04-31T00:00:00Z", "2026-13-01T00:00:00Z", "2026-11-23T25:00:00Z",
      "2026-11-23T10:60:00Z", "2026-11-23T10:00:60Z", "2026-11-23T10:00:00", "2026-11-23", "2026-11-23T10:00:00+25:00", "", 5, null]) {
      expect(isValidIso(bad)).toBe(false);
    }
  });
});

describe("laterIso and daysBetween", () => {
  it("compares instants, not strings", () => {
    expect(laterIso("2026-11-22T23:00:00+00:00", "2026-11-23T01:00:00+05:30")).toBe("2026-11-22T23:00:00+00:00");
    expect(laterIso(null, "2026-11-23T01:00:00Z")).toBe("2026-11-23T01:00:00Z");
    expect(laterIso(null, undefined)).toBeNull();
  });
  it("counts days", () => {
    expect(daysBetween("2026-11-01T00:00:00Z", "2026-11-15T12:00:00Z")).toBe(14.5);
  });
});
