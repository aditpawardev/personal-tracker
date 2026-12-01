import { Link } from "react-router-dom";
import { ProgressBar } from "../components/ProgressBar";
import { recentlyStudied, recentlyUpdated, type ListItem } from "../domain/selectors";
import { entriesEarned, pointsEarned } from "../domain/tree";
import { formatDate, relativeDays } from "../lib/format";
import { hueForMeanFill } from "../lib/viz";
import { SYNC_NOTICE } from "../messages";
import { useStore } from "../state/store";

function RecentList({ title, items, empty }: { title: string; items: ListItem[]; empty: string }) {
  const now = new Date().toISOString();
  return (
    <section>
      <h2>{title}</h2>
      {items.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ul className="plain">
          {items.map((i) => (
            <li key={`${i.kind}-${i.id}`}>
              <Link to={`/s/${i.sectionId}`}>{i.name}</Link>
              <span className="muted"> · {i.path} · {relativeDays(i.at, now)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function HomePage() {
  const { tree, data, backup } = useStore();
  const o = tree.overall;
  const empty = entriesEarned(o) === 0;
  return (
    <div className="page">
      <h1>Overview</h1>
      <p className="muted">Points are accumulated study activity. They are not a measure of mastery or syllabus completion.</p>

      <div className="stats">
        <div>
          <div className="stat__value">{pointsEarned(o).toLocaleString()}</div>
          <div className="stat__label">total points earned</div>
        </div>
        <div>
          <div className="stat__value">{entriesEarned(o).toLocaleString()}</div>
          <div className="stat__label">study entries</div>
        </div>
        <div>
          <div className="stat__value">
            {o.touched}
            <span className="stat__of"> of {o.subtopicCount}</span>
          </div>
          <div className="stat__label">subtopics touched</div>
        </div>
      </div>

      {empty && (
        <p className="empty">
          Nothing recorded yet. Open a section and press <strong>+</strong> (custom points) or <strong>✓</strong> (one session, +1) next to a subtopic.
        </p>
      )}

      <h2>By section</h2>
      <ul className="plain sections">
        {tree.sections.map((s) => (
          <li key={s.id}>
            <Link className="sections__name" to={`/s/${s.id}`}>
              {s.name}
            </Link>
            <ProgressBar fill={s.stats.meanFill} hue={hueForMeanFill(s.stats.meanFill, data.settings)} label={`Study activity in ${s.name}: ${s.stats.points} points`} />
            <span className="muted">
              <strong>{pointsEarned(s.stats).toLocaleString()}</strong> pts · {s.stats.touched}/{s.stats.subtopicCount} touched
            </span>
          </li>
        ))}
      </ul>

      <div className="two-col">
        <RecentList title="Recently studied" items={recentlyStudied(tree, 8)} empty="Subtopics you study will appear here." />
        <RecentList title="Recently updated" items={recentlyUpdated(tree, 8)} empty="Edits, renames and new entries will appear here." />
      </div>

      <section className="datanote">
        <h2>Your data</h2>
        <p>{SYNC_NOTICE}</p>
        <p className="muted">
          {backup.lastBackupAt ? `Last backup: ${formatDate(backup.lastBackupAt)} (${backup.daysSince} days ago).` : "No backup has been exported from this browser yet."}{" "}
          <Link to="/settings">Backup and restore</Link>
        </p>
      </section>
    </div>
  );
}
