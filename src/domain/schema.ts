import { z } from "zod";
import { isValidIso } from "./dates";
import { validateSettings } from "./progress";
import {
  APP_ID,
  DIFFICULTIES,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  PRIORITIES,
} from "./types";

const iso = z.string().refine(isValidIso, { message: "must be an ISO 8601 date-time with an offset (e.g. 2026-11-23T09:30:00+05:30)" });
const id = z.string().min(1).max(300);
const name = z.string().min(1).max(MAX_NAME_LENGTH);

export const settingsSchema = z
  .object({
    saturationK: z.number().finite(),
    colourStops: z.object({ orange: z.number().finite(), yellow: z.number().finite(), green: z.number().finite() }).strict(),
  })
  .strict()
  .superRefine((s, ctx) => {
    for (const problem of validateSettings(s)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
  });

export const entrySchema = z
  .object({
    id,
    nodeId: id,
    points: z.number().int({ message: "points must be a whole number" }).min(1, { message: "points must be at least 1" }).safe(),
    note: z.string().max(MAX_NOTE_LENGTH).optional(),
    difficulty: z.enum(DIFFICULTIES).optional(),
    source: z.enum(["tick", "plus"]),
    studiedAt: iso,
    createdAt: iso,
    updatedAt: iso,
  })
  .strict();

export const overrideSchema = z
  .object({
    name: name.optional(),
    priority: z.enum(PRIORITIES).optional(),
    archivedAt: iso.optional(),
    deletedAt: iso.optional(),
    updatedAt: iso,
  })
  .strict();

export const customNodeSchema = z
  .object({
    id,
    kind: z.enum(["topic", "subtopic"]),
    parentId: id,
    name,
    priority: z.enum(PRIORITIES).optional(),
    archivedAt: iso.optional(),
    createdAt: iso,
    updatedAt: iso,
  })
  .strict();

export const userDataSchema = z
  .object({
    appId: z.literal(APP_ID),
    schemaVersion: z.number().int().min(1),
    rev: z.number().int().min(0),
    createdAt: iso,
    updatedAt: iso,
    settings: settingsSchema,
    overrides: z.record(z.string(), overrideSchema),
    customNodes: z.array(customNodeSchema),
    entries: z.array(entrySchema),
  })
  .strict();

export const BACKUP_FORMAT = "placement-tracker-backup" as const;

/** Envelope checked before the payload is migrated and validated. */
export const backupEnvelopeSchema = z
  .object({
    format: z.literal(BACKUP_FORMAT),
    appId: z.literal(APP_ID),
    schemaVersion: z.number().int().min(1),
    exportedAt: iso,
    syllabusVersion: z.number().int().min(1),
    data: z.unknown(),
  })
  .strict();

export function formatZodIssues(error: z.ZodError, limit = 20): string[] {
  const lines = error.issues.slice(0, limit).map((i) => `${i.path.length ? i.path.join(".") : "(root)"}: ${i.message}`);
  if (error.issues.length > limit) lines.push(`… and ${error.issues.length - limit} more problems`);
  return lines;
}
