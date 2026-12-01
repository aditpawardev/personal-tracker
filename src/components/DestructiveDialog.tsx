import { useState, type ReactNode } from "react";
import { useStore } from "../state/store";
import { Dialog } from "./Dialog";

/**
 * Confirmation for anything that can destroy data (permanent deletion, reset, replacing an import).
 * Always offers "Export backup first"; optionally requires typing a word.
 */
export function DestructiveDialog(props: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  requireText?: string;
  onConfirm(): void;
  onClose(): void;
}) {
  const { exportBackup } = useStore();
  const [exported, setExported] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const ready = !props.requireText || typed === props.requireText;
  return (
    <Dialog
      title={props.title}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={props.onClose}>
            Cancel
          </button>
          <button
            className="btn btn--danger"
            disabled={!ready}
            onClick={() => {
              props.onConfirm();
              props.onClose();
            }}
          >
            {props.confirmLabel}
          </button>
        </>
      }
    >
      <div className="stack">
        {props.children}
        <div className="export-first">
          <button className="btn" onClick={() => setExported(exportBackup())}>
            Export backup first
          </button>
          {exported && <span className="muted">Saved as {exported}</span>}
        </div>
        {props.requireText && (
          <div className="field">
            <label htmlFor="confirm-text">
              Type <strong>{props.requireText}</strong> to confirm
            </label>
            <input id="confirm-text" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
        )}
      </div>
    </Dialog>
  );
}
