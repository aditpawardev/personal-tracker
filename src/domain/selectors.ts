import { toMillis } from "./dates";
import { entriesEarned, pointsEarned, type LeafNode, type SectionNode, type TopicNode, type Tree } from "./tree";
import type { Entry, Priority, UserData } from "./types";

// ---------------------------------------------------------------------------
// Pure view logic for the UI: search, priority filter, sort, "recent" lists and analytics.
// Everything derives from the tree (and entries), so every view updates immediately.
// ---------------------------------------------------------------------------

export type PriorityFilter = "any" | "unset" | Priority;
export type SortMode = "syllabus" | "most" | "least";
export interface ViewOptions {
  query: string;
  priority: PriorityFilter;
  sort: SortMode;
}
export const DEFAULT_VIEW: ViewOptions = { query: "", priority: "any", sort: "syllabus" };

export interface TopicView {
  topic: TopicNode;
  /** Visible (non-archived, filter-passing, sorted) subtopics. */
  subtopics: LeafNode[];
  /** True while a search is active, so the UI opens matching topics. */
  searching: boolean;
}

export function buildNotesIndex(entries: Entry[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const e of entries) {
    if (!e.note) continue;
    m.set(e.nodeId, `${m.get(e.nodeId) ?? ""}\n${e.note.toLowerCase()}`);
  }
  return m;
}

const prioMatches = (p: Priority | null, f: PriorityFilter) => f === "any" || (f === "unset" ? p === null : p === f);

export function filterSection(section: SectionNode, opts: ViewOptions, notes: Map<string, string>): TopicView[] {
  const q = opts.query.trim().toLowerCase();
  const searching = q !== "";
  const views: { view: TopicView; order: number }[] = [];
  section.topics.forEach((topic, order) => {
    if (topic.archived) return;
    const nameHit = searching && topic.name.toLowerCase().includes(q);
    const topicPrio = prioMatches(topic.priority, opts.priority);
    const visible = topic.subtopics.filter((l) => !l.hidden);
    let leaves = visible.filter((l) => {
      const searchPass = !searching || nameHit || l.name.toLowerCase().includes(q) || (notes.get(l.id)?.includes(q) ?? false);
      const prioPass = topicPrio || prioMatches(l.priority, opts.priority);
      return searchPass && prioPass;
    });
    if (opts.sort !== "syllabus") {
      const dir = opts.sort === "most" ? -1 : 1;
      leaves = leaves
        .map((l, i) => ({ l, i }))
        .sort((a, b) => dir * (a.l.points - b.l.points) || a.i - b.i)
        .map((x) => x.l);
    }
    const emptyTopicPasses = visible.length === 0 && (!searching || nameHit) && topicPrio;
    if (leaves.length === 0 && !emptyTopicPasses) return;
    views.push({ view: { topic, subtopics: leaves, searching }, order });
  });
  if (opts.sort !== "syllabus") {
    const dir = opts.sort === "most" ? -1 : 1;
    views.sort((a, b) => dir * (a.view.topic.stats.points - b.view.topic.stats.points) || a.order - b.order);
  }
  return views.map((v) => v.view);
}

// ----------------------------- recent / ranking lists -----------------------

export interface ListItem {
  id: string;
  kind: "topic" | "subtopic";
  name: string;
  /** "Section › Topic" context line. */
  path: string;
  sectionId: string;
  at: string;
  points: number;
}

function leaves(tree: Tree): { leaf: LeafNode; topic: TopicNode; section: SectionNode }[] {
  const out: { leaf: LeafNode; topic: TopicNode; section: SectionNode }[] = [];
  for (const section of tree.sections)
    for (const topic of section.topics)
      for (const leaf of topic.subtopics) if (!leaf.hidden) out.push({ leaf, topic, section });
  return out;
}

const byTimeDesc = (a: string, b: string) => toMillis(b) - toMillis(a);

export function recentlyStudied(tree: Tree, limit: number): ListItem[] {
  return leaves(tree)
    .filter((x) => x.leaf.lastStudiedAt !== null)
    .map((x) => ({ id: x.leaf.id, kind: "subtopic" as const, name: x.leaf.name, path: `${x.section.name} › ${x.topic.name}`, sectionId: x.section.id, at: x.leaf.lastStudiedAt!, points: x.leaf.points }))
    .sort((a, b) => byTimeDesc(a.at, b.at))
    .slice(0, limit);
}

/** Any change counts: new or edited entries, renames, priority changes, new custom items, archiving. */
export function recentlyUpdated(tree: Tree, limit: number): ListItem[] {
  const items: ListItem[] = [];
  for (const section of tree.sections) {
    for (const topic of section.topics) {
      if (topic.archived) continue;
      const own = topic.updatedAt;
      if (own) items.push({ id: topic.id, kind: "topic", name: topic.name, path: section.name, sectionId: section.id, at: own, points: topic.stats.points });
      for (const leaf of topic.subtopics) {
        if (leaf.hidden || !leaf.lastUpdatedAt) continue;
        items.push({ id: leaf.id, kind: "subtopic", name: leaf.name, path: `${section.name} › ${topic.name}`, sectionId: section.id, at: leaf.lastUpdatedAt, points: leaf.points });
      }
    }
  }
  return items.sort((a, b) => byTimeDesc(a.at, b.at)).slice(0, limit);
}

