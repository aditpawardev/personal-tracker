import { APP_ID, DEFAULT_SETTINGS, SCHEMA_VERSION, type UserData } from "./types";

export function createEmptyUserData(now: string): UserData {
  return {
    appId: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    rev: 0,
    createdAt: now,
    updatedAt: now,
    settings: structuredClone(DEFAULT_SETTINGS),
    overrides: {},
    customNodes: [],
    entries: [],
  };
}

export function totalsOf(data: UserData): { entries: number; points: number } {
  let points = 0;
  for (const e of data.entries) points += e.points;
  return { entries: data.entries.length, points };
}
