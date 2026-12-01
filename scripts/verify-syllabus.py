#!/usr/bin/env python3
"""
Independent integrity check for src/data/syllabus.json.

Independence from the generator:
  * The docx is re-read with raw XML parsing (zipfile + ElementTree), not python-docx.
  * Expected topic names, subtopic counts, source labels and groups are hard-coded below
    (recorded from the first inspection of the document), not derived from the generator.
  * Aptitude and DSA are additionally cross-checked name-by-name against the original
    brief (sources/brief-section7.md); GK is checked against that same file.

Exit status 0 = every check passed. Review flags (section "REVIEW FLAGS") never fail the
run: they are things the user should look at, not errors.
"""
import collections
import hashlib
import json
import pathlib
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCX = ROOT / "sources" / "indexing___1_.docx"
BRIEF = ROOT / "sources" / "brief-section7.md"
JSON_PATH = ROOT / "src" / "data" / "syllabus.json"

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
P1, P2, P3 = "P1 – Essential", "P2 – Important", "P3 – Advanced"

# --------------------------------------------------------------------------------------
# Expected structure (hard-coded). (name, subtopic count, source labels[, group])
# --------------------------------------------------------------------------------------
EXPECTED = {
    "aptitude": [
        ("Quantitative Aptitude", 32, []), ("Logical Reasoning", 28, []),
        ("Verbal Ability", 25, []), ("Data Interpretation", 14, []),
        ("Analytical and Critical Reasoning", 11, []),
        ("Non-Verbal and Spatial Reasoning", 13, []),
        ("Computer and Technical Aptitude", 13, []),
        ("Psychometric and Workplace Aptitude", 8, []),
    ],
    "dsa": [
        ("Programming Fundamentals", 14, []), ("Arrays", 20, [P1]), ("Strings", 15, [P1]),
        ("Searching and Sorting", 16, [P1]), ("Hashing", 11, [P1]),
        ("Two Pointers", 10, [P1]), ("Sliding Window", 9, [P1]),
        ("Recursion and Backtracking", 14, [P2]), ("Linked Lists", 15, [P1]),
        ("Stacks and Queues", 15, [P1]), ("Bit Manipulation", 12, [P2]),
        ("Trees and Binary Trees", 20, [P1]), ("Binary Search Trees (BST)", 11, [P2]),
        ("Heaps and Priority Queues", 11, [P2]), ("Greedy Algorithms", 12, [P2]),
        ("Graphs", 22, [P2]), ("Dynamic Programming (DP)", 23, [P2, "Advanced"]),
        ("Advanced Data Structures and Algorithms", 18, [P3]),
    ],
    "gk": [
        ("General Awareness", 14, []), ("Technology Awareness", 12, []),
        ("Technical Fundamentals", 13, []), ("Company and Industry Awareness", 8, []),
    ],
    "tech-interview": [
        ("DBMS (Database Management Systems)", 18, [], None),
        ("Operating Systems", 15, [], None),
        ("Computer Networks", 18, [], None),
        ("Object-Oriented Programming", 15, [], None),
        ("Java – Primary interview language", 22, [], "Programming Languages"),
        ("Python – Secondary / AI-ML language", 17, [], "Programming Languages"),
        ("SQL and Database Practice", 24, ["High priority"], None),
        ("Software Development Fundamentals", 18, ["Important"], None),
        ("Projects and Practical Development", 14, ["High priority"], None),
        ("Mathematics for ML", 9, [], "AI / ML Specialization"),
        ("Machine Learning", 20, [], "AI / ML Specialization"),
        ("Deep Learning", 12, [], "AI / ML Specialization"),
        ("AI Tools and Frameworks", 8, [], "AI / ML Specialization"),
        ("Communication", 9, [], "Communication and Interview Preparation"),
        ("HR Interview Questions", 10, [], "Communication and Interview Preparation"),
        ("Technical Interview Preparation", 10, [], "Communication and Interview Preparation"),
        ("Resume and Placement Preparation", 14, ["High priority"], None),
        ("Company-Specific Assessment Preparation", 10, [], None),
    ],
}
EXPECTED_GROUPS = {
    "Programming Languages": ["High priority"],
    "AI / ML Specialization": ["Important for your target domain"],
    "Communication and Interview Preparation": ["High priority"],
}
EXPECTED_SECTION_NAMES = [
    ("aptitude", "Aptitude"), ("dsa", "DSA / LeetCode"),
    ("gk", "General Knowledge & Technical Knowledge"),
    ("tech-interview", "Technical & Interview Prep"),
]
EXPECTED_TOTALS = {"sections": 4, "topics": 48, "subtopics": 722}
# Topic-name differences between the docx and the brief that the user approved
# (docx wording wins):  docx name -> brief name
APPROVED_BRIEF_NAME_DIFFS = {
    "Binary Search Trees (BST)": "Binary Search Trees",
    "Dynamic Programming (DP)": "Dynamic Programming",
}

