#!/usr/bin/env python3
"""Cross-language search benchmark port (Python 3, standard library only).

Reads the same generated workload (records.tsv + queries.tsv) as the other
language ports and runs the identical scoring/ranking hot path.
"""
import json
import math
import os
import sys
import time

FUNCTION_WORDS = {
    "loader", "line-item", "payout", "sankey", "forecast", "conversation",
    "contact", "receipt", "order-confirmation", "testimonial", "timeline", "comparison",
    "toast", "command", "accordion", "breadcrumb", "dropdown", "picker", "carousel", "player",
    "map", "progress", "spinner", "gallery", "itinerary", "suggestion", "credit", "stacked",
    "cta", "theme-switch", "toggle", "password-reset", "invite", "upload", "permission-denied",
    "change-plan", "subscription", "order-tracking", "booking",
    "dashboard", "login", "invoice", "table", "pricing", "faq", "sidebar", "checkout",
    "onboarding", "setting", "calendar", "form", "navigation", "footer", "hero", "chart",
    "payment", "transfer", "order-summary", "workspace", "inbox", "issue-detail",
    "project-management", "pipeline", "otp", "audit-log", "workflow", "kanban", "signup",
    "invoice-list", "empty-state", "file-manager", "date-picker", "date-range-picker",
    "search-result",
}

SYNONYMS = {
    "elegant": ["luxury"], "premium": ["luxury"], "luxurious": ["luxury"], "exclusive": ["luxury"],
    "upscale": ["luxury"], "clean": ["minimal"], "minimalist": ["minimal"],
    "minimalistic": ["minimal"], "simple": ["minimal"], "frosted": ["glassmorphism"],
    "glass": ["glassmorphism"], "glow": ["neon-glow"], "3d": ["3d-render"], "render": ["3d-render"],
    "noise": ["grain-texture"], "grain": ["grain-texture"], "grainy": ["grain-texture"],
    "saas": ["productivity", "developer-tool", "ai-product"], "portfolio": ["agency"],
    "studio": ["agency"], "shop": ["ecommerce"], "store": ["ecommerce"], "commerce": ["ecommerce"],
    "fashion": ["ecommerce"], "finance": ["fintech"], "bank": ["banking"], "banking": ["bank"],
    "web3": ["crypto"], "blockchain": ["crypto"], "ai": ["ai-product"], "dev": ["developer-tool"],
    "developer": ["developer-tool"], "devtool": ["developer-tool", "developer"],
    "graph": ["data-viz", "chart"], "landing": ["website", "landing-page"],
    "typography": ["type"], "font": ["type"], "serif": ["serif-type"], "mono": ["mono-type"],
    "monospace": ["mono-type"], "animation": ["motion"], "animated": ["motion"],
    "moving": ["motion"], "interior": ["architecture"], "bento": ["bento-grid"],
    "scifi": ["futuristic"], "sci-fi": ["futuristic"], "techy": ["futuristic"],
    "vintage": ["retro"], "y2k": ["retro"], "fun": ["playful"], "colorful": ["playful"],
    "colourful": ["playful"], "moody": ["cinematic"], "atmospheric": ["cinematic"],
    "photo": ["photography"], "photos": ["photography"], "illustrated": ["illustration"],
    "doodle": ["hand-drawn"],
}

LABEL_ONLY_EXTRA = {
    "restaurant", "magazine", "analytics", "data", "bank", "banking", "transaction",
    "transactions", "support", "billing",
}

NONE, VIEWPORT, THEME, LOGIN, CHAT, KIND, FILE_MANAGER, INVOICE_LIST, WHITE, ANIMATED, MOTION, DASHBOARD = range(12)


def singular(token):
    if len(token) > 3 and token.endswith("s") and not token.endswith("ss") and not token.endswith("as"):
        return token[:-1]
    return token


def describe(term):
    key = singular(term)
    special = NONE
    if term in ("mobile", "desktop"):
        special = VIEWPORT
    elif term in ("dark", "light"):
        special = THEME
    elif term == "login":
        special = LOGIN
    elif term in ("chat", "message"):
        special = CHAT
    elif term in ("map", "website"):
        special = KIND
    elif term == "file-manager":
        special = FILE_MANAGER
    elif term == "invoice-list":
        special = INVOICE_LIST
    elif term == "white":
        special = WHITE
    elif term in ("animated", "animation"):
        special = ANIMATED
    elif term == "motion":
        special = MOTION
    elif term in ("dashboard", "dashboards"):
        special = DASHBOARD
    elif term in ("hero", "footer", "pricing"):
        special = KIND
    label_only = special == NONE and (key in FUNCTION_WORDS or term in LABEL_ONLY_EXTRA)
    return (term, key, SYNONYMS.get(key, ()), label_only, special)


