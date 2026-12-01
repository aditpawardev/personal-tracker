import { useState, type ReactNode } from "react";
import { parseBackup, importImpact, type ImportMode, type ParseResult } from "../domain/backup";
import { DestructiveDialog } from "../components/DestructiveDialog";
import { ProgressBar } from "../components/ProgressBar";
import { dataLossSummary, archivedNodes, type LeafNode, type TopicNode } from "../domain/tree";
import { fillFor, validateSettings } from "../domain/progress";
import { syllabus } from "../domain/syllabus";
import { DEFAULT_SETTINGS, type Settings } from "../domain/types";
import { formatDate, formatDateTime, plural } from "../lib/format";
import { readFileText } from "../lib/download";
import { hueForPoints } from "../lib/viz";
import { PERSISTENCE_NOTE, SYNC_NOTICE } from "../messages";
import { useStore } from "../state/store";
import { useUi } from "../state/ui";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings__section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

// ------------------------------------------------------------------ backup

function BackupSection() {
  const { backup, exportBackup, snapshots, restoreSnapshot, notify } = useStore();
  const snaps = snapshots();
  return (
    <Section title="Backup and restore">
      <p>{SYNC_NOTICE}</p>
      <p>
        {backup.lastBackupAt ? (
          <>
            <strong>Last backup:</strong> {formatDateTime(backup.lastBackupAt)} ({backup.daysSince} days ago).
          </>
        ) : (
          <>
            <strong>No backup has been exported from this browser yet.</strong>
          </>
        )}
      </p>
      <button className="btn btn--primary" onClick={() => notify(`Backup saved as ${exportBackup()}`)}>
        Export backup (JSON)
      </button>
      <ImportBackup />
      {snaps.length > 0 && (
        <>
          <h3>Safety snapshots</h3>
          <p className="muted">Taken automatically before imports, restores and permanent deletions. The newest three are kept.</p>
          <ul className="plain">
            {snaps.map((s, i) => (
              <li key={s.takenAt + i}>
                {s.reason} · {formatDateTime(s.takenAt)} · {plural(s.data.entries.length, "entry", "entries")}{" "}
                <button
                  className="btn btn--small"
                  onClick={() => {
                    const r = restoreSnapshot(i);
                    notify(r.ok ? "Snapshot restored." : r.message, r.ok ? "info" : "error");
                  }}
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

function ImportBackup() {
  const { data, importData, notify } = useStore();
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [fileName, setFileName] = useState("");
  const [mode, setMode] = useState<ImportMode>("replace");
  const [confirm, setConfirm] = useState(false);

  const impact = parsed?.ok ? importImpact(data, parsed.data, mode) : null;

  const run = () => {
    if (!parsed?.ok) return;
    const res = importData(parsed.data, mode);
    if (!res.ok) return notify(res.message, "error");
    notify(
      res.merge
        ? `Merged: ${res.merge.entriesAdded} entries added, ${res.merge.entriesUpdated} updated.${res.merge.warnings.length ? ` ${res.merge.warnings[0]}` : ""}`
        : "Backup restored.",
    );
    setParsed(null);
    setFileName("");
  };

  return (
    <div className="stack">
      <h3>Import a backup</h3>
      <label className="btn" htmlFor="import-file">
        Choose a backup file…
      </label>
      <input
        id="import-file"
        className="sr-only"
        type="file"
        accept="application/json,.json"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setFileName(file.name);
          try {
            setParsed(parseBackup(await readFileText(file), syllabus));
          } catch (err) {
            setParsed({ ok: false, errors: [(err as Error).message] });
          }
        }}
      />
      {parsed && !parsed.ok && (
        <div className="error" role="alert">
          <strong>{fileName} cannot be imported.</strong>
          <ul>
            {parsed.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {parsed?.ok && impact && (
        <div className="preview">
          <p>
            <strong>{fileName}</strong> contains {plural(parsed.summary.entries, "entry", "entries")} ({parsed.summary.points.toLocaleString()} points)
            {parsed.summary.firstStudiedAt && parsed.summary.lastStudiedAt && <>, studied between {formatDate(parsed.summary.firstStudiedAt)} and {formatDate(parsed.summary.lastStudiedAt)}</>}, plus{" "}
            {plural(parsed.summary.customTopics, "custom topic")} and {plural(parsed.summary.customSubtopics, "custom subtopic")}.
          </p>
          {parsed.warnings.map((w) => (
            <p key={w} className="muted">
              ⚠ {w}
            </p>
          ))}
          <fieldset className="radios">
            <legend>How should it be imported?</legend>
            <label>
              <input type="radio" name="mode" checked={mode === "replace"} onChange={() => setMode("replace")} /> Replace everything with this backup
            </label>
            <label>
              <input type="radio" name="mode" checked={mode === "merge"} onChange={() => setMode("merge")} /> Merge into my current data (adds what is missing; never deletes)
            </label>
          </fieldset>
          {mode === "replace" && impact.destructive && (
            <p className="warn">
              Replacing will discard your current data that is not in this backup: {plural(impact.entriesLost, "entry", "entries")} ({impact.pointsLost.toLocaleString()} points)
              {impact.customNodesLost > 0 && <> and {plural(impact.customNodesLost, "custom item")}</>}.
            </p>
          )}
          <button className="btn btn--primary" onClick={() => (mode === "replace" && impact.destructive ? setConfirm(true) : run())}>
            {mode === "replace" ? "Replace my data" : "Merge into my data"}
          </button>
        </div>
      )}
      {confirm && impact && (
        <DestructiveDialog title="Replace your data?" confirmLabel="Replace my data" onConfirm={run} onClose={() => setConfirm(false)}>
          <p>
            This removes {plural(impact.entriesLost, "entry", "entries")} ({impact.pointsLost.toLocaleString()} points) that are not in the backup. A safety snapshot is taken first, but exporting a backup is safer.
          </p>
        </DestructiveDialog>
      )}
    </div>
  );
}

// -------------------------------------------------------------- appearance

function AppearanceSection() {
  const { ui, setTheme } = useUi();
  return (
    <Section title="Appearance">
      <label className="field">
        <span>Theme</span>
        <select value={ui.theme ?? "system"} onChange={(e) => setTheme(e.target.value === "system" ? null : (e.target.value as "light" | "dark"))}>
          <option value="system">Follow my device</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
    </Section>
  );
}

// ---------------------------------------------------------------- progress bars

function BarsSection() {
  const { data, act, notify } = useStore();
  const s = data.settings;
  const [k, setK] = useState(String(s.saturationK));
  const [orange, setOrange] = useState(String(s.colourStops.orange));
  const [yellow, setYellow] = useState(String(s.colourStops.yellow));
  const [green, setGreen] = useState(String(s.colourStops.green));
  const [error, setError] = useState<string | null>(null);

  const draft: Settings = { saturationK: Number(k), colourStops: { orange: Number(orange), yellow: Number(yellow), green: Number(green) } };
  const problems = [k, orange, yellow, green].some((v) => v.trim() === "" || Number.isNaN(Number(v))) ? ["Enter numbers in every box."] : validateSettings(draft);
  const preview = problems.length === 0 ? draft : s;

  const save = () => {
    const res = act((now) => ({ type: "UPDATE_SETTINGS", settings: draft, now }));
    if (!res.ok) return setError(res.message);
    setError(null);
    notify("Progress bar settings saved.");
  };
  const reset = () => {
    setK(String(DEFAULT_SETTINGS.saturationK));
    setOrange(String(DEFAULT_SETTINGS.colourStops.orange));
    setYellow(String(DEFAULT_SETTINGS.colourStops.yellow));
    setGreen(String(DEFAULT_SETTINGS.colourStops.green));
  };

  return (
    <Section title="Progress bars">
      <p className="muted">
        A bar grows as <code>1 − e^(−points ÷ rate)</code>: quickly at first, then ever more slowly, and never to the end. Points have no limit; the number is always shown.
      </p>
      <div className="fields fields--row">
        <label className="field">
          <span>Saturation rate</span>
          <input inputMode="decimal" value={k} onChange={(e) => setK(e.target.value)} />
          <small>Points for a bar to reach about 63%. Larger = slower.</small>
        </label>
        <label className="field">
          <span>Orange at (points)</span>
          <input inputMode="decimal" value={orange} onChange={(e) => setOrange(e.target.value)} />
        </label>
        <label className="field">
          <span>Yellow at (points)</span>
          <input inputMode="decimal" value={yellow} onChange={(e) => setYellow(e.target.value)} />
        </label>
        <label className="field">
          <span>Green at (points)</span>
          <input inputMode="decimal" value={green} onChange={(e) => setGreen(e.target.value)} />
        </label>
      </div>
      <ul className="plain preview-bars" aria-label="Preview">
        {[0, 1, 3, 6, 10, 20, 50].map((p) => (
          <li key={p}>
            <span className="preview-bars__label">{p} pts</span>
            <ProgressBar fill={fillFor(p, preview.saturationK)} hue={hueForPoints(p, preview)} label={`${p} points preview`} thin />
          </li>
        ))}
      </ul>
      {(problems.length > 0 || error) && (
        <p className="error" role="alert">
          {error ?? problems.join(" ")}
        </p>
      )}
      <div className="row">
        <button className="btn btn--primary" disabled={problems.length > 0} onClick={save}>
          Save
        </button>
        <button className="btn btn--ghost" onClick={reset}>
          Reset to defaults
        </button>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ archive

function nameOfSyllabusNode(id: string): string {
  for (const s of syllabus.sections)
    for (const t of s.topics) {
      if (t.id === id) return t.name;
      for (const st of t.subtopics) if (st.id === id) return `${st.name} (${t.name})`;
    }
  return id;
}

function ArchiveSection() {
  const { tree, data, act, notify } = useStore();
  const [target, setTarget] = useState<TopicNode | LeafNode | null>(null);
  const archived = archivedNodes(tree);
  const deleted = Object.entries(data.overrides).filter(([, o]) => o.deletedAt);
  const loss = target ? dataLossSummary(tree, target.id) : null;

  return (
    <Section title="Archived items">
      <p className="muted">Archived items are hidden from the tracker but keep every entry and point. Restore them any time. Only archived items can be deleted permanently.</p>
      {archived.length === 0 ? (
        <p>Nothing is archived.</p>
      ) : (
        <ul className="plain">
          {archived.map((n) => {
            const pts = n.kind === "topic" ? n.subtopics.reduce((x, l) => x + l.points, 0) : n.points;
            const ent = n.kind === "topic" ? n.subtopics.reduce((x, l) => x + l.entryCount, 0) : n.entryCount;
            return (
              <li key={n.id}>
                <strong>{n.name}</strong> <span className="muted">· {n.kind === "topic" ? "main topic" : "subtopic"} · {pts} pts · {plural(ent, "entry", "entries")}</span>{" "}
                <button className="btn btn--small" onClick={() => act((now) => ({ type: "RESTORE_NODE", nodeId: n.id, now }))}>
                  Restore
                </button>{" "}
                <button className="btn btn--small btn--danger" onClick={() => setTarget(n)}>
                  Delete permanently…
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {deleted.length > 0 && (
        <>
          <h3>Deleted syllabus items</h3>
          <p className="muted">These were permanently deleted. Restoring brings the item back empty; its old entries cannot be recovered.</p>
          <ul className="plain">
            {deleted.map(([id]) => (
              <li key={id}>
                {nameOfSyllabusNode(id)}{" "}
                <button className="btn btn--small" onClick={() => act((now) => ({ type: "RESTORE_SYLLABUS_NODE", nodeId: id, now }))}>
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {target && loss && (
        <DestructiveDialog
          title={`Permanently delete “${target.name}”?`}
          confirmLabel="Delete permanently"
          onClose={() => setTarget(null)}
          onConfirm={() => {
            const res = act((now) => ({ type: "DELETE_NODE_PERMANENTLY", nodeId: target.id, now }), { snapshotReason: `Before permanently deleting “${target.name}”` });
            notify(res.ok ? `Deleted “${target.name}”.` : res.message, res.ok ? "info" : "error");
          }}
        >
          <p>This cannot be undone. You will lose:</p>
          <ul>
            {loss.kind === "topic" && <li>1 main topic and {plural(loss.subtopics, "subtopic")}</li>}
            {loss.kind === "subtopic" && <li>1 subtopic</li>}
            <li>
              {plural(loss.entries, "study entry", "study entries")} ({loss.points.toLocaleString()} points)
            </li>
          </ul>
          <p className="muted">Consider keeping it archived instead. Archived items cost nothing and can always be restored.</p>
        </DestructiveDialog>
      )}
    </Section>
  );
}

function OrphansSection() {
  const { tree, act } = useStore();
  if (tree.orphanEntries.length === 0) return null;
  const pts = tree.orphanEntries.reduce((n, e) => n + e.points, 0);
  return (
    <Section title="Entries without a subtopic">
      <p>
        {plural(tree.orphanEntries.length, "entry", "entries")} ({pts} points) belong to subtopics that no longer exist, for example after a syllabus change or an import. They are kept, but are not counted anywhere until you decide.
      </p>
      <ul className="plain">
        {tree.orphanEntries.map((e) => (
          <li key={e.id}>
            +{e.points} · {formatDateTime(e.studiedAt)} · <code>{e.nodeId}</code>{" "}
            <button className="btn btn--small btn--danger" onClick={() => act((now) => ({ type: "DELETE_ENTRY", id: e.id, now }), { undoLabel: "Deleted an entry" })}>
              Delete
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ------------------------------------------------------------------ storage + reset

function StorageSection() {
  const { persistence, askPersistence, memoryOnly, data } = useStore();
  return (
    <Section title="Where your data lives">
      <p>{SYNC_NOTICE}</p>
      <p>
        {memoryOnly
          ? "Browser storage is unavailable: nothing is being saved."
          : persistence?.persisted === true
            ? "This browser says it has marked the site's storage as persistent, which makes automatic clearing less likely."
            : persistence?.supported === false
              ? "This browser does not offer a way to request persistent storage."
              : "This browser has not marked the site's storage as persistent."}{" "}
        {PERSISTENCE_NOTE}
      </p>
      <button className="btn" onClick={askPersistence}>
        Ask the browser again
      </button>
      <p className="muted">
        Data format {data.schemaVersion} · syllabus version {syllabus.syllabusVersion} · created {formatDate(data.createdAt)}
      </p>
    </Section>
  );
}

function ResetSection() {
  const { resetAll, notify } = useStore();
  const { reset } = useUi();
  const [open, setOpen] = useState(false);
  return (
    <Section title="Reset">
      <p>Erase all progress, custom topics, settings, snapshots and preferences from this browser.</p>
      <button className="btn btn--danger" onClick={() => setOpen(true)}>
        Reset all data…
      </button>
      {open && (
        <DestructiveDialog
          title="Reset all data?"
          confirmLabel="Erase everything"
          requireText="RESET"
          onClose={() => setOpen(false)}
          onConfirm={() => {
            resetAll();
            reset();
            notify("All data was erased.");
          }}
        >
          <p>This permanently erases everything this app has stored in this browser, including your safety snapshots. It cannot be undone.</p>
        </DestructiveDialog>
      )}
    </Section>
  );
}

export function SettingsPage() {
  return (
    <div className="page settings">
      <h1>Settings</h1>
      <BackupSection />
      <BarsSection />
      <AppearanceSection />
      <ArchiveSection />
      <OrphansSection />
      <StorageSection />
      <ResetSection />
    </div>
  );
}
