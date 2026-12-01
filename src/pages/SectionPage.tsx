import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { NameDialog } from "../components/NameDialog";
import { ProgressBar } from "../components/ProgressBar";
import { TopicAccordion } from "../components/TopicList";
import { newId } from "../domain/ids";
import { buildNotesIndex, filterSection, type PriorityFilter, type SortMode } from "../domain/selectors";
import { hueForMeanFill } from "../lib/viz";
import { useStore } from "../state/store";
import { useUi } from "../state/ui";

export function SectionPage() {
  const { sectionId } = useParams<{ sectionId: string }>();
  const { tree, data, act } = useStore();
  const { viewFor, setView, setExpanded } = useUi();
  const [addTopic, setAddTopic] = useState(false);
  const section = tree.sections.find((s) => s.id === sectionId);
  const view = viewFor(sectionId ?? "");
  const notes = useMemo(() => buildNotesIndex(data.entries), [data.entries]);

  if (!section) return <p>That section does not exist.</p>;
  const views = filterSection(section, view, notes);
  const groups = new Map(section.groups.map((g) => [g.id, g]));
  const s = section.stats;
  const allIds = section.topics.filter((t) => !t.archived).map((t) => t.id);
  let lastGroup: string | null = null;

  return (
    <div className="page">
      <header className="page__head">
        <h1>{section.name}</h1>
        <div className="summary">
          <ProgressBar fill={s.meanFill} hue={hueForMeanFill(s.meanFill, data.settings)} label={`Study activity: ${s.points} points over ${s.touched} of ${s.subtopicCount} subtopics`} />
          <p className="muted">
            <strong>{s.points.toLocaleString()}</strong> accumulated points · {s.entries.toLocaleString()} entries · {s.touched} of {s.subtopicCount} subtopics touched
            {s.archivedPoints > 0 && <> · +{s.archivedPoints} points in archived items</>}
          </p>
        </div>
      </header>

      <div className="toolbar" role="search">
        <label className="search">
          <Search size={16} aria-hidden />
          <input
            type="search"
            placeholder="Search topics, subtopics and notes"
            aria-label={`Search ${section.name}`}
            value={view.query}
            onChange={(e) => setView(section.id, { query: e.target.value })}
          />
        </label>
        <label className="select">
          <span className="sr-only">Filter by priority</span>
          <select value={view.priority} onChange={(e) => setView(section.id, { priority: e.target.value as PriorityFilter })}>
            <option value="any">Any priority</option>
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
            <option value="unset">No priority set</option>
          </select>
        </label>
        <label className="select">
          <span className="sr-only">Sort</span>
          <select value={view.sort} onChange={(e) => setView(section.id, { sort: e.target.value as SortMode })}>
            <option value="syllabus">Syllabus order</option>
            <option value="most">Most studied first</option>
            <option value="least">Least studied first</option>
          </select>
        </label>
        <button className="btn" onClick={() => setExpanded(allIds, true)}>
          Expand all
        </button>
        <button className="btn" onClick={() => setExpanded(allIds, false)}>
          Collapse all
        </button>
        <button className="btn btn--primary" onClick={() => setAddTopic(true)}>
          <Plus size={16} aria-hidden /> Add topic
        </button>
      </div>

      {views.length === 0 && <p className="muted">Nothing matches the current search and filters.</p>}
      {views.map((v) => {
        const gid = v.topic.groupId;
        const showGroup = gid !== null && gid !== lastGroup;
        lastGroup = gid;
        const g = gid ? groups.get(gid) : undefined;
        return (
          <div key={v.topic.id}>
            {showGroup && g && (
              <div className="group">
                <h2>{g.name}</h2>
                {g.sourceLabels.map((l) => (
                  <span key={l} className="chip chip--source" title="Label from your source document (read-only)">
                    {l}
                  </span>
                ))}
                {g.notes.map((n) => (
                  <p key={n.text} className="note">
                    {n.text}
                  </p>
                ))}
              </div>
            )}
            <TopicAccordion view={v} />
          </div>
        );
      })}

      {addTopic && (
        <NameDialog
          title={`Add a topic to ${section.name}`}
          label="Topic name"
          submitLabel="Add topic"
          onSubmit={(name) => act((now) => ({ type: "ADD_TOPIC", id: newId("c"), sectionId: section.id, name, now }))}
          onClose={() => setAddTopic(false)}
        />
      )}
    </div>
  );
}
