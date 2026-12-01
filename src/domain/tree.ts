import { laterIso } from "./dates";
import { fillFor } from "./progress";
import type {
  CustomNode,
  Entry,
  NodeOverride,
  Priority,
  Syllabus,
  SyllabusGroup,
  SyllabusNote,
  UserData,
} from "./types";

// ---------------------------------------------------------------------------
// The "effective" tracker: syllabus (code) + the user's overrides + custom nodes,
// with all progress numbers derived from the entries. Pure and deterministic.
// ---------------------------------------------------------------------------

export interface Stats {
  /** Points / entries of ACTIVE (non-archived) subtopics. */
  points: number;
  entries: number;
  /** Active subtopics that have at least one entry. */
  touched: number;
  /** Active subtopic count (the denominator for "touched"). */
  subtopicCount: number;
  /** Mean of the subtopic fills (0..1) over active subtopics. */
  meanFill: number;
  lastStudiedAt: string | null;
  /** Latest change of any kind (entry added/edited, rename, priority, archive ...). */
  lastUpdatedAt: string | null;
  /** Points/entries held in archived nodes. They are kept, never discarded. */
  archivedPoints: number;
  archivedEntries: number;
}

export interface LeafNode {
  kind: "subtopic";
  id: string;
  name: string;
  topicId: string;
  sectionId: string;
  origin: "seed" | "custom";
  priority: Priority | null;
  /** This subtopic's own archived flag. */
  archived: boolean;
  /** Archived itself or because its topic is archived. */
  hidden: boolean;
  points: number;
  entryCount: number;
  lastStudiedAt: string | null;
  lastUpdatedAt: string | null;
  fill: number;
}

export interface TopicNode {
  kind: "topic";
  id: string;
  name: string;
  sectionId: string;
  groupId: string | null;
  origin: "seed" | "custom";
  priority: Priority | null;
  archived: boolean;
  /** When this topic itself last changed (rename, priority, archive, creation); not its children. */
  updatedAt: string | null;
  sourceLabels: string[];
  notes: SyllabusNote[];
  /** Includes archived subtopics (check `hidden`). */
  subtopics: LeafNode[];
  stats: Stats;
}

export interface SectionNode {
  kind: "section";
  id: string;
  name: string;
  source: string;
  groups: SyllabusGroup[];
  topics: TopicNode[];
  stats: Stats;
}

export type TreeNode = SectionNode | TopicNode | LeafNode;

export interface Tree {
  sections: SectionNode[];
  overall: Stats;
  nodes: Map<string, TreeNode>;
  /** Entries whose subtopic no longer exists. Kept in the data, reported, never silently dropped. */
  orphanEntries: Entry[];
}

export function emptyStats(): Stats {
  return {
    points: 0,
    entries: 0,
    touched: 0,
    subtopicCount: 0,
    meanFill: 0,
    lastStudiedAt: null,
    lastUpdatedAt: null,
    archivedPoints: 0,
    archivedEntries: 0,
  };
}

function aggregate(leaves: LeafNode[], extraUpdated: (string | null)[] = []): Stats {
  const s = emptyStats();
  let fillSum = 0;
  let updated: string | null = null;
  for (const t of extraUpdated) updated = laterIso(updated, t);
  for (const l of leaves) {
    updated = laterIso(updated, l.lastUpdatedAt);
    if (l.hidden) {
      s.archivedPoints += l.points;
      s.archivedEntries += l.entryCount;
      continue;
    }
    s.subtopicCount += 1;
    s.points += l.points;
    s.entries += l.entryCount;
    fillSum += l.fill;
    if (l.entryCount > 0) s.touched += 1;
    s.lastStudiedAt = laterIso(s.lastStudiedAt, l.lastStudiedAt);
  }
  s.meanFill = s.subtopicCount > 0 ? fillSum / s.subtopicCount : 0;
  s.lastUpdatedAt = updated;
  return s;
}

/** Points earned including archived nodes (history never disappears). */
export function pointsEarned(s: Stats): number {
  return s.points + s.archivedPoints;
}
export function entriesEarned(s: Stats): number {
  return s.entries + s.archivedEntries;
}

