import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { applyAction, type Action } from "../domain/actions";
import { applyImport, backupFileName, createBackup, type ImportMode, type MergeSummary } from "../domain/backup";
import { DomainError } from "../domain/errors";
import { userDataSchema } from "../domain/schema";
import { syllabus } from "../domain/syllabus";
import { buildTree, type Tree } from "../domain/tree";
import type { UserData } from "../domain/types";
import { createEmptyUserData } from "../domain/userData";
import { validateSemantics } from "../domain/validate";
import { downloadText } from "../lib/download";
import {
  backupStatus, createMemoryStorage, eraseEverything, initialiseEmpty, KEYS, listSnapshots, loadData, loadMeta,
  requestPersistence, safeWrite, saveData, saveMeta, takeSnapshot,
  type AppMeta, type BackupStatus, type PersistenceResult, type SaveFailure, type Snapshot, type StorageLike,
} from "../storage/storage";
import { StorageProblem, type Problem } from "../components/StorageProblem";

export type Result = { ok: true } | { ok: false; message: string };
export interface Toast {
  id: number;
  message: string;
  tone: "info" | "error";
}
interface UndoInfo {
  label: string;
  afterRev: number;
  before: UserData;
}
export interface ActOptions {
  /** Offer an Undo for 8 seconds. */
  undoLabel?: string;
  /** Take a safety snapshot first (used before destructive changes). */
  snapshotReason?: string;
}

export interface StoreApi {
  data: UserData;
  tree: Tree;
  /** Problems found while loading that were kept, e.g. entries whose subtopic no longer exists. */
  loadWarnings: string[];
  /** The latest save failed: the change is on screen but NOT stored. Cleared by the next successful save. */
  saveFailure: SaveFailure | null;
  /** True when the user chose to continue without browser storage. Nothing is saved. */
  memoryOnly: boolean;
  act(build: (now: string) => Action, opts?: ActOptions): Result;
  undo: { label: string } | null;
  doUndo(): void;
  toasts: Toast[];
  notify(message: string, tone?: Toast["tone"]): void;
  dismissToast(id: number): void;
  backup: BackupStatus;
  exportBackup(): string;
  dismissReminder(): void;
  importData(incoming: UserData, mode: ImportMode): { ok: true; merge: MergeSummary | null } | { ok: false; message: string };
  snapshots(): Snapshot[];
  restoreSnapshot(index: number): Result;
  resetAll(): void;
  persistence: PersistenceResult | null;
  askPersistence(): void;
}

const Ctx = createContext<StoreApi | null>(null);

type Boot =
  | { kind: "ready"; data: UserData; warnings: string[]; failure: SaveFailure | null }
  | { kind: "problem"; problem: Problem };

function boot(storage: StorageLike): Boot {
  const r = loadData(storage, syllabus);
  switch (r.status) {
    case "ok":
      return { kind: "ready", data: r.data, warnings: r.warnings, failure: null };
    case "empty": {
      const { data, save } = initialiseEmpty(storage, new Date().toISOString());
      return { kind: "ready", data, warnings: [], failure: save.ok ? null : save };
    }
    case "corrupt":
      return { kind: "problem", problem: { kind: "corrupt", raw: r.raw, errors: r.errors } };
    case "newer-schema":
      return { kind: "problem", problem: { kind: "newer", version: r.foundVersion } };
    case "unavailable":
      return { kind: "problem", problem: { kind: "unavailable", message: r.message } };
  }
}

