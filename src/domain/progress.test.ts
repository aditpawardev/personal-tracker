import { describe, expect, it } from "vitest";
import { barWidth, colourHue, equivalentPoints, fillFor, MAX_VISUAL_FILL, validateSettings } from "./progress";
import { DEFAULT_SETTINGS } from "./types";

const STOPS = { orange: 3, yellow: 6, green: 10 };

describe("fillFor", () => {
  it("is 0 for no points", () => {
    expect(fillFor(0, 10)).toBe(0);
    expect(fillFor(-5, 10)).toBe(0);
  });
  it("approaches 1 with the documented curve (k = 10)", () => {
    expect(fillFor(7, 10)).toBeCloseTo(0.5034, 3);
    expect(fillFor(10, 10)).toBeCloseTo(0.6321, 3);
    expect(fillFor(30, 10)).toBeCloseTo(0.9502, 3);
  });
  it("keeps increasing with every extra point and accepts unlimited points", () => {
    let prev = 0;
    for (const p of [1, 2, 5, 10, 50, 100]) {
      const f = fillFor(p, 10);
      expect(f).toBeGreaterThan(prev);
      expect(f).toBeLessThan(1);
      prev = f;
    }
    // Beyond ~370 points floating point rounds the fill to exactly 1; that is why barWidth() caps the drawn width.
    for (const p of [500, 10_000, 1_000_000]) {
      expect(fillFor(p, 10)).toBeGreaterThanOrEqual(prev);
      expect(fillFor(p, 10)).toBeLessThanOrEqual(1);
    }
  });
  it("a larger k saturates more slowly", () => {
    expect(fillFor(10, 20)).toBeLessThan(fillFor(10, 10));
  });
  it("rejects a non-positive rate", () => {
    expect(() => fillFor(5, 0)).toThrow();
    expect(() => fillFor(5, -1)).toThrow();
    expect(() => fillFor(5, Number.NaN)).toThrow();
  });
});

describe("barWidth", () => {
  it("never draws a full bar, however many points", () => {
    expect(barWidth(fillFor(1_000_000, 10))).toBe(MAX_VISUAL_FILL);
    expect(barWidth(1)).toBe(MAX_VISUAL_FILL);
  });
  it("leaves smaller fills alone and clamps negatives", () => {
    expect(barWidth(0.5)).toBe(0.5);
    expect(barWidth(-1)).toBe(0);
  });
});

describe("equivalentPoints", () => {
  it("inverts fillFor", () => {
    expect(equivalentPoints(fillFor(7, 10), 10)).toBeCloseTo(7, 6);
    expect(equivalentPoints(0, 10)).toBe(0);
    expect(equivalentPoints(1, 10)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("colourHue", () => {
  it("is red with no activity", () => {
    expect(colourHue(0, STOPS)).toBe(0);
  });
  it("hits orange, yellow and green exactly at the stops", () => {
    expect(colourHue(3, STOPS)).toBe(28);
    expect(colourHue(6, STOPS)).toBe(50);
    expect(colourHue(10, STOPS)).toBe(130);
  });
  it("blends smoothly between stops and stays green beyond", () => {
    expect(colourHue(1.5, STOPS)).toBe(14);
    expect(colourHue(8, STOPS)).toBeCloseTo(90, 6);
    expect(colourHue(500, STOPS)).toBe(130);
    expect(colourHue(Number.POSITIVE_INFINITY, STOPS)).toBe(130);
  });
  it("follows adjusted thresholds", () => {
    expect(colourHue(20, { orange: 5, yellow: 20, green: 40 })).toBe(50);
  });
});

describe("validateSettings", () => {
  it("accepts the defaults", () => {
    expect(validateSettings(DEFAULT_SETTINGS)).toEqual([]);
  });
  it("rejects a bad rate", () => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, saturationK: 0 })).toHaveLength(1);
    expect(validateSettings({ ...DEFAULT_SETTINGS, saturationK: 5000 })).toHaveLength(1);
    expect(validateSettings({ ...DEFAULT_SETTINGS, saturationK: Number.NaN })).toHaveLength(1);
  });
  it("rejects stops that are not strictly increasing", () => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, colourStops: { orange: 6, yellow: 6, green: 10 } })).toHaveLength(1);
    expect(validateSettings({ ...DEFAULT_SETTINGS, colourStops: { orange: 0, yellow: 6, green: 10 } })).toHaveLength(1);
    expect(validateSettings({ ...DEFAULT_SETTINGS, colourStops: { orange: 3, yellow: 2, green: 10 } })).toHaveLength(1);
  });
});
