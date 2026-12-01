#!/usr/bin/env python3
"""
Generate src/data/syllabus.json (and reports/syllabus-outline.md) from the agreed sources:

  * sources/indexing___1_.docx   -> Aptitude, DSA / LeetCode, Technical & Interview Prep
  * sources/brief-section7.md    -> General Knowledge & Technical Knowledge (GK) only

Rules (agreed with the user):
  * Names follow the source wording. The ONLY transformation is removing a leading
    "N. " numbering prefix from headings. Suspected source typos are NOT corrected.
  * Hierarchy is exactly Section -> Main topic -> Subtopic. Headings that only group
    other headings (Programming Languages, AI / ML Specialization, Communication and
    Interview Preparation) become non-trackable visual "groups".
  * Source labels (P1/P2/P3, Advanced, High priority, ...) are stored read-only as
    `sourceLabels`. They are never converted into the user's editable priority.
  * Explanatory notes are stored read-only as `notes` with a before/after placement.
  * IDs are deterministic slugs. After the syllabus is approved, syllabus.json is the
    frozen source of truth: IDs must never be regenerated for existing nodes.
"""
import hashlib
import json
import pathlib
import re
import sys

import docx  # python-docx

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCX = ROOT / "sources" / "indexing___1_.docx"
BRIEF = ROOT / "sources" / "brief-section7.md"
OUT_JSON = ROOT / "src" / "data" / "syllabus.json"
OUT_OUTLINE = ROOT / "reports" / "syllabus-outline.md"

SECTION_DEFS = [
    ("aptitude", "Aptitude", "docx"),
    ("dsa", "DSA / LeetCode", "docx"),
    ("gk", "General Knowledge & Technical Knowledge", "brief"),
    ("tech-interview", "Technical & Interview Prep", "docx"),
]

LABEL_RE = re.compile(r"^P[123] – ")
LABEL_SET = {"Advanced", "High priority", "Important", "Important for your target domain"}
NUM_PREFIX_RE = re.compile(r"^\d+\.\s+")


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def slug(text):
    s = text.lower().replace("&", "and").replace("'", "").replace("\u2019", "")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def strip_prefix(text):
    return NUM_PREFIX_RE.sub("", text, count=1)


def is_label(text):
    return bool(LABEL_RE.match(text)) or text in LABEL_SET


def read_docx_blocks(path):
    """Return heading blocks in document order: {level, text, items[], texts[{text,placement}]}."""
    d = docx.Document(str(path))
    blocks, cur = [], None
    for p in d.paragraphs:
        txt = p.text.strip()
        if not txt:
            continue
        style = p.style.name
        if style.startswith("Heading"):
            cur = {"level": int(style.split()[1]), "text": txt, "items": [], "texts": []}
            blocks.append(cur)
            continue
        if cur is None:
            sys.exit("ERROR: content before the first heading")
        pPr = p._p.pPr
        is_item = pPr is not None and pPr.numPr is not None
        if is_item:
            cur["items"].append(txt)
        else:
            cur["texts"].append({"text": txt, "placement": "after" if cur["items"] else "before"})
    return blocks


def split_labels_notes(texts):
    labels = [t["text"] for t in texts if is_label(t["text"])]
    notes = [t for t in texts if not is_label(t["text"])]
    return labels, notes


def make_topic(section_id, block, group_id=None):
    name = strip_prefix(block["text"])
    labels, notes = split_labels_notes(block["texts"])
    tid = f"{section_id}/{slug(name)}"
    subs, seen = [], set()
    for item in block["items"]:
        sid = f"{tid}/{slug(item)}"
        if sid in seen:
            sys.exit(f"ERROR: duplicate subtopic id inside one topic: {sid}")
        seen.add(sid)
        subs.append({"id": sid, "name": item})
    return {
        "id": tid,
        "name": name,
        "groupId": group_id,
        "sourceLabels": labels,
        "notes": notes,
        "subtopics": subs,
    }


def parse_brief_section(path, letter):
    """Parse '## <letter>. ...' section of the brief: returns [(topic, [subtopics])]."""
    topics, in_section = [], False
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("## "):
            in_section = line.startswith(f"## {letter}.")
            continue
        if not in_section:
            continue
        if line.startswith("### "):
            topics.append((line[4:].strip(), []))
        elif line.startswith("- "):
            topics[-1][1].append(line[2:].strip())
    return topics


