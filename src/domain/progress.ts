import type { ColourStops, Settings } from "./types";

/**
 * Visual width never exceeds this, so a bar can never look "complete".
 * (Points are unlimited; the exact number is always shown beside the bar.)
 */
export const MAX_VISUAL_FILL = 0.99;

export const MIN_SATURATION_K = 0.5;
export const MAX_SATURATION_K = 1000;

/** Hue (degrees) at each colour stop: red -> orange -> yellow -> green. */
const HUE_RED = 0;
const HUE_ORANGE = 28;
const HUE_YELLOW = 50;
const HUE_GREEN = 130;

/** fill = 1 - e^(-points / k): approaches 1, never needs a maximum. */
export function fillFor(points: number, k: number): number {
  if (!(k > 0) || !Number.isFinite(k)) throw new RangeError("saturation rate k must be a positive number");
  if (!(points > 0)) return 0;
  return 1 - Math.exp(-points / k);
}

/** Width actually drawn: the fill, capped just short of the full width. */
export function barWidth(fill: number): number {
  return Math.min(Math.max(fill, 0), MAX_VISUAL_FILL);
}

/**
 * Inverse of fillFor: the per-subtopic points equivalent to a given (mean) fill.
 * Used to colour aggregate bars on the same scale as subtopic bars.
 */
export function equivalentPoints(fill: number, k: number): number {
  if (!(fill > 0)) return 0;
  if (fill >= 1) return Number.POSITIVE_INFINITY;
  return -k * Math.log(1 - fill);
}

/**
 * Piecewise-linear hue for an activity level given in per-subtopic points.
 * 0 -> red, orange stop -> orange, yellow stop -> yellow, green stop (and beyond) -> green.
 */
export function colourHue(points: number, stops: ColourStops): number {
  if (!(points > 0)) return HUE_RED;
  const { orange, yellow, green } = stops;
  if (points >= green) return HUE_GREEN;
  if (points >= yellow) return lerp(HUE_YELLOW, HUE_GREEN, (points - yellow) / (green - yellow));
  if (points >= orange) return lerp(HUE_ORANGE, HUE_YELLOW, (points - orange) / (yellow - orange));
  return lerp(HUE_RED, HUE_ORANGE, points / orange);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Settings sanity check shared by the actions and the importer. Returns problems (empty = valid). */
export function validateSettings(s: Settings): string[] {
  const problems: string[] = [];
  const k = s.saturationK;
  if (!Number.isFinite(k) || k < MIN_SATURATION_K || k > MAX_SATURATION_K) {
    problems.push(`saturation rate must be between ${MIN_SATURATION_K} and ${MAX_SATURATION_K}`);
  }
  const { orange, yellow, green } = s.colourStops;
  const finite = [orange, yellow, green].every((n) => Number.isFinite(n));
  if (!finite || !(orange > 0 && orange < yellow && yellow < green && green <= 100_000)) {
    problems.push("colour stops must satisfy 0 < orange < yellow < green");
  }
  return problems;
}