def has_vocab(word_set, desc):
    term, key, synonyms, _label_only, _special = desc
    if term in word_set or key in word_set:
        return True
    for alt in synonyms:
        if alt in word_set:
            return True
    return False


def matches(rec, desc):
    term, _key, _synonyms, label_only, special = desc
    if special == NONE:
        return has_vocab(rec.labels if label_only else rec.words, desc)
    if special == VIEWPORT:
        return rec.viewport == term
    if special == THEME:
        return rec.theme == term
    if special == LOGIN:
        return rec.login_tag or rec.kind == "login"
    if special == CHAT:
        return "chat" in rec.labels or "message" in rec.labels
    if special == KIND:
        return rec.kind == term
    if special == FILE_MANAGER:
        return "file-manager" in rec.labels or "file-management" in rec.labels
    if special == INVOICE_LIST:
        return "invoice" in rec.labels and "list" in rec.labels
    if special == WHITE:
        return rec.theme == "light" and "white" in rec.words
    if special == ANIMATED:
        return rec.motion
    if special == MOTION:
        return rec.motion or "motion" in rec.words
    return rec.kind == "dashboard" or (rec.kind == "interface" and "dashboard" in rec.labels)


class Record:
    __slots__ = ("id", "norm_title", "lower_title", "kind", "viewport", "theme", "motion",
                 "selection", "quality", "source_id", "login_tag", "tags_lower", "labels",
                 "words", "primary")


class Query:
    __slots__ = ("raw", "normalized", "terms", "term_descs", "excluded_descs", "phrase",
                 "subject_idx", "required_idx")


def to_set(value):
    return set(value.split("\x1f")) if value else set()


def load(workload):
    records = []
    with open(os.path.join(workload, "records.tsv"), "r", encoding="utf-8", newline="") as handle:
        for line in handle.read().split("\n"):
            if not line:
                continue
            cols = line.split("\t")
            if len(cols) != 15:
                raise ValueError("records.tsv: expected 15 columns, got %d" % len(cols))
            rec = Record()
            rec.id = cols[0]
            rec.norm_title = cols[1]
            rec.lower_title = cols[2]
            rec.kind = cols[3]
            rec.viewport = cols[4]
            rec.theme = cols[5]
            rec.motion = cols[6] == "1"
            rec.selection = cols[7]
            rec.quality = 50 if cols[8] == "" else int(cols[8])
            rec.source_id = cols[9]
            rec.login_tag = cols[10] == "1"
            rec.tags_lower = to_set(cols[11])
            rec.labels = to_set(cols[12])
            rec.words = to_set(cols[13])
            rec.primary = to_set(cols[14])
            records.append(rec)
    queries = []
    with open(os.path.join(workload, "queries.tsv"), "r", encoding="utf-8", newline="") as handle:
        for line in handle.read().split("\n"):
            if not line:
                continue
            cols = line.split("\t")
            if len(cols) != 8:
                raise ValueError("queries.tsv: expected 8 columns, got %d" % len(cols))
            q = Query()
            q.raw = cols[1]
            q.normalized = cols[2]
            q.terms = cols[3].split(" ") if cols[3] else []
            q.term_descs = [describe(term) for term in q.terms]
            index_of = {term: i for i, term in enumerate(q.terms)}
            q.excluded_descs = [describe(term) for term in (cols[4].split(" ") if cols[4] else [])]
            q.phrase = cols[5]
            q.subject_idx = [index_of[t] for t in (cols[6].split(" ") if cols[6] else []) if t in index_of]
            q.required_idx = [index_of.get(t, -1) for t in (cols[7].split(" ") if cols[7] else [])]
            queries.append(q)
    return records, queries


