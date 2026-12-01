import { downloadText } from "../lib/download";

export type Problem =
  | { kind: "corrupt"; raw: string; errors: string[] }
  | { kind: "newer"; version: number }
  | { kind: "unavailable"; message: string };

/** Shown instead of the app when saved data cannot be used. Nothing is overwritten until the user chooses. */
export function StorageProblem(props: { problem: Problem; onStartFresh(): void; onContinueWithoutSaving(): void }) {
  const { problem } = props;
  return (
    <main className="gate" role="alert">
      <h1>Placement Tracker</h1>
      {problem.kind === "corrupt" && (
        <>
          <h2>Your saved data could not be read</h2>
          <p>Nothing has been changed or deleted. The unreadable data is still stored in this browser.</p>
          <ul className="gate__errors">
            {problem.errors.slice(0, 8).map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          <div className="row">
            <button className="btn" onClick={() => downloadText("placement-tracker-unreadable-data.txt", problem.raw, "text/plain")}>
              Download the unreadable data
            </button>
            <button className="btn btn--danger" onClick={props.onStartFresh}>
              Start with empty data (a copy of the unreadable data is kept)
            </button>
          </div>
        </>
      )}
      {problem.kind === "newer" && (
        <>
          <h2>This data was saved by a newer version</h2>
          <p>
            It uses data format {problem.version}, which this version of the app does not understand. Open the latest version of the
            site instead; nothing has been changed.
          </p>
        </>
      )}
      {problem.kind === "unavailable" && (
        <>
          <h2>Browser storage is not available</h2>
          <p>{problem.message}</p>
          <p>
            This usually happens in private browsing or when site data is blocked. You can keep using the tracker, but
            <strong> nothing will be saved</strong> and everything is lost when you close or reload the page.
          </p>
          <button className="btn" onClick={props.onContinueWithoutSaving}>
            Continue without saving
          </button>
        </>
      )}
    </main>
  );
}
