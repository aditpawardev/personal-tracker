import { describe, expect, it } from "vitest";
import { fillFor } from "../domain/progress";
import { DEFAULT_SETTINGS } from "../domain/types";
import { hueForMeanFill, hueForPoints } from "./viz";

describe("bar colours", () => {
  it("subtopic hue follows its points", () => {
    expect(hueForPoints(0, DEFAULT_SETTINGS)).toBe(0);
    expect(hueForPoints(3, DEFAULT_SETTINGS)).toBe(28);
    expect(hueForPoints(10, DEFAULT_SETTINGS)).toBe(130);
  });
  it("an aggregate whose mean fill equals a subtopic's fill gets the same colour", () => {
    for (const p of [1, 3, 6, 8, 10, 25]) {
      expect(hueForMeanFill(fillFor(p, 10), DEFAULT_SETTINGS)).toBeCloseTo(hueForPoints(p, DEFAULT_SETTINGS), 6);
    }
    expect(hueForMeanFill(1, DEFAULT_SETTINGS)).toBe(130);
    expect(hueForMeanFill(0, DEFAULT_SETTINGS)).toBe(0);
  });
});
