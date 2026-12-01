import { DIFFICULTIES, type Difficulty } from "../domain/types";
import { fromLocalInput, parsePoints, toLocalInput } from "../lib/format";

export interface EntryForm {
  points: string;
  note: string;
  /** Value of <input type="datetime-local">. */
  when: string;
  difficulty: "" | Difficulty;
}

export function newEntryForm(nowIso: string): EntryForm {
  return { points: "1", note: "", when: toLocalInput(nowIso), difficulty: "" };
}

export type ReadForm =
  | { ok: true; points: number; note: string; studiedAt: string; difficulty: Difficulty | null }
  | { ok: false; error: string };

export function readEntryForm(form: EntryForm): ReadForm {
  const points = parsePoints(form.points);
  if (points === null) return { ok: false, error: "Points must be a whole number of at least 1." };
  const studiedAt = fromLocalInput(form.when);
  if (!studiedAt) return { ok: false, error: "Enter a valid date and time." };
  return { ok: true, points, note: form.note, studiedAt, difficulty: form.difficulty === "" ? null : form.difficulty };
}

export function EntryFields(props: { form: EntryForm; onChange(next: EntryForm): void; showDifficulty: boolean; nowIso: string; idPrefix: string }) {
  const { form, onChange, idPrefix } = props;
  const set = <K extends keyof EntryForm>(key: K, value: EntryForm[K]) => onChange({ ...form, [key]: value });
  return (
    <div className="fields">
      <div className="field">
        <label htmlFor={`${idPrefix}-points`}>Points</label>
        <div className="row">
          <input
            id={`${idPrefix}-points`}
            inputMode="numeric"
            autoComplete="off"
            value={form.points}
            onChange={(e) => set("points", e.target.value)}
            aria-describedby={`${idPrefix}-points-help`}
          />
          {[1, 2, 3, 5].map((n) => (
            <button type="button" key={n} className="btn btn--small" onClick={() => set("points", String(n))}>
              {n}
            </button>
          ))}
        </div>
        <small id={`${idPrefix}-points-help`}>Whole numbers only. There is no maximum.</small>
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-note`}>Note (optional)</label>
        <input id={`${idPrefix}-note`} maxLength={1000} value={form.note} onChange={(e) => set("note", e.target.value)} placeholder="What did you study?" />
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-when`}>Studied on</label>
        <input id={`${idPrefix}-when`} type="datetime-local" max={toLocalInput(props.nowIso)} value={form.when} onChange={(e) => set("when", e.target.value)} />
      </div>
      {props.showDifficulty && (
        <div className="field">
          <label htmlFor={`${idPrefix}-difficulty`}>Difficulty (optional)</label>
          <select id={`${idPrefix}-difficulty`} value={form.difficulty} onChange={(e) => set("difficulty", e.target.value as EntryForm["difficulty"])}>
            <option value="">Not set</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d[0]!.toUpperCase() + d.slice(1)}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