export function StoreProvider({ storage: initialStorage, children }: { storage: StorageLike; children: ReactNode }) {
  const [storage, setStorage] = useState(initialStorage);
  const [memoryOnly, setMemoryOnly] = useState(false);
  const [state, setState] = useState<Boot>(() => boot(initialStorage));

  if (state.kind === "problem") {
    return (
      <StorageProblem
        problem={state.problem}
        onStartFresh={() => {
          if (state.problem.kind === "corrupt") {
            // keep the unreadable text under a separate key before starting over
            safeWrite(storage, KEYS.corrupt, state.problem.raw);
          }
          const { data, save } = initialiseEmpty(storage, new Date().toISOString());
          setState({ kind: "ready", data, warnings: [], failure: save.ok ? null : save });
        }}
        onContinueWithoutSaving={() => {
          const mem = createMemoryStorage();
          setStorage(mem);
          setMemoryOnly(true);
          setState({ kind: "ready", data: createEmptyUserData(new Date().toISOString()), warnings: [], failure: null });
        }}
      />
    );
  }
  return (
    <ReadyStore storage={storage} memoryOnly={memoryOnly} initial={state.data} warnings={state.warnings} initialFailure={state.failure}>
      {children}
    </ReadyStore>
  );
}

function ReadyStore(props: {
  storage: StorageLike;
  memoryOnly: boolean;
  initial: UserData;
  warnings: string[];
  initialFailure: SaveFailure | null;
  children: ReactNode;
}) {
  const { storage, memoryOnly, initial } = props;
  const [data, setData] = useState(initial);
  const dataRef = useRef(initial);
  const [saveFailure, setSaveFailure] = useState<SaveFailure | null>(props.initialFailure);
  const [meta, setMeta] = useState<AppMeta>(() => loadMeta(storage));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [undo, setUndo] = useState<UndoInfo | null>(null);
  const [persistence, setPersistence] = useState<PersistenceResult | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toastSeq = useRef(0);
  const tree = useMemo(() => buildTree(syllabus, data), [data]);

  const notify = useCallback((message: string, tone: Toast["tone"] = "info") => {
    const id = ++toastSeq.current;
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 8000 : 4000);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  /** Make `next` the current data and save it. A failed save is shown, never ignored. */
  const commit = useCallback(
    (next: UserData) => {
      dataRef.current = next;
      setData(next);
      const res = saveData(storage, next);
      setSaveFailure(res.ok ? null : res);
    },
    [storage],
  );

  const act = useCallback<StoreApi["act"]>(
    (build, opts = {}) => {
      const now = new Date().toISOString();
      const before = dataRef.current;
      try {
        const next = applyAction(syllabus, before, build(now));
        if (opts.snapshotReason) {
          const snap = takeSnapshot(storage, before, opts.snapshotReason, now);
          if (!snap.ok) notify(`Could not store a safety snapshot first: ${snap.message}`, "error");
        }
        commit(next);
        if (opts.undoLabel) {
          clearTimeout(undoTimer.current);
          setUndo({ label: opts.undoLabel, afterRev: next.rev, before });
          undoTimer.current = setTimeout(() => setUndo(null), 8000);
        }
        return { ok: true };
      } catch (e) {
        if (e instanceof DomainError) return { ok: false, message: e.message };
        console.error(e);
        return { ok: false, message: `Something went wrong: ${(e as Error).message}` };
      }
    },
    [commit, notify, storage],
  );

  const doUndo = useCallback(() => {
    if (!undo) return;
    clearTimeout(undoTimer.current);
    if (dataRef.current.rev !== undo.afterRev) {
      setUndo(null);
      notify("Can't undo: other changes were made since.");
      return;
    }
    commit(applyAction(syllabus, dataRef.current, { type: "REPLACE_DATA", data: undo.before, now: new Date().toISOString() }));
    setUndo(null);
    notify("Undone.");
  }, [commit, notify, undo]);

  const exportBackup = useCallback(() => {
    const now = new Date().toISOString();
    const filename = backupFileName(now);
    downloadText(filename, JSON.stringify(createBackup(syllabus, dataRef.current, now), null, 2));
    const nextMeta = { ...meta, lastBackupAt: now };
    setMeta(nextMeta);
    const res = saveMeta(storage, nextMeta);
    if (!res.ok) notify("The backup file was downloaded, but the backup date could not be remembered.", "error");
    return filename;
  }, [meta, notify, storage]);

  const dismissReminder = useCallback(() => {
    const next = { ...meta, reminderDismissedAt: new Date().toISOString() };
    setMeta(next);
    saveMeta(storage, next);
  }, [meta, storage]);

  const importData = useCallback<StoreApi["importData"]>(
    (incoming, mode) => {
      const now = new Date().toISOString();
      const before = dataRef.current;
      try {
        const out = applyImport(syllabus, before, incoming, mode, now);
        const snap = takeSnapshot(storage, before, mode === "replace" ? "Before replacing data with an import" : "Before merging an import", now);
        if (!snap.ok) notify(`Could not store a safety snapshot first: ${snap.message}`, "error");
        commit(applyAction(syllabus, before, { type: "REPLACE_DATA", data: out.data, now }));
        return { ok: true, merge: out.merge };
      } catch (e) {
        return { ok: false, message: e instanceof DomainError ? e.message : `Import failed: ${(e as Error).message}` };
      }
    },
    [commit, notify, storage],
  );

  const snapshots = useCallback(() => listSnapshots(storage), [storage]);

  const restoreSnapshot = useCallback<StoreApi["restoreSnapshot"]>(
    (index) => {
      const snap = listSnapshots(storage)[index];
      if (!snap) return { ok: false, message: "That snapshot no longer exists." };
      const parsed = userDataSchema.safeParse(snap.data);
      if (!parsed.success || validateSemantics(syllabus, parsed.data as UserData).errors.length > 0) {
        return { ok: false, message: "That snapshot is damaged and cannot be restored." };
      }
      const now = new Date().toISOString();
      takeSnapshot(storage, dataRef.current, "Before restoring a snapshot", now);
      commit(applyAction(syllabus, dataRef.current, { type: "REPLACE_DATA", data: parsed.data as UserData, now }));
      return { ok: true };
    },
    [commit, storage],
  );

  const resetAll = useCallback(() => {
    eraseEverything(storage);
    clearTimeout(undoTimer.current);
    setUndo(null);
    setMeta({});
    const fresh = createEmptyUserData(new Date().toISOString());
    dataRef.current = fresh;
    setData(fresh);
    const res = saveData(storage, fresh);
    setSaveFailure(res.ok ? null : res);
  }, [storage]);

  const askPersistence = useCallback(() => {
    const nav = typeof navigator !== "undefined" ? navigator.storage : undefined;
    void requestPersistence(nav).then(setPersistence);
  }, []);
  useEffect(() => {
    if (!memoryOnly) askPersistence();
  }, [askPersistence, memoryOnly]);

  // Pick up changes made in another tab of this app.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEYS.data || e.newValue === null) return;
      const r = loadData(storage, syllabus);
      if (r.status === "ok" && r.data.rev > dataRef.current.rev) {
        dataRef.current = r.data;
        setData(r.data);
        notify("Updated with changes made in another tab.");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [notify, storage]);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const nowIso = new Date().toISOString();
  const value = useMemo<StoreApi>(
    () => ({
      data, tree, loadWarnings: props.warnings, saveFailure, memoryOnly, act,
      undo: undo ? { label: undo.label } : null, doUndo, toasts, notify, dismissToast,
      backup: backupStatus(meta, data, nowIso), exportBackup, dismissReminder, importData,
      snapshots, restoreSnapshot, resetAll, persistence, askPersistence,
    }),
    // nowIso changes every render on purpose so the backup age stays current
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, tree, props.warnings, saveFailure, memoryOnly, act, undo, doUndo, toasts, notify, dismissToast, meta, exportBackup, dismissReminder, importData, snapshots, restoreSnapshot, resetAll, persistence, askPersistence],
  );
  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
}

export function useStore(): StoreApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore must be used inside <StoreProvider>");
  return v;
}