export function mostStudied(tree: Tree, level: "topic" | "subtopic", limit: number): ListItem[] {
  const items: ListItem[] = [];
  for (const section of tree.sections) {
    for (const topic of section.topics) {
      if (topic.archived) continue;
      if (level === "topic" && topic.stats.points > 0) {
        items.push({ id: topic.id, kind: "topic", name: topic.name, path: section.name, sectionId: section.id, at: topic.stats.lastStudiedAt ?? "", points: topic.stats.points });
      }
      if (level === "subtopic") {
        for (const l of topic.subtopics) {
          if (!l.hidden && l.points > 0) items.push({ id: l.id, kind: "subtopic", name: l.name, path: `${section.name} › ${topic.name}`, sectionId: section.id, at: l.lastStudiedAt ?? "", points: l.points });
        }
      }
    }
  }
  return items.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)).slice(0, limit);
}

/** Studied subtopics whose last session is the oldest. */
export function leastRecentlyStudied(tree: Tree, limit: number): ListItem[] {
  return leaves(tree)
    .filter((x) => x.leaf.lastStudiedAt !== null)
    .map((x) => ({ id: x.leaf.id, kind: "subtopic" as const, name: x.leaf.name, path: `${x.section.name} › ${x.topic.name}`, sectionId: x.section.id, at: x.leaf.lastStudiedAt!, points: x.leaf.points }))
    .sort((a, b) => toMillis(a.at) - toMillis(b.at))
    .slice(0, limit);
}

export function neverStudied(tree: Tree, limit: number): { total: number; items: ListItem[] } {
  const all = leaves(tree).filter((x) => x.leaf.entryCount === 0);
  return {
    total: all.length,
    items: all.slice(0, limit).map((x) => ({ id: x.leaf.id, kind: "subtopic" as const, name: x.leaf.name, path: `${x.section.name} › ${x.topic.name}`, sectionId: x.section.id, at: "", points: 0 })),
  };
}

export interface RecentEntry {
  entry: Entry;
  name: string;
  path: string;
}

export function recentEntries(data: UserData, tree: Tree, limit: number): RecentEntry[] {
  return [...data.entries]
    .sort((a, b) => byTimeDesc(a.studiedAt, b.studiedAt) || byTimeDesc(a.createdAt, b.createdAt))
    .slice(0, limit)
    .map((entry) => {
      const n = tree.nodes.get(entry.nodeId);
      if (n?.kind !== "subtopic") return { entry, name: "(item no longer in the syllabus)", path: "" };
      const topic = tree.nodes.get(n.topicId);
      const section = tree.nodes.get(n.sectionId);
      return { entry, name: n.name, path: `${section?.name ?? ""} › ${topic?.name ?? ""}` };
    });
}

// ----------------------------- analytics ------------------------------------

export interface SectionTotals {
  id: string;
  name: string;
  /** Points / entries earned, including archived items (history never disappears). */
  points: number;
  entries: number;
  touched: number;
  subtopicCount: number;
}

export function sectionTotals(tree: Tree): SectionTotals[] {
  return tree.sections.map((s) => ({
    id: s.id,
    name: s.name,
    points: pointsEarned(s.stats),
    entries: entriesEarned(s.stats),
    touched: s.stats.touched,
    subtopicCount: s.stats.subtopicCount,
  }));
}

export type ActivityRange = "daily" | "weekly" | "monthly";
export interface ActivityBucket {
  key: string;
  label: string;
  entries: number;
  total: number;
  bySection: Record<string, number>;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) => `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
const dayLabel = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
const monthKey = (d: Date) => `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}`;

/**
 * Points per day (30 days), week (12 weeks, Monday start) or month (12 months), stacked by section.
 * `tzOffsetMinutes` is the viewer's UTC offset (e.g. 330 for India) so days follow local time.
 */
export function activitySeries(data: UserData, tree: Tree, range: ActivityRange, nowIso: string, tzOffsetMinutes: number): ActivityBucket[] {
  const shift = tzOffsetMinutes * 60_000;
  const local = (iso: string) => new Date(toMillis(iso) + shift);
  const now = local(nowIso);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const sectionIds = tree.sections.map((s) => s.id);
  const buckets: ActivityBucket[] = [];
  const empty = (): Record<string, number> => Object.fromEntries(sectionIds.map((id) => [id, 0]));

  let keyOf: (d: Date) => string;
  if (range === "daily") {
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today - i * 86_400_000);
      buckets.push({ key: dayKey(d), label: dayLabel(d), entries: 0, total: 0, bySection: empty() });
    }
    keyOf = dayKey;
  } else if (range === "weekly") {
    const weekStart = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - ((d.getUTCDay() + 6) % 7) * 86_400_000;
    const thisWeek = weekStart(now);
    for (let i = 11; i >= 0; i--) {
      const d = new Date(thisWeek - i * 7 * 86_400_000);
      buckets.push({ key: dayKey(d), label: dayLabel(d), entries: 0, total: 0, bySection: empty() });
    }
    keyOf = (d) => dayKey(new Date(weekStart(d)));
  } else {
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      buckets.push({ key: monthKey(d), label: `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`, entries: 0, total: 0, bySection: empty() });
    }
    keyOf = monthKey;
  }
  const index = new Map(buckets.map((b) => [b.key, b]));
  for (const e of data.entries) {
    const node = tree.nodes.get(e.nodeId);
    if (node?.kind !== "subtopic") continue;
    const b = index.get(keyOf(local(e.studiedAt)));
    if (!b) continue;
    b.entries += 1;
    b.total += e.points;
    b.bySection[node.sectionId] = (b.bySection[node.sectionId] ?? 0) + e.points;
  }
  return buckets;
}
