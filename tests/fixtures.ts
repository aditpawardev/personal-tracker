import { expect } from "vitest";
import { createEmptyUserData } from "../src/domain/userData";
import type { Syllabus, UserData } from "../src/domain/types";

export const NOW = "2026-11-23T10:00:00+05:30";

/** A tiny syllabus for focused unit tests (the real one is covered in syllabus.test.ts). */
export const FIXTURE: Syllabus = {
  syllabusVersion: 1,
  sections: [
    {
      id: "aptitude", name: "Aptitude", source: "docx", groups: [],
      topics: [
        { id: "aptitude/quant", name: "Quant", groupId: null, sourceLabels: [], notes: [],
          subtopics: [{ id: "aptitude/quant/pct", name: "Percentages" }, { id: "aptitude/quant/log", name: "Logarithms" }, { id: "aptitude/quant/avg", name: "Average" }] },
        { id: "aptitude/verbal", name: "Verbal", groupId: null, sourceLabels: [], notes: [],
          subtopics: [{ id: "aptitude/verbal/syn", name: "Synonyms" }, { id: "aptitude/verbal/ant", name: "Antonyms" }] },
      ],
    },
    {
      id: "dsa", name: "DSA", source: "docx", groups: [],
      topics: [
        { id: "dsa/arrays", name: "Arrays", groupId: null, sourceLabels: ["P1 – Essential"], notes: [{ text: "a read-only note", placement: "before" }],
          subtopics: [{ id: "dsa/arrays/two-sum", name: "Two Sum" }, { id: "dsa/arrays/kadane", name: "Kadane's Algorithm" }] },
      ],
    },
  ],
};

export function emptyData(): UserData {
  return createEmptyUserData(NOW);
}

export function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj as object)) deepFreeze(v);
  }
  return obj;
}

let counter = 0;
export function nextId(prefix = "e"): string {
  counter += 1;
  return `${prefix}_t${counter}`;
}

/** Assert that selected fields of an object have the given values. */
export function expectFields(actual: unknown, shape: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(shape)) {
    expect((actual as Record<string, unknown>)[key]).toEqual(value);
  }
}
