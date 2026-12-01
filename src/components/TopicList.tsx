import { useEffect, useState } from "react";
import { Check, ChevronDown, ChevronRight, History, Plus } from "lucide-react";
import { newId } from "../domain/ids";
import { PRIORITIES, type Priority } from "../domain/types";
import type { LeafNode } from "../domain/tree";
import type { TopicView } from "../domain/selectors";
import { relativeDays } from "../lib/format";
import { hueForMeanFill, hueForPoints } from "../lib/viz";
import { useStore } from "../state/store";
import { useUi } from "../state/ui";
import { AddProgressDialog } from "./AddProgressDialog";
import { EntryHistory } from "./EntryHistory";
import { Menu, type MenuItem } from "./Menu";
import { NameDialog } from "./NameDialog";
import { ProgressBar } from "./ProgressBar";

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function PriorityChip({ priority }: { priority: Priority | null }) {
  if (!priority) return null;
  return <span className={`chip chip--prio-${priority}`} title="Your priority">{cap(priority)} priority</span>;
}

function usePriorityItems(nodeId: string, current: Priority | null): MenuItem[] {
  const { act } = useStore();
  const set = (priority: Priority | null) => act((now) => ({ type: "SET_PRIORITY", nodeId, priority, now }));
  return [
    ...PRIORITIES.map((p) => ({ label: `Priority: ${cap(p)}`, checked: current === p, onSelect: () => void set(p) })),
    { label: "Clear priority", onSelect: () => void set(null) },
  ];
}

export function SubtopicRow({ leaf }: { leaf: LeafNode }) {
  const { act, data, notify } = useStore();
  const [showHistory, setShowHistory] = useState(false);
  const [dialog, setDialog] = useState<"add" | "rename" | null>(null);
  const [pulse, setPulse] = useState(false);
  const priorityItems = usePriorityItems(leaf.id, leaf.priority);

  useEffect(() => {
    if (!pulse) return;
    const t = setTimeout(() => setPulse(false), 700);
    return () => clearTimeout(t);
  }, [pulse]);

  const tick = () => {
    const res = act((now) => ({ type: "ADD_ENTRY", id: newId("e"), nodeId: leaf.id, points: 1, source: "tick", now }), { undoLabel: `+1 on ${leaf.name}` });
    if (res.ok) setPulse(true);
    else notify(res.message, "error");
  };

  const now = new Date().toISOString();
  return (
    <li className={pulse ? "sub sub--pulse" : "sub"}>
      <div className="sub__main">
        <div className="sub__title">
          <span className="sub__name">{leaf.name}</span>
          <PriorityChip priority={leaf.priority} />
          {leaf.origin === "custom" && <span className="chip">custom</span>}
        </div>
        <ProgressBar fill={leaf.fill} hue={hueForPoints(leaf.points, data.settings)} label={`${leaf.points} accumulated study points`} thin />
        <div className="sub__stats">
          <strong>{leaf.points}</strong> pts · {leaf.entryCount} {leaf.entryCount === 1 ? "entry" : "entries"}
          {leaf.lastStudiedAt && <> · studied {relativeDays(leaf.lastStudiedAt, now)}</>}
        </div>
        <div className="sub__actions">
          <button className="icon-btn icon-btn--accent" aria-label={`Add points to ${leaf.name}`} title="Add points…" onClick={() => setDialog("add")}>
            <Plus size={18} />
          </button>
          <button className="icon-btn icon-btn--accent" aria-label={`Record a study session for ${leaf.name} (+1)`} title="Record a session (+1)" onClick={tick}>
            <Check size={18} />
          </button>
          <button className="icon-btn" aria-label={`Study history of ${leaf.name}`} aria-expanded={showHistory} title="Study history" onClick={() => setShowHistory((s) => !s)}>
            <History size={18} />
          </button>
          <Menu
            label={`More actions for ${leaf.name}`}
            items={[
              { label: "Rename", onSelect: () => setDialog("rename") },
              ...priorityItems,
              "separator",
              {
                label: "Archive",
                onSelect: () => void act((n) => ({ type: "ARCHIVE_NODE", nodeId: leaf.id, now: n }), { undoLabel: `Archived "${leaf.name}"` }),
              },
            ]}
          />
        </div>
      </div>
      {showHistory && <EntryHistory nodeId={leaf.id} sectionId={leaf.sectionId} />}
      {dialog === "add" && <AddProgressDialog nodeId={leaf.id} name={leaf.name} sectionId={leaf.sectionId} onClose={() => setDialog(null)} />}
      {dialog === "rename" && (
        <NameDialog
          title="Rename subtopic"
          label="Name"
          initial={leaf.name}
          submitLabel="Rename"
          onSubmit={(name) => act((n) => ({ type: "RENAME_NODE", nodeId: leaf.id, name, now: n }))}
          onClose={() => setDialog(null)}
        />
      )}
    </li>
  );
}

