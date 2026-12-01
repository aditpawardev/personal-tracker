import { useState } from "react";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { toMillis } from "../domain/dates";
import { DIFFICULTY_SECTION_ID, type Entry } from "../domain/types";
import { formatDateTime } from "../lib/format";
import { useStore } from "../state/store";
import { EntryFields, readEntryForm, type EntryForm } from "./EntryFields";
import { toLocalInput } from "../lib/format";

function EntryRow({ entry, sectionId }: { entry: Entry; sectionId: string }) {
  const { act } = useStore();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<EntryForm>({ points: String(entry.points), note: entry.note ?? "", when: toLocalInput(entry.studiedAt), difficulty: entry.difficulty ?? "" });
  const [error, setError] = useState<string | null>(null);
  const showDifficulty = sectionId === DIFFICULTY_SECTION_ID;

  const save = () => {
    const read = readEntryForm(form);
    if (!read.ok) return setError(read.error);
    const res = act((now) => ({
      type: "EDIT_ENTRY",
      id: entry.id,
      now,
      patch: {
        points: read.points,
        note: read.note.trim() ? read.note : null,
        studiedAt: read.studiedAt,
        ...(showDifficulty ? { difficulty: read.difficulty } : {}),
      },
    }));
    if (!res.ok) return setError(res.message);
    setEditing(false);
    setError(null);
  };

  if (editing) {
    return (
      <li className="entry entry--editing">
        <EntryFields form={form} onChange={setForm} showDifficulty={showDifficulty} nowIso={new Date().toISOString()} idPrefix={`edit-${entry.id}`} />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button className="btn btn--primary btn--small" onClick={save}>
            Save changes
          </button>
          <button className="btn btn--ghost btn--small" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      </li>
    );
  }
  return (
    <li className="entry">
      <span className="entry__icon" title={entry.source === "tick" ? "Recorded with the tick button" : "Added with the + button"}>
        {entry.source === "tick" ? <Check size={14} /> : <Plus size={14} />}
      </span>
      <span className="entry__points">+{entry.points}</span>
      <span className="entry__when">{formatDateTime(entry.studiedAt)}</span>
      {entry.difficulty && <span className={`chip chip--${entry.difficulty}`}>{entry.difficulty}</span>}
      {entry.note && <span className="entry__note">{entry.note}</span>}
      <span className="entry__actions">
        <button className="icon-btn" aria-label={`Edit entry of ${entry.points} points`} onClick={() => setEditing(true)}>
          <Pencil size={15} />
        </button>
        <button
          className="icon-btn"
          aria-label={`Delete entry of ${entry.points} points`}
          onClick={() => act((now) => ({ type: "DELETE_ENTRY", id: entry.id, now }), { undoLabel: `Deleted an entry (+${entry.points})` })}
        >
          <Trash2 size={15} />
        </button>
      </span>
    </li>
  );
}

/** Full study history of one subtopic, newest first, with edit and delete for every entry. */
export function EntryHistory({ nodeId, sectionId }: { nodeId: string; sectionId: string }) {
  const { data } = useStore();
  const entries = data.entries
    .filter((e) => e.nodeId === nodeId)
    .sort((a, b) => toMillis(b.studiedAt) - toMillis(a.studiedAt));
  if (entries.length === 0) return <p className="muted history__empty">No study entries yet.</p>;
  return (
    <ul className="history" aria-label="Study history">
      {entries.map((e) => (
        <EntryRow key={e.id} entry={e} sectionId={sectionId} />
      ))}
    </ul>
  );
}
