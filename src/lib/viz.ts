import { colourHue, equivalentPoints } from "../domain/progress";
import type { Settings } from "../domain/types";

/** Bar colour for a single subtopic, from its points. */
export function hueForPoints(points: number, settings: Settings): number {
  return colourHue(points, settings.colourStops);
}

/** Bar colour for an aggregate (topic / section / overall), from its mean fill. */
export function hueForMeanFill(meanFill: number, settings: Settings): number {
  return colourHue(equivalentPoints(meanFill, settings.saturationK), settings.colourStops);
}

export const SECTION_COLOURS: Record<string, string> = {
  aptitude: "#4f7cff",
  dsa: "#9b6bff",
  gk: "#1fa8a0",
  "tech-interview": "#d98c2b",
};
export const SECTION_SHORT_NAMES: Record<string, string> = {
  aptitude: "Aptitude",
  dsa: "DSA",
  gk: "GK",
  "tech-interview": "Tech & Interview",
};
export const sectionColour = (id: string) => SECTION_COLOURS[id] ?? "#8a8f98";
export const sectionShortName = (id: string, fallback: string) => SECTION_SHORT_NAMES[id] ?? fallback;