export function TopicAccordion({ view }: { view: TopicView }) {
  const { topic } = view;
  const { act, data } = useStore();
  const { isExpanded, toggleExpanded } = useUi();
  const [dialog, setDialog] = useState<"rename" | "addSub" | null>(null);
  const priorityItems = usePriorityItems(topic.id, topic.priority);
  const open = view.searching || isExpanded(topic.id);
  const s = topic.stats;
  const now = new Date().toISOString();
  const bodyId = `topic-body-${topic.id}`;

  return (
    <section className="topic">
      <div className="topic__head">
        <button className="topic__toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => toggleExpanded(topic.id)}>
          {open ? <ChevronDown size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
          <span className="topic__name">{topic.name}</span>
        </button>
        <div className="topic__chips">
          {topic.sourceLabels.map((l) => (
            <span key={l} className="chip chip--source" title="Label from your source document (read-only)">
              {l}
            </span>
          ))}
          <PriorityChip priority={topic.priority} />
          {topic.origin === "custom" && <span className="chip">custom</span>}
        </div>
        <ProgressBar fill={s.meanFill} hue={hueForMeanFill(s.meanFill, data.settings)} label={`Study activity: ${s.points} points over ${s.touched} of ${s.subtopicCount} subtopics`} />
        <div className="topic__stats">
          <strong>{s.points}</strong> pts · {s.entries} {s.entries === 1 ? "entry" : "entries"} · {s.touched}/{s.subtopicCount} touched
          {s.lastStudiedAt ? <> · last studied {relativeDays(s.lastStudiedAt, now)}</> : <> · not studied yet</>}
          {s.archivedPoints > 0 && <> · +{s.archivedPoints} in archived items</>}
        </div>
        <Menu
          label={`More actions for ${topic.name}`}
          items={[
            { label: "Add subtopic", onSelect: () => setDialog("addSub") },
            { label: "Rename", onSelect: () => setDialog("rename") },
            ...priorityItems,
            "separator",
            {
              label: "Archive topic",
              onSelect: () => void act((n) => ({ type: "ARCHIVE_NODE", nodeId: topic.id, now: n }), { undoLabel: `Archived "${topic.name}"` }),
            },
          ]}
        />
      </div>
      {open && (
        <div className="topic__body" id={bodyId}>
          {topic.notes.filter((n) => n.placement === "before").map((n) => (
            <p key={n.text} className="note" title="From your source document (read-only)">{n.text}</p>
          ))}
          {view.subtopics.length === 0 ? (
            <p className="muted">{topic.subtopics.length === 0 ? "No subtopics yet. Use the ⋮ menu to add one." : "No subtopics match the current filter."}</p>
          ) : (
            <ul className="subs">
              {view.subtopics.map((l) => (
                <SubtopicRow key={l.id} leaf={l} />
              ))}
            </ul>
          )}
          {topic.notes.filter((n) => n.placement === "after").map((n) => (
            <p key={n.text} className="note" title="From your source document (read-only)">{n.text}</p>
          ))}
        </div>
      )}
      {dialog === "rename" && (
        <NameDialog
          title="Rename topic"
          label="Name"
          initial={topic.name}
          submitLabel="Rename"
          onSubmit={(name) => act((n) => ({ type: "RENAME_NODE", nodeId: topic.id, name, now: n }))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "addSub" && (
        <NameDialog
          title={`Add a subtopic to ${topic.name}`}
          label="Subtopic name"
          submitLabel="Add subtopic"
          onSubmit={(name) => {
            const res = act((n) => ({ type: "ADD_SUBTOPIC", id: newId("c"), topicId: topic.id, name, now: n }));
            if (res.ok) openTopic(topic.id);
            return res;
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );

  function openTopic(id: string) {
    // opening the topic after adding so the new subtopic is visible (plain function, not a hook)
    if (!isExpanded(id)) toggleExpanded(id);
  }
}
