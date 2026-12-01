import { useState } from "react";
import type { Result } from "../state/store";
import { Dialog } from "./Dialog";

/** One text box: rename something, or name a new topic or subtopic. */
export function NameDialog(props: { title: string; label: string; initial?: string; submitLabel: string; onSubmit(name: string): Result; onClose(): void }) {
  const [name, setName] = useState(props.initial ?? "");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const res = props.onSubmit(name);
    if (!res.ok) return setError(res.message);
    props.onClose();
  };
  return (
    <Dialog
      title={props.title}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={props.onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" onClick={submit}>
            {props.submitLabel}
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
        <div className="field">
          <label htmlFor="name-input">{props.label}</label>
          <input id="name-input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </div>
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
