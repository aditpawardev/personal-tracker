import { useState } from "react";
import { DIFFICULTY_SECTION_ID } from "../domain/types";
import { newId } from "../domain/ids";
import { useStore } from "../state/store";
import { Dialog } from "./Dialog";
import { EntryFields, newEntryForm, readEntryForm, type EntryForm } from "./EntryFields";

/** The "+" dialog: custom points, optional note, editable date/time, optional difficulty (DSA only). */
export function AddProgressDialog(props: { nodeId: string; name: string; sectionId: string; onClose(): void }) {
  const { act } = useStore();
  const [nowIso] = useState(() => new Date().toISOString());
  const [form, setForm] = useState<EntryForm>(() => newEntryForm(nowIso));
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const read = readEntryForm(form);
    if (!read.ok) return setError(read.error);
    const res = act(
      (now) => ({
        type: "ADD_ENTRY",
        id: newId("e"),
        nodeId: props.nodeId,
        points: read.points,
        source: "plus",
        studiedAt: read.studiedAt,
        now,
        ...(read.note.trim() ? { note: read.note } : {}),
        ...(read.difficulty ? { difficulty: read.difficulty } : {}),
      }),
      { undoLabel: `+${read.points} on ${props.name}` },
    );
    if (!res.ok) return setError(res.message);
    props.onClose();
  };

  return (
    <Dialog
      title={`Add progress: ${props.name}`}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={props.onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" onClick={submit}>
            Add points
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <EntryFields form={form} onChange={setForm} showDifficulty={props.sectionId === DIFFICULTY_SECTION_ID} nowIso={nowIso} idPrefix="add" />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
