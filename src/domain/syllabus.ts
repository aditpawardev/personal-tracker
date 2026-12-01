import raw from "../data/syllabus.json";
import type { Syllabus } from "./types";

/**
 * The frozen syllabus, generated from the agreed sources by scripts/generate-syllabus.py
 * and verified by scripts/verify-syllabus.py. Node IDs are permanent: never regenerate or
 * rename them (tests/syllabus.test.ts enforces this against src/data/syllabus.ids.json).
 */
export const syllabus = raw as unknown as Syllabus;