export function buildTree(syl: Syllabus, data: UserData): Tree {
  const k = data.settings.saturationK;
  const entriesByNode = new Map<string, Entry[]>();
  for (const e of data.entries) {
    const list = entriesByNode.get(e.nodeId);
    if (list) list.push(e);
    else entriesByNode.set(e.nodeId, [e]);
  }
  const customTopicsBySection = new Map<string, CustomNode[]>();
  const customSubsByTopic = new Map<string, CustomNode[]>();
  for (const c of data.customNodes) {
    const map = c.kind === "topic" ? customTopicsBySection : customSubsByTopic;
    const list = map.get(c.parentId);
    if (list) list.push(c);
    else map.set(c.parentId, [c]);
  }

  const nodes = new Map<string, TreeNode>();
  const leafIds = new Set<string>();

  const makeLeaf = (
    id: string,
    name: string,
    topic: TopicNode,
    origin: "seed" | "custom",
    own: { priority?: Priority; archivedAt?: string; updatedAt?: string },
  ): LeafNode => {
    const entries = entriesByNode.get(id) ?? [];
    let points = 0;
    let lastStudiedAt: string | null = null;
    let lastUpdatedAt: string | null = own.updatedAt ?? null;
    for (const e of entries) {
      points += e.points;
      lastStudiedAt = laterIso(lastStudiedAt, e.studiedAt);
      lastUpdatedAt = laterIso(lastUpdatedAt, e.updatedAt);
    }
    const archived = Boolean(own.archivedAt);
    const leaf: LeafNode = {
      kind: "subtopic",
      id,
      name,
      topicId: topic.id,
      sectionId: topic.sectionId,
      origin,
      priority: own.priority ?? null,
      archived,
      hidden: archived || topic.archived,
      points,
      entryCount: entries.length,
      lastStudiedAt,
      lastUpdatedAt,
      fill: fillFor(points, k),
    };
    nodes.set(id, leaf);
    leafIds.add(id);
    return leaf;
  };

  const sections: SectionNode[] = syl.sections.map((sec) => {
    const topics: TopicNode[] = [];
    const topicMeta = new Map<string, string | null>();

    const makeTopic = (
      id: string,
      name: string,
      groupId: string | null,
      origin: "seed" | "custom",
      own: { priority?: Priority; archivedAt?: string; updatedAt?: string },
      labels: string[],
      notes: SyllabusNote[],
    ): TopicNode => {
      const topic: TopicNode = {
        kind: "topic",
        id,
        name,
        sectionId: sec.id,
        groupId,
        origin,
        priority: own.priority ?? null,
        archived: Boolean(own.archivedAt),
        updatedAt: own.updatedAt ?? null,
        sourceLabels: labels,
        notes,
        subtopics: [],
        stats: emptyStats(),
      };
      topicMeta.set(id, own.updatedAt ?? null);
      nodes.set(id, topic);
      topics.push(topic);
      return topic;
    };

    // 1. all topics (seed first, then custom) so custom subtopics can attach to either
    for (const t of sec.topics) {
      const ov: NodeOverride | undefined = data.overrides[t.id];
      if (ov?.deletedAt) continue;
      makeTopic(t.id, ov?.name ?? t.name, t.groupId, "seed", ov ?? {}, t.sourceLabels, t.notes);
    }
    for (const c of customTopicsBySection.get(sec.id) ?? []) {
      makeTopic(c.id, c.name, null, "custom", c, [], []);
    }

    // 2. subtopics
    for (const t of sec.topics) {
      const topic = nodes.get(t.id);
      if (!topic || topic.kind !== "topic") continue; // tombstoned topic
      for (const s of t.subtopics) {
        const ov = data.overrides[s.id];
        if (ov?.deletedAt) continue;
        topic.subtopics.push(makeLeaf(s.id, ov?.name ?? s.name, topic, "seed", ov ?? {}));
      }
    }
    for (const topic of topics) {
      for (const c of customSubsByTopic.get(topic.id) ?? []) {
        topic.subtopics.push(makeLeaf(c.id, c.name, topic, "custom", c));
      }
    }

    // 3. stats
    for (const topic of topics) {
      topic.stats = aggregate(topic.subtopics, [topicMeta.get(topic.id) ?? null]);
    }
    const allLeaves = topics.flatMap((t) => t.subtopics);
    const section: SectionNode = {
      kind: "section",
      id: sec.id,
      name: sec.name,
      source: sec.source,
      groups: sec.groups,
      topics,
      stats: aggregate(allLeaves, topics.map((t) => topicMeta.get(t.id) ?? null)),
    };
    nodes.set(section.id, section);
    return section;
  });

  const orphanEntries = data.entries.filter((e) => !leafIds.has(e.nodeId));
  const overall = aggregate(
    sections.flatMap((s) => s.topics.flatMap((t) => t.subtopics)),
    sections.flatMap((s) => s.topics.map((t) => t.stats.lastUpdatedAt)),
  );
  return { sections, overall, nodes, orphanEntries };
}

// ---------------------------------------------------------------------------

export interface DataLossSummary {
  kind: "topic" | "subtopic";
  name: string;
  /** Number of main topics removed (0 or 1). */
  topics: number;
  subtopics: number;
  entries: number;
  points: number;
}

/** What permanently deleting this node would destroy (shown before the confirmation). */
export function dataLossSummary(tree: Tree, nodeId: string): DataLossSummary | null {
  const node = tree.nodes.get(nodeId);
  if (!node || node.kind === "section") return null;
  if (node.kind === "subtopic") {
    return { kind: "subtopic", name: node.name, topics: 0, subtopics: 1, entries: node.entryCount, points: node.points };
  }
  return {
    kind: "topic",
    name: node.name,
    topics: 1,
    subtopics: node.subtopics.length,
    entries: node.subtopics.reduce((n, l) => n + l.entryCount, 0),
    points: node.subtopics.reduce((n, l) => n + l.points, 0),
  };
}

/** Archived nodes (own flag), for the Archive view. */
export function archivedNodes(tree: Tree): (TopicNode | LeafNode)[] {
  const out: (TopicNode | LeafNode)[] = [];
  for (const s of tree.sections) {
    for (const t of s.topics) {
      if (t.archived) out.push(t);
      for (const l of t.subtopics) if (l.archived) out.push(l);
    }
  }
  return out;
}
