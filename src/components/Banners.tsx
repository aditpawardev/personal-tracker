import { AlertTriangle } from "lucide-react";
import { STORAGE_FAILURE_NOTICE } from "../messages";
import { useStore } from "../state/store";
import { formatDate } from "../lib/format";

/** Problems that must never be missed: unsaved changes, no storage, overdue backup. */
export function Banners() {
  const { saveFailure, memoryOnly, backup, exportBackup, dismissReminder } = useStore();
  return (
    <div className="banners">
      {saveFailure && (
        <div className="banner banner--error" role="alert">
          <AlertTriangle size={18} aria-hidden />
          <div>
            <strong>{saveFailure.message}</strong> {STORAGE_FAILURE_NOTICE}
          </div>
          <button className="btn btn--small" onClick={exportBackup}>
            Export backup now
          </button>
        </div>
      )}
      {memoryOnly && (
        <div className="banner banner--error" role="alert">
          <AlertTriangle size={18} aria-hidden />
          <div>
            <strong>Nothing is being saved.</strong> Browser storage is unavailable, so everything will be lost when you close or reload this page.
          </div>
        </div>
      )}
      {backup.showReminder && (
        <div className="banner" role="status">
          <div>
            {backup.lastBackupAt
              ? `Your last backup was on ${formatDate(backup.lastBackupAt)} (${backup.daysSince} days ago).`
              : "You have never exported a backup."}{" "}
            Your progress exists only in this browser.
          </div>
          <button className="btn btn--small" onClick={exportBackup}>
            Export backup
          </button>
          <button className="btn btn--small btn--ghost" onClick={dismissReminder}>
            Remind me later
          </button>
        </div>
      )}
    </div>
  );
}