def evaluate_query(q, records):
    out = []
    terms = q.terms
    term_descs = q.term_descs
    term_count = len(terms)
    excluded_descs = q.excluded_descs
    required_idx = q.required_idx
    subject_idx = q.subject_idx
    has_required = bool(required_idx)
    has_subject = bool(subject_idx)
    for rec in records:
        skip = False
        for desc in excluded_descs:
            if matches(rec, desc):
                skip = True
                break
        if skip:
            continue
        if rec.id == q.normalized or (term_count == 1 and rec.kind == terms[0]) or rec.lower_title == q.normalized:
            rank = 0.0
        elif term_count == 0:
            if excluded_descs or not q.normalized:
                rank = 0.0
            elif q.normalized in rec.lower_title:
                rank = 1.0
            else:
                continue
        else:
            hits = []
            for i in range(term_count):
                desc = term_descs[i]
                if matches(rec, desc):
                    hits.append(i)
            if has_required:
                ok = True
                for idx in required_idx:
                    if idx < 0 or idx not in hits:
                        ok = False
                        break
                if not ok:
                    continue
            if has_subject:
                found = False
                for idx in subject_idx:
                    if idx in hits:
                        found = True
                        break
                if not found:
                    continue
            missing = term_count - len(hits)
            if missing > term_count // 2:
                continue
            primary_hits = 0
            for idx in hits:
                term = terms[idx]
                if term in ("dark", "light", "mobile", "desktop"):
                    continue
                if has_vocab(rec.primary, term_descs[idx]):
                    primary_hits += 1
            if missing:
                rank = 3 + missing + (len(hits) - primary_hits) / term_count
            elif rec.lower_title == q.phrase:
                rank = 0.0
            elif q.phrase in rec.lower_title or q.phrase in rec.tags_lower:
                rank = 1.0
            else:
                rank = 2 + (len(hits) - primary_hits) / len(hits)
        tier = 0 if rec.selection == "featured" else (1 if rec.selection == "" else 2)
        score = int(math.floor(rank * 1000 + 0.5)) + tier * 100 + (100 - rec.quality)
        out.append([score, rec])
    out.sort(key=lambda item: (item[0], item[1].norm_title, item[1].id))
    if q.normalized:
        seen = set()
        for item in out:
            rec = item[1]
            source = rec.source_id if rec.source_id else rec.id
            if source in seen:
                item[0] += 100000
            seen.add(source)
        out.sort(key=lambda item: (item[0], item[1].norm_title, item[1].id))
    ids = ",".join(item[1].id for item in out[:6])
    return "%d:%s" % (len(out), ids)


def fnv1a(lines):
    value = 0xcbf29ce484222325
    for line in lines:
        for byte in (line + "\n").encode("utf-8"):
            value ^= byte
            value = (value * 0x100000001b3) & 0xFFFFFFFFFFFFFFFF
    return "%016x" % value


def percentile(sorted_samples, fraction):
    if not sorted_samples:
        return 0.0
    index = min(len(sorted_samples) - 1, max(0, int(math.ceil(fraction * len(sorted_samples))) - 1))
    return sorted_samples[index]


def main():
    workload = None
    iters = 2
    repeat = 3
    for arg in sys.argv[1:]:
        if arg.startswith("--workload="):
            workload = arg.split("=", 1)[1]
        elif arg.startswith("--iters="):
            iters = max(1, int(arg.split("=", 1)[1]))
        elif arg.startswith("--repeat="):
            repeat = max(1, int(arg.split("=", 1)[1]))
    if not workload:
        raise SystemExit("Pass --workload=<dir>")

    start = time.perf_counter()
    records, queries = load(workload)
    load_ms = (time.perf_counter() - start) * 1000.0

    start = time.perf_counter()
    expected = [evaluate_query(q, records) for q in queries]
    cold_ms = (time.perf_counter() - start) * 1000.0

    samples = []
    deterministic = True
    for _ in range(iters):
        for i, q in enumerate(queries):
            t0 = time.perf_counter()
            for _ in range(repeat):
                result = evaluate_query(q, records)
            samples.append((time.perf_counter() - t0) * 1000.0 / repeat)
            if result != expected[i]:
                deterministic = False
    warm_total = sum(samples)
    ordered = sorted(samples)
    mean = warm_total / len(samples) if samples else 0.0
    round3 = lambda x: round(x, 3)
    output = {
        "language": "Python",
        "loadMs": round3(load_ms),
        "records": len(records),
        "queries": len(queries),
        "iters": iters,
        "coldMeanMs": round3(cold_ms / max(1, len(queries))),
        "meanMs": round3(mean),
        "p50Ms": round3(percentile(ordered, 0.5)),
        "p95Ms": round3(percentile(ordered, 0.95)),
        "minMs": round3(ordered[0] if ordered else 0.0),
        "maxMs": round3(ordered[-1] if ordered else 0.0),
        "warmTotalMs": round3(warm_total),
        "qps": round3(len(samples) / warm_total * 1000.0) if warm_total > 0 else 0.0,
        "deterministic": deterministic,
        "digest": fnv1a(expected),
        "results": expected,
    }
    sys.stdout.write(json.dumps(output, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
