export type DomainErrorCode =
  | "invalid-points"
  | "invalid-name"
  | "invalid-note"
  | "invalid-date"
  | "invalid-difficulty"
  | "invalid-priority"
  | "invalid-settings"
  | "invalid-parent"
  | "unknown-node"
  | "unknown-entry"
  | "not-a-subtopic"
  | "node-archived"
  | "not-archived"
  | "not-deleted"
  | "duplicate-id"
  | "merge-invalid";

export class DomainError extends Error {
  code: DomainErrorCode;
  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}
