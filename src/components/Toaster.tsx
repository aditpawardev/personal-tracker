import { useStore } from "../state/store";

export function Toaster() {
  const { toasts, dismissToast, undo, doUndo } = useStore();
  return (
    <div className="toaster" aria-live="polite">
      {undo && (
        <div className="toast toast--undo" role="status">
          <span>{undo.label}</span>
          <button className="btn btn--small" onClick={doUndo}>
            Undo
          </button>
        </div>
      )}
      {toasts.map((t) => (
        <div key={t.id} className={t.tone === "error" ? "toast toast--error" : "toast"} role={t.tone === "error" ? "alert" : "status"}>
          <span>{t.message}</span>
          <button className="icon-btn" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