def build():
    blocks = read_docx_blocks(DOCX)

    # Partition the docx: Aptitude = leading Heading 2 blocks, DSA = Heading 1 blocks,
    # everything after the last DSA block = Technical & Interview Prep.
    i = 0
    apt = []
    while blocks[i]["level"] != 1:
        apt.append(blocks[i])
        i += 1
    dsa = []
    while blocks[i]["level"] == 1:
        dsa.append(blocks[i])
        i += 1
    tech = blocks[i:]
    assert all(b["level"] == 2 for b in apt), "unexpected heading level in Aptitude part"

    sections = []
    for sid, sname, source in SECTION_DEFS:
        sec = {"id": sid, "name": sname, "source": source, "groups": [], "topics": []}
        if sid == "aptitude":
            sec["topics"] = [make_topic(sid, b) for b in apt]
        elif sid == "dsa":
            sec["topics"] = [make_topic(sid, b) for b in dsa]
        elif sid == "gk":
            for tname, subs in parse_brief_section(BRIEF, "C"):
                tid = f"gk/{slug(tname)}"
                sec["topics"].append({
                    "id": tid, "name": tname, "groupId": None,
                    "sourceLabels": [], "notes": [],
                    "subtopics": [{"id": f"{tid}/{slug(s)}", "name": s} for s in subs],
                })
        else:  # tech-interview
            cur_group = None
            for idx, b in enumerate(tech):
                nxt = tech[idx + 1] if idx + 1 < len(tech) else None
                if b["level"] == 2 and not b["items"] and nxt is not None and nxt["level"] == 3:
                    name = strip_prefix(b["text"])
                    labels, notes = split_labels_notes(b["texts"])
                    cur_group = {"id": f"{sid}/group/{slug(name)}", "name": name,
                                 "sourceLabels": labels, "notes": notes}
                    sec["groups"].append(cur_group)
                elif b["level"] == 2:
                    cur_group = None
                    sec["topics"].append(make_topic(sid, b, None))
                else:  # level 3 topic, belongs to the current group if there is one
                    sec["topics"].append(make_topic(sid, b, cur_group["id"] if cur_group else None))
        # topic ids must be unique inside a section
        ids = [t["id"] for t in sec["topics"]]
        if len(ids) != len(set(ids)):
            sys.exit(f"ERROR: duplicate topic id in section {sid}")
        sections.append(sec)

    return {
        "syllabusVersion": 1,
        "sources": {
            "docx": {"file": DOCX.name, "sha256": sha256(DOCX),
                     "usedFor": ["aptitude", "dsa", "tech-interview"]},
            "brief": {"file": BRIEF.name, "sha256": sha256(BRIEF), "usedFor": ["gk"]},
        },
        "sections": sections,
    }


def render_outline(data):
    n_sec = len(data["sections"])
    n_top = sum(len(s["topics"]) for s in data["sections"])
    n_sub = sum(len(t["subtopics"]) for s in data["sections"] for t in s["topics"])
    out = ["# Generated syllabus outline (for review)", "",
           f"**{n_sec} sections, {n_top} main topics, {n_sub} subtopics.**", "",
           "| Section | Source | Main topics | Subtopics |", "|---|---|---|---|"]
    for s in data["sections"]:
        out.append(f"| {s['name']} | {s['source']} | {len(s['topics'])} | "
                   f"{sum(len(t['subtopics']) for t in s['topics'])} |")
    out.append("")
    for s in data["sections"]:
        out += [f"## {s['name']}", ""]
        groups = {g["id"]: g for g in s["groups"]}
        shown = set()
        for n, t in enumerate(s["topics"], 1):
            gid = t["groupId"]
            if gid and gid not in shown:
                g = groups[gid]
                shown.add(gid)
                lab = f" `{' | '.join(g['sourceLabels'])}`" if g["sourceLabels"] else ""
                out.append(f"### ▸ GROUP (visual heading, not trackable): {g['name']}{lab}")
                for note in g["notes"]:
                    out.append(f"> note ({note['placement']}): {note['text']}")
                out.append("")
            lab = f" `{' | '.join(t['sourceLabels'])}`" if t["sourceLabels"] else ""
            out.append(f"#### {n}. {t['name']} — {len(t['subtopics'])} subtopics{lab}")
            for note in t["notes"]:
                if note["placement"] == "before":
                    out.append(f"> note (before list): {note['text']}")
            for m, st in enumerate(t["subtopics"], 1):
                out.append(f"{m}. {st['name']}")
            for note in t["notes"]:
                if note["placement"] == "after":
                    out.append(f"> note (after list): {note['text']}")
            out.append("")
    return "\n".join(out)


def main():
    data = build()
    OUT_JSON.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    OUT_OUTLINE.write_text(render_outline(data) + "\n", encoding="utf-8")
    n_top = sum(len(s["topics"]) for s in data["sections"])
    n_sub = sum(len(t["subtopics"]) for s in data["sections"] for t in s["topics"])
    print(f"Wrote {OUT_JSON.relative_to(ROOT)}: {len(data['sections'])} sections, {n_top} topics, {n_sub} subtopics")
    print(f"Wrote {OUT_OUTLINE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