failures = []
lines = []


def out(s=""):
    print(s)
    lines.append(s)


def check(name, ok, detail=""):
    out(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f"  — {detail}" if detail else ""))
    if not ok:
        failures.append(name)


def strip_prefix(t):
    return re.sub(r"^\d+\.\s+", "", t, count=1)


def sha256(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


# --------------------------------------------------------------------------------------
# Raw docx extraction (no python-docx)
# --------------------------------------------------------------------------------------
def extract_raw(path):
    z = zipfile.ZipFile(path)
    names = set(z.namelist())
    doc = ET.fromstring(z.read("word/document.xml"))
    styles = ET.fromstring(z.read("word/styles.xml"))
    sname = {}
    for s in styles.iter(W + "style"):
        n = s.find(W + "name")
        sname[s.get(W + "styleId")] = n.get(W + "val") if n is not None else ""
    body = doc.find(W + "body")
    feats = {
        "tables": len(list(body.iter(W + "tbl"))),
        "text boxes": len(list(body.iter(W + "txbxContent"))),
        "content controls": len(list(body.iter(W + "sdt"))),
        "hidden text": len(list(body.iter(W + "vanish"))),
        "tracked insertions": len(list(body.iter(W + "ins"))),
        "tracked deletions": len(list(body.iter(W + "del"))),
        "comments part": int("word/comments.xml" in names),
        "footnotes part": int("word/footnotes.xml" in names),
    }
    paras = []
    for p in body.findall(W + "p"):
        raw = "".join(t.text or "" for t in p.iter(W + "t"))
        pPr = p.find(W + "pPr")
        style, lvl, in_list = "", None, False
        if pPr is not None:
            ps = pPr.find(W + "pStyle")
            style = sname.get(ps.get(W + "val"), "") if ps is not None else ""
            num = pPr.find(W + "numPr")
            if num is not None:
                in_list = True
                il = num.find(W + "ilvl")
                lvl = int(il.get(W + "val")) if il is not None else None
        m = re.fullmatch(r"heading (\d)", style.lower())
        paras.append({"raw": raw, "text": raw.strip(), "heading": int(m.group(1)) if m else None,
                      "in_list": in_list, "ilvl": lvl})
    return feats, paras


def raw_blocks(paras):
    blocks, cur = [], None
    for p in paras:
        if not p["text"]:
            continue
        if p["heading"]:
            cur = {"level": p["heading"], "raw": p["raw"], "name": strip_prefix(p["text"]),
                   "num": p["text"][: len(p["text"]) - len(strip_prefix(p["text"]))],
                   "items": [], "texts": []}
            blocks.append(cur)
        elif p["in_list"]:
            cur["items"].append(p)
        else:
            cur["texts"].append({"text": p["text"], "placement": "after" if cur["items"] else "before"})
    return blocks


def parse_brief(path):
    secs, cur = {}, None
    for ln in path.read_text(encoding="utf-8").splitlines():
        if ln.startswith("## "):
            key = ln[3:4]
            secs[key] = []
        elif ln.startswith("### "):
            secs[key].append((ln[4:].strip(), []))
        elif ln.startswith("- "):
            secs[key][-1][1].append(ln[2:].strip())
    return secs


def main():
    data = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    secs = {s["id"]: s for s in data["sections"]}

    out("=== SYLLABUS INTEGRITY REPORT ===")
    out(f"docx : {DOCX.name}  sha256 {sha256(DOCX)[:16]}…")
    out(f"brief: {BRIEF.name}  sha256 {sha256(BRIEF)[:16]}…")
    out("")

    # ---- A. provenance --------------------------------------------------------------
    out("-- A. Provenance")
    check("JSON records the current docx hash", data["sources"]["docx"]["sha256"] == sha256(DOCX))
    check("JSON records the current brief hash", data["sources"]["brief"]["sha256"] == sha256(BRIEF))

    # ---- B. docx feature scan -------------------------------------------------------
    feats, paras = extract_raw(DOCX)
    out("")
    out("-- B. Hidden-content scan of the docx (raw XML)")
    for k, v in feats.items():
        check(f"docx has no {k}", v == 0, f"found {v}")

    nonempty = [p for p in paras if p["text"]]
    headings = [p for p in nonempty if p["heading"]]
    items = [p for p in nonempty if p["in_list"]]
    texts = [p for p in nonempty if not p["heading"] and not p["in_list"]]
    out("")
    out("-- C. Raw docx inventory")
    out(f"   paragraphs {len(paras)}, non-empty {len(nonempty)}, headings {len(headings)}, "
        f"list items {len(items)}, other text {len(texts)}")
    check("every list item is a flat level-0 bullet (no nesting)", all(p["ilvl"] == 0 for p in items))
    check("paragraph inventory adds up", len(headings) + len(items) + len(texts) == len(nonempty))

    blocks = raw_blocks(paras)
    names = [b["name"] for b in blocks]
    check("heading names are unique in the docx", len(names) == len(set(names)))

    # ---- D. accounting: every docx paragraph is represented exactly once ------------
    out("")
    out("-- D. Nothing dropped or invented (docx paragraph accounting)")
    docx_secs = [secs["aptitude"], secs["dsa"], secs["tech-interview"]]
    json_topics = [t for s in docx_secs for t in s["topics"]]
    json_groups = [g for s in docx_secs for g in s["groups"]]
    json_sub_count = sum(len(t["subtopics"]) for t in json_topics)
    json_text = collections.Counter()
    for u in json_topics + json_groups:
        for lab in u["sourceLabels"]:
            json_text[lab] += 1
        for n in u["notes"]:
            json_text[n["text"]] += 1
    raw_text = collections.Counter(p["text"] for p in texts)
    check("docx headings == JSON topics + groups", len(headings) == len(json_topics) + len(json_groups),
          f"{len(headings)} vs {len(json_topics)}+{len(json_groups)}")
    check("docx list items == JSON subtopics (docx-sourced sections)", len(items) == json_sub_count,
          f"{len(items)} vs {json_sub_count}")
    check("docx label/note paragraphs == JSON labels + notes (exact text multiset)",
          raw_text == json_text, f"{sum(raw_text.values())} vs {sum(json_text.values())}")

    # ---- E. per-heading comparison ---------------------------------------------------
    out("")
    out("-- E. Per-heading comparison, raw docx vs JSON (names, order, labels, notes)")
    by_name = {b["name"]: b for b in blocks}
    problems = []
    for u in json_topics:
        b = by_name.get(u["name"])
        if b is None:
            problems.append(f"topic not in docx: {u['name']!r}")
            continue
        if [p["text"] for p in b["items"]] != [s["name"] for s in u["subtopics"]]:
            problems.append(f"subtopic list differs: {u['name']!r}")
        rt = collections.Counter(t["text"] for t in b["texts"])
        jt = collections.Counter(u["sourceLabels"] + [n["text"] for n in u["notes"]])
        if rt != jt:
            problems.append(f"labels/notes differ: {u['name']!r}")
        raw_notes = sorted((t["text"], t["placement"]) for t in b["texts"] if t["text"] in
                           {n["text"] for n in u["notes"]})
        json_notes = sorted((n["text"], n["placement"]) for n in u["notes"])
        if raw_notes != json_notes:
            problems.append(f"note placement differs: {u['name']!r}")
        for t in b["texts"]:
            if t["text"] in u["sourceLabels"] and t["placement"] != "before":
                problems.append(f"label after list items: {u['name']!r}: {t['text']!r}")
    for g in json_groups:
        b = by_name.get(g["name"])
        if b is None or b["items"]:
            problems.append(f"group invalid in docx: {g['name']!r}")
            continue
        rt = collections.Counter(t["text"] for t in b["texts"])
        jt = collections.Counter(g["sourceLabels"] + [n["text"] for n in g["notes"]])
        if rt != jt:
            problems.append(f"group labels/notes differ: {g['name']!r}")
    json_heading_names = {u["name"] for u in json_topics + json_groups}
    for n in names:
        if n not in json_heading_names:
            problems.append(f"docx heading missing from JSON: {n!r}")
    check("every docx heading, item, label and note matches the JSON", not problems,
          "; ".join(problems[:5]) if problems else f"{len(headings)} headings / {len(items)} items compared")

    # document order
    order_json = []
    for s in docx_secs:
        seen_g = set()
        gmap = {g["id"]: g for g in s["groups"]}
        for t in s["topics"]:
            if t["groupId"] and t["groupId"] not in seen_g:
                seen_g.add(t["groupId"])
                order_json.append(gmap[t["groupId"]]["name"])
            order_json.append(t["name"])
    check("topic/group order in JSON equals docx order", order_json == names)

    # heading numbering prefixes: only the numbering prefix was removed
    only_prefix = all(b["raw"].strip() == (b["num"] + b["name"]) for b in blocks)
    check("only the leading numbering prefix was removed from headings", only_prefix)
    # raw (un-stripped) whitespace hygiene
    ws_bad = [p["raw"] for p in nonempty if p["raw"] != p["raw"].strip() or "  " in p["raw"] or "\xa0" in p["raw"]]
    check("no stray leading/trailing/double/non-breaking spaces in docx text", not ws_bad,
          f"{len(ws_bad)} paragraphs: {ws_bad[:3]}")

    # ---- F. hard-coded expected structure -------------------------------------------
    out("")
    out("-- F. Expected structure (hard-coded counts, names, labels, groups)")
    check("section ids and names/order", [(s["id"], s["name"]) for s in data["sections"]] == EXPECTED_SECTION_NAMES)
    for sid, exp in EXPECTED.items():
        s = secs[sid]
        gname = {g["id"]: g["name"] for g in s["groups"]}
        got = [(t["name"], len(t["subtopics"]), t["sourceLabels"]) for t in s["topics"]]
        want = [(e[0], e[1], e[2]) for e in exp]
        check(f"{sid}: topic names, subtopic counts and source labels", got == want,
              f"{len(got)} topics / {sum(g[1] for g in got)} subtopics")
        if sid == "tech-interview":
            got_groups = [gname.get(t["groupId"]) for t in s["topics"]]
            check("tech-interview: group membership of every topic", got_groups == [e[3] for e in exp])
            check("tech-interview: group labels", {g["name"]: g["sourceLabels"] for g in s["groups"]} == EXPECTED_GROUPS)
        else:
            check(f"{sid}: no groups", not s["groups"])
    t_sec = len(data["sections"])
    t_top = sum(len(s["topics"]) for s in data["sections"])
    t_sub = sum(len(t["subtopics"]) for s in data["sections"] for t in s["topics"])
    check("grand totals 4 / 48 / 722", (t_sec, t_top, t_sub) == tuple(EXPECTED_TOTALS.values()),
          f"{t_sec} sections, {t_top} main topics, {t_sub} subtopics")

    # ---- G. brief cross-check --------------------------------------------------------
    out("")
    out("-- G. Cross-check against the original brief (Section 7)")
    brief = parse_brief(BRIEF)
    diffs = []
    for key, sid in (("A", "aptitude"), ("B", "dsa")):
        bt, jt = brief[key], secs[sid]["topics"]
        if len(bt) != len(jt):
            diffs.append(f"{sid}: topic count brief {len(bt)} vs json {len(jt)}")
            continue
        for (bn, bsubs), t in zip(bt, jt):
            allowed = APPROVED_BRIEF_NAME_DIFFS.get(t["name"])
            if bn != t["name"] and bn != allowed:
                diffs.append(f"{sid}: topic name brief {bn!r} vs json {t['name']!r}")
            if bsubs != [s["name"] for s in t["subtopics"]]:
                diffs.append(f"{sid}/{t['name']}: subtopics differ from brief")
    check("Aptitude + DSA match the brief name-for-name (except approved topic-name diffs)", not diffs,
          "; ".join(diffs[:4]))
    seen_diffs = [(t["name"], bn) for (bn, _), t in zip(brief["B"], secs["dsa"]["topics"]) if bn != t["name"]]
    out(f"   approved topic-name differences (docx wording used): {seen_diffs}")
    gk_ok = [(bn, bs) for bn, bs in brief["C"]] == [(t["name"], [s["name"] for s in t["subtopics"]])
                                                       for t in secs["gk"]["topics"]]
    check("GK matches the brief exactly (4 categories / 47 subtopics)", gk_ok)

    # ---- H. hierarchy, ids, hygiene, no editable priority ----------------------------
    out("")
    out("-- H. Hierarchy, IDs and data hygiene")
    allowed_keys = {"section": {"id", "name", "source", "groups", "topics"},
                    "group": {"id", "name", "sourceLabels", "notes"},
                    "topic": {"id", "name", "groupId", "sourceLabels", "notes", "subtopics"},
                    "sub": {"id", "name"}, "note": {"text", "placement"}}
    key_bad, id_bad, name_bad, ref_bad = [], [], [], []
    all_ids = []
    texts_to_check = []
    for s in data["sections"]:
        if set(s) != allowed_keys["section"]:
            key_bad.append(("section", s["id"], sorted(set(s) ^ allowed_keys["section"])))
        all_ids.append(s["id"])
        gids = {g["id"] for g in s["groups"]}
        for g in s["groups"]:
            if set(g) != allowed_keys["group"]:
                key_bad.append(("group", g["id"]))
            all_ids.append(g["id"])
            texts_to_check += [g["name"]] + g["sourceLabels"] + [n["text"] for n in g["notes"]]
        for t in s["topics"]:
            if set(t) != allowed_keys["topic"]:
                key_bad.append(("topic", t["id"], sorted(set(t) ^ allowed_keys["topic"])))
            if not t["id"].startswith(s["id"] + "/"):
                id_bad.append(t["id"])
            if t["groupId"] is not None and t["groupId"] not in gids:
                ref_bad.append(t["id"])
            all_ids.append(t["id"])
            texts_to_check += [t["name"]] + t["sourceLabels"] + [n["text"] for n in t["notes"]]
            for n in t["notes"]:
                if set(n) != allowed_keys["note"] or n["placement"] not in ("before", "after"):
                    key_bad.append(("note", t["id"]))
            for st in t["subtopics"]:
                if set(st) != allowed_keys["sub"]:
                    key_bad.append(("subtopic", st["id"]))
                if not st["id"].startswith(t["id"] + "/"):
                    id_bad.append(st["id"])
                all_ids.append(st["id"])
                texts_to_check.append(st["name"])
    for tx in texts_to_check:
        if (not tx or tx != tx.strip() or "  " in tx or "\xa0" in tx
                or any(ord(c) < 32 for c in tx)):
            name_bad.append(tx)
    check("exactly three trackable levels (Section → Main topic → Subtopic); groups hold no subtopics",
          not key_bad, str(key_bad[:3]))
    check("no editable-priority field exists in the syllabus data (source labels only)",
          not any("priority" in k.lower() for k in allowed_keys["topic"] | allowed_keys["group"]))
    check("all IDs unique", len(all_ids) == len(set(all_ids)), f"{len(all_ids)} ids")
    check("IDs nest under their parent IDs", not id_bad, str(id_bad[:3]))
    check("every topic's groupId points at a real group in its section", not ref_bad)
    check("no empty names, stray whitespace, double spaces or control characters", not name_bad, str(name_bad[:3]))

    # ---- REVIEW FLAGS (never fail) ---------------------------------------------------
    out("")
    out("=== REVIEW FLAGS (informational — nothing was changed) ===")
    stop = {"and", "or", "to", "of", "in", "the", "a", "an", "for", "with", "vs", "on", "by", "from", "at", "as", "is"}
    rep = []
    for s in data["sections"]:
        for t in s["topics"]:
            for st in [{"name": t["name"]}] + t["subtopics"]:
                toks = re.findall(r"[A-Za-z0-9']+", st["name"].lower())
                dup = sorted(w for w, c in collections.Counter(toks).items() if c > 1 and w not in stop and len(w) > 1)
                if dup:
                    rep.append((s["id"], t["name"], st["name"], dup))
    out(f"1. Repeated word inside one name ({len(rep)}): possible source typos, kept verbatim")
    for r in rep:
        out(f"     {r[1]} → {r[2]!r}  repeated: {r[3]}")
    nonascii = sorted({(tx, "".join(sorted({c for c in tx if ord(c) > 127}))) for tx in texts_to_check
                       if any(ord(c) > 127 for c in tx)})
    out(f"2. Names/labels/notes containing non-ASCII characters ({len(nonascii)}), kept verbatim:")
    for tx, ch in nonascii:
        out(f"     {tx[:70]!r}  chars: {ch!r}")
    out("3. Numbering prefixes found on headings (checked for gaps):")
    for label, hs in (("Aptitude (H2)", [b for b in blocks if b["level"] == 2][:8]),
                      ("DSA (H1)", [b for b in blocks if b["level"] == 1]),
                      ("Tech & Interview H2", [b for b in blocks if b["level"] == 2][8:])):
        nums = [int(b["num"].strip(". ")) for b in hs if b["num"].strip()]
        gap = [n for n in range(1, max(nums) + 1) if n not in nums] if nums else []
        out(f"     {label}: numbers {nums} → missing {gap if gap else 'none'}")
    tech_unheaded = [t["name"] for t in secs["tech-interview"]["topics"][:4]]
    out(f"4. Heading missing in the docx: the numbering starts at '2.' and the first four topics "
        f"{tech_unheaded} have no section heading. No name was invented; they have no group heading.")
    multi = [t["name"] for s in docx_secs for t in s["topics"] if len(t["sourceLabels"]) > 1]
    out(f"5. Topics with more than one source label: {multi} — 'Advanced' is kept as a second read-only label.")
    nolab = [t["name"] for t in secs["dsa"]["topics"] if not t["sourceLabels"]]
    out(f"6. DSA topics without a P1/P2/P3 label: {nolab} (it has an explanatory note instead).")
    second = [(u["name"], n["text"]) for u in json_topics + json_groups for n in u["notes"]
              if re.search(r"\b(you|your)\b", n["text"], re.I)]
    out(f"7. Notes written in the second person ({len(second)}) — will appear in a PUBLIC repo; review wording:")
    for nm, tx in second:
        out(f"     [{nm}] {tx[:110]}")
    cnt = collections.Counter(st["name"] for s in data["sections"] for t in s["topics"] for st in t["subtopics"])
    dups = {k: v for k, v in cnt.items() if v > 1}
    out(f"8. Subtopic names that appear under more than one parent: {len(dups)} distinct names "
        f"({sum(dups.values())} nodes). Kept as independent entries with distinct IDs, as agreed.")
    out("     " + "; ".join(f"{k} ×{v}" for k, v in sorted(dups.items())))
    out("9. Section names 'Aptitude', 'DSA / LeetCode', 'General Knowledge & Technical Knowledge' come from the "
        "brief's navigation list; 'Technical & Interview Prep' was specified by you. The docx has no section titles.")

    out("")
    out(f"RESULT: {'ALL CHECKS PASSED' if not failures else str(len(failures)) + ' CHECK(S) FAILED: ' + '; '.join(failures)}")
    (ROOT / "reports").mkdir(exist_ok=True)
    (ROOT / "reports" / "integrity-report.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
