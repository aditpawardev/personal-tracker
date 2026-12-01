import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Link } from "react-router-dom";
import {
  activitySeries, leastRecentlyStudied, mostStudied, neverStudied, recentEntries, sectionTotals,
  type ActivityRange, type ListItem,
} from "../domain/selectors";
import { entriesEarned } from "../domain/tree";
import { formatDateTime, relativeDays } from "../lib/format";
import { sectionColour, sectionShortName } from "../lib/viz";
import { useStore } from "../state/store";

type Metric = "points" | "entries" | "touched";
const METRIC_LABEL: Record<Metric, string> = { points: "Accumulated points", entries: "Study entries", touched: "Subtopics touched" };
const axisStyle = { fill: "var(--muted)", fontSize: 12 };

function Ranked({ items, showWhen }: { items: ListItem[]; showWhen?: boolean }) {
  const now = new Date().toISOString();
  return (
    <ol className="ranked">
      {items.map((i) => (
        <li key={`${i.kind}-${i.id}`}>
          <Link to={`/s/${i.sectionId}`}>{i.name}</Link>
          <span className="muted"> · {i.path}</span>
          <span className="ranked__value">{showWhen ? `last studied ${relativeDays(i.at, now)}` : `${i.points} pts`}</span>
        </li>
      ))}
    </ol>
  );
}

export function AnalyticsPage() {
  const { tree, data } = useStore();
  const [metric, setMetric] = useState<Metric>("points");
  const [range, setRange] = useState<ActivityRange>("daily");
  const [level, setLevel] = useState<"topic" | "subtopic">("subtopic");
  const [showNever, setShowNever] = useState(false);

  const totals = useMemo(() => sectionTotals(tree), [tree]);
  const [nowIso] = useState(() => new Date().toISOString());
  const tz = -new Date().getTimezoneOffset();
  const series = useMemo(() => activitySeries(data, tree, range, nowIso, tz), [data, tree, range, nowIso, tz]);
  const empty = entriesEarned(tree.overall) === 0;
  const rows = totals.map((t) => ({ id: t.id, name: sectionShortName(t.id, t.name), points: t.points, entries: t.entries, touched: t.touched }));
  const activityRows = series.map((b) => ({ label: b.label, ...b.bySection }));
  const never = neverStudied(tree, 12);

  return (
    <div className="page">
      <h1>Progress and analytics</h1>
      <p className="muted">
        Everything here is study activity (accumulated points and entries from your own records). It is not mastery or syllabus completion.
      </p>
      {empty && <p className="empty">Charts fill in after your first study entry.</p>}

      <div className="charts">
        <section className="chart">
          <h2>Points by section</h2>
          <div className="chart__box" role="img" aria-label={`Doughnut chart of points: ${rows.map((r) => `${r.name} ${r.points}`).join(", ")}`}>
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={rows.filter((r) => r.points > 0)} dataKey="points" nameKey="name" innerRadius={60} outerRadius={95} paddingAngle={2} stroke="none">
                  {rows.filter((r) => r.points > 0).map((r) => (
                    <Cell key={r.id} fill={sectionColour(r.id)} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="chart">
          <h2>Compare sections</h2>
          <div className="seg" role="group" aria-label="Metric">
            {(Object.keys(METRIC_LABEL) as Metric[]).map((m) => (
              <button key={m} className={metric === m ? "seg__btn seg__btn--on" : "seg__btn"} aria-pressed={metric === m} onClick={() => setMetric(m)}>
                {METRIC_LABEL[m]}
              </button>
            ))}
          </div>
          <div className="chart__box" role="img" aria-label={`Bar chart of ${METRIC_LABEL[metric].toLowerCase()} by section`}>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="name" tick={axisStyle} />
                <YAxis allowDecimals={false} tick={axisStyle} />
                <Tooltip />
                <Bar dataKey={metric} name={METRIC_LABEL[metric]} radius={[6, 6, 0, 0]}>
                  {rows.map((r) => (
                    <Cell key={r.id} fill={sectionColour(r.id)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="chart chart--wide">
          <h2>Study activity over time</h2>
          <div className="seg" role="group" aria-label="Time range">
            {([["daily", "Last 30 days"], ["weekly", "Last 12 weeks"], ["monthly", "Last 12 months"]] as const).map(([r, label]) => (
              <button key={r} className={range === r ? "seg__btn seg__btn--on" : "seg__btn"} aria-pressed={range === r} onClick={() => setRange(r)}>
                {label}
              </button>
            ))}
          </div>
          <div className="chart__box" role="img" aria-label="Stacked bar chart of points studied over time, by section">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={activityRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={axisStyle} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} tick={axisStyle} />
                <Tooltip />
                <Legend />
                {tree.sections.map((s) => (
                  <Bar key={s.id} dataKey={s.id} name={sectionShortName(s.id, s.name)} stackId="a" fill={sectionColour(s.id)} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="two-col">
        <section>
          <h2>Most studied</h2>
          <div className="seg" role="group" aria-label="Level">
            <button className={level === "subtopic" ? "seg__btn seg__btn--on" : "seg__btn"} aria-pressed={level === "subtopic"} onClick={() => setLevel("subtopic")}>
              Subtopics
            </button>
            <button className={level === "topic" ? "seg__btn seg__btn--on" : "seg__btn"} aria-pressed={level === "topic"} onClick={() => setLevel("topic")}>
              Main topics
            </button>
          </div>
          {empty ? <p className="muted">Nothing yet.</p> : <Ranked items={mostStudied(tree, level, 10)} />}
        </section>

        <section>
          <h2>Least recently studied</h2>
          {empty ? <p className="muted">Nothing yet.</p> : <Ranked items={leastRecentlyStudied(tree, 10)} showWhen />}
          <p className="muted">
            {never.total.toLocaleString()} subtopics have no entries yet.{" "}
            <button className="link-btn" onClick={() => setShowNever((s) => !s)} aria-expanded={showNever}>
              {showNever ? "Hide" : "Show some"}
            </button>
          </p>
          {showNever && (
            <ul className="plain">
              {never.items.map((i) => (
                <li key={i.id}>
                  <Link to={`/s/${i.sectionId}`}>{i.name}</Link>
                  <span className="muted"> · {i.path}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section>
        <h2>Recent study activity</h2>
        {empty ? (
          <p className="muted">Entries you record will be listed here.</p>
        ) : (
          <ul className="plain">
            {recentEntries(data, tree, 15).map(({ entry, name, path }) => (
              <li key={entry.id}>
                <strong>+{entry.points}</strong> {name}
                <span className="muted"> · {path} · {formatDateTime(entry.studiedAt)}{entry.note ? ` · ${entry.note}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
