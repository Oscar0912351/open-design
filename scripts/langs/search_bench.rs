// Cross-language search benchmark port (Rust, standard library only).
//
// Reads the same generated workload (records.tsv + queries.tsv) as the other
// language ports and runs the identical scoring/ranking hot path.
use std::collections::{HashMap, HashSet};
use std::env;
use std::fs;
use std::path::Path;
use std::time::Instant;

const S_NONE: u8 = 0;
const S_VIEWPORT: u8 = 1;
const S_THEME: u8 = 2;
const S_LOGIN: u8 = 3;
const S_CHAT: u8 = 4;
const S_KIND: u8 = 5;
const S_FILE_MANAGER: u8 = 6;
const S_INVOICE_LIST: u8 = 7;
const S_WHITE: u8 = 8;
const S_ANIMATED: u8 = 9;
const S_MOTION: u8 = 10;
const S_DASHBOARD: u8 = 11;

fn is_function_word(word: &str) -> bool {
    matches!(
        word,
        "loader" | "line-item" | "payout" | "sankey" | "forecast" | "conversation"
            | "contact" | "receipt" | "order-confirmation" | "testimonial" | "timeline"
            | "comparison" | "toast" | "command" | "accordion" | "breadcrumb" | "dropdown"
            | "picker" | "carousel" | "player" | "map" | "progress" | "spinner" | "gallery"
            | "itinerary" | "suggestion" | "credit" | "stacked" | "cta" | "theme-switch"
            | "toggle" | "password-reset" | "invite" | "upload" | "permission-denied"
            | "change-plan" | "subscription" | "order-tracking" | "booking" | "dashboard"
            | "login" | "invoice" | "table" | "pricing" | "faq" | "sidebar" | "checkout"
            | "onboarding" | "setting" | "calendar" | "form" | "navigation" | "footer"
            | "hero" | "chart" | "payment" | "transfer" | "order-summary" | "workspace"
            | "inbox" | "issue-detail" | "project-management" | "pipeline" | "otp"
            | "audit-log" | "workflow" | "kanban" | "signup" | "invoice-list"
            | "empty-state" | "file-manager" | "date-picker" | "date-range-picker"
            | "search-result"
    )
}

fn synonyms_for(key: &str) -> &'static [&'static str] {
    match key {
        "elegant" | "premium" | "luxurious" | "exclusive" | "upscale" => &["luxury"],
        "clean" | "minimalist" | "minimalistic" | "simple" => &["minimal"],
        "frosted" | "glass" => &["glassmorphism"],
        "glow" => &["neon-glow"],
        "3d" | "render" => &["3d-render"],
        "noise" | "grain" | "grainy" => &["grain-texture"],
        "saas" => &["productivity", "developer-tool", "ai-product"],
        "portfolio" | "studio" => &["agency"],
        "shop" | "store" | "commerce" | "fashion" => &["ecommerce"],
        "finance" => &["fintech"],
        "bank" => &["banking"],
        "banking" => &["bank"],
        "web3" | "blockchain" => &["crypto"],
        "ai" => &["ai-product"],
        "dev" | "developer" => &["developer-tool"],
        "devtool" => &["developer-tool", "developer"],
        "graph" => &["data-viz", "chart"],
        "landing" => &["website", "landing-page"],
        "typography" | "font" => &["type"],
        "serif" => &["serif-type"],
        "mono" | "monospace" => &["mono-type"],
        "animation" | "animated" | "moving" => &["motion"],
        "interior" => &["architecture"],
        "bento" => &["bento-grid"],
        "scifi" | "sci-fi" | "techy" => &["futuristic"],
        "vintage" | "y2k" => &["retro"],
        "fun" | "colorful" | "colourful" => &["playful"],
        "moody" | "atmospheric" => &["cinematic"],
        "photo" | "photos" => &["photography"],
        "illustrated" => &["illustration"],
        "doodle" => &["hand-drawn"],
        _ => &[],
    }
}

fn is_label_only_extra(term: &str) -> bool {
    matches!(
        term,
        "restaurant" | "magazine" | "analytics" | "data" | "bank" | "banking" | "transaction"
            | "transactions" | "support" | "billing"
    )
}

fn singular(token: &str) -> String {
    if token.len() > 3
        && token.ends_with('s')
        && !token.ends_with("ss")
        && !token.ends_with("as")
    {
        token[..token.len() - 1].to_string()
    } else {
        token.to_string()
    }
}

struct Desc {
    term: String,
    singular: String,
    synonyms: Vec<String>,
    label_only: bool,
    special: u8,
}

fn describe(term: &str) -> Desc {
    let key = singular(term);
    let special = match term {
        "mobile" | "desktop" => S_VIEWPORT,
        "dark" | "light" => S_THEME,
        "login" => S_LOGIN,
        "chat" | "message" => S_CHAT,
        "map" | "website" | "hero" | "footer" | "pricing" => S_KIND,
        "file-manager" => S_FILE_MANAGER,
        "invoice-list" => S_INVOICE_LIST,
        "white" => S_WHITE,
        "animated" | "animation" => S_ANIMATED,
        "motion" => S_MOTION,
        "dashboard" | "dashboards" => S_DASHBOARD,
        _ => S_NONE,
    };
    let label_only = special == S_NONE && (is_function_word(&key) || is_label_only_extra(term));
    Desc {
        term: term.to_string(),
        singular: key.clone(),
        synonyms: synonyms_for(&key).iter().map(|s| (*s).to_string()).collect(),
        label_only,
        special,
    }
}

struct Rec {
    id: String,
    norm_title: String,
    lower_title: String,
    kind: String,
    viewport: String,
    theme: String,
    motion: bool,
    selection: String,
    quality: i64,
    source_id: String,
    login_tag: bool,
    tags_lower: HashSet<String>,
    labels: HashSet<String>,
    words: HashSet<String>,
    primary: HashSet<String>,
}

struct Query {
    normalized: String,
    terms: Vec<String>,
    term_descs: Vec<Desc>,
    excluded_descs: Vec<Desc>,
    phrase: String,
    subject_idx: Vec<usize>,
    required_idx: Vec<isize>,
}

fn has_vocab(set: &HashSet<String>, desc: &Desc) -> bool {
    if set.contains(&desc.term) || set.contains(&desc.singular) {
        return true;
    }
    desc.synonyms.iter().any(|alt| set.contains(alt))
}

fn matches(rec: &Rec, desc: &Desc) -> bool {
    match desc.special {
        S_VIEWPORT => rec.viewport == desc.term,
        S_THEME => rec.theme == desc.term,
        S_LOGIN => rec.login_tag || rec.kind == "login",
        S_CHAT => rec.labels.contains("chat") || rec.labels.contains("message"),
        S_KIND => rec.kind == desc.term,
        S_FILE_MANAGER => rec.labels.contains("file-manager") || rec.labels.contains("file-management"),
        S_INVOICE_LIST => rec.labels.contains("invoice") && rec.labels.contains("list"),
        S_WHITE => rec.theme == "light" && rec.words.contains("white"),
        S_ANIMATED => rec.motion,
        S_MOTION => rec.motion || rec.words.contains("motion"),
        S_DASHBOARD => {
            rec.kind == "dashboard" || (rec.kind == "interface" && rec.labels.contains("dashboard"))
        }
        _ => {
            if desc.label_only {
                has_vocab(&rec.labels, desc)
            } else {
                has_vocab(&rec.words, desc)
            }
        }
    }
}

fn to_set(value: &str) -> HashSet<String> {
    if value.is_empty() {
        HashSet::new()
    } else {
        value.split('\u{1f}').map(|word| word.to_string()).collect()
    }
}

fn split_words(value: &str) -> Vec<&str> {
    if value.is_empty() {
        Vec::new()
    } else {
        value.split(' ').filter(|word| !word.is_empty()).collect()
    }
}

fn load(workload: &str) -> (Vec<Rec>, Vec<Query>) {
    let record_raw = fs::read_to_string(Path::new(workload).join("records.tsv")).expect("read records.tsv");
    let mut records = Vec::new();
    for line in record_raw.split('\n') {
        if line.is_empty() {
            continue;
        }
        let cols: Vec<&str> = line.split('\t').collect();
        if cols.len() != 15 {
            panic!("records.tsv: expected 15 columns, got {}", cols.len());
        }
        let quality: i64 = if cols[8].is_empty() {
            50
        } else {
            cols[8].parse().expect("quality")
        };
        records.push(Rec {
            id: cols[0].to_string(),
            norm_title: cols[1].to_string(),
            lower_title: cols[2].to_string(),
            kind: cols[3].to_string(),
            viewport: cols[4].to_string(),
            theme: cols[5].to_string(),
            motion: cols[6] == "1",
            selection: cols[7].to_string(),
            quality,
            source_id: cols[9].to_string(),
            login_tag: cols[10] == "1",
            tags_lower: to_set(cols[11]),
            labels: to_set(cols[12]),
            words: to_set(cols[13]),
            primary: to_set(cols[14]),
        });
    }
    let query_raw = fs::read_to_string(Path::new(workload).join("queries.tsv")).expect("read queries.tsv");
    let mut queries = Vec::new();
    for line in query_raw.split('\n') {
        if line.is_empty() {
            continue;
        }
        let cols: Vec<&str> = line.split('\t').collect();
        if cols.len() != 8 {
            panic!("queries.tsv: expected 8 columns, got {}", cols.len());
        }
        let term_strings = split_words(cols[3]);
        let terms: Vec<String> = term_strings.iter().map(|s| (*s).to_string()).collect();
        let term_descs: Vec<Desc> = term_strings.iter().map(|s| describe(s)).collect();
        let mut index_of: HashMap<&str, usize> = HashMap::new();
        for (i, term) in term_strings.iter().enumerate() {
            index_of.insert(term, i);
        }
        let excluded_descs: Vec<Desc> = split_words(cols[4]).iter().map(|s| describe(s)).collect();
        let subject_idx: Vec<usize> = split_words(cols[6])
            .iter()
            .filter_map(|term| index_of.get(term).copied())
            .collect();
        let required_idx: Vec<isize> = split_words(cols[7])
            .iter()
            .map(|term| index_of.get(term).map(|i| *i as isize).unwrap_or(-1))
            .collect();
        queries.push(Query {
            normalized: cols[2].to_string(),
            terms,
            term_descs,
            excluded_descs,
            phrase: cols[5].to_string(),
            subject_idx,
            required_idx,
        });
    }
    (records, queries)
}

#[derive(Clone, Copy)]
struct Entry {
    idx: usize,
    score: i64,
}

fn evaluate_query(q: &Query, records: &[Rec]) -> String {
    let mut out: Vec<Entry> = Vec::with_capacity(256);
    let term_count = q.terms.len();
    for (ri, rec) in records.iter().enumerate() {
        if q.excluded_descs.iter().any(|desc| matches(rec, desc)) {
            continue;
        }
        let rank: f64;
        if rec.id == q.normalized
            || (term_count == 1 && rec.kind == q.terms[0])
            || rec.lower_title == q.normalized
        {
            rank = 0.0;
        } else if term_count == 0 {
            if !q.excluded_descs.is_empty() || q.normalized.is_empty() {
                rank = 0.0;
            } else if rec.lower_title.contains(&q.normalized) {
                rank = 1.0;
            } else {
                continue;
            }
        } else {
            let mut hits: Vec<usize> = Vec::with_capacity(term_count);
            for (i, desc) in q.term_descs.iter().enumerate() {
                if matches(rec, desc) {
                    hits.push(i);
                }
            }
            let mut ok = true;
            for &idx in &q.required_idx {
                if idx < 0 || !hits.contains(&(idx as usize)) {
                    ok = false;
                    break;
                }
            }
            if !ok {
                continue;
            }
            if !q.subject_idx.is_empty() && !q.subject_idx.iter().any(|idx| hits.contains(idx)) {
                continue;
            }
            let missing = term_count - hits.len();
            if missing > term_count / 2 {
                continue;
            }
            let mut primary_hits = 0usize;
            for &idx in &hits {
                let term = &q.terms[idx];
                if term == "dark" || term == "light" || term == "mobile" || term == "desktop" {
                    continue;
                }
                if has_vocab(&rec.primary, &q.term_descs[idx]) {
                    primary_hits += 1;
                }
            }
            if missing > 0 {
                rank = 3.0 + missing as f64 + (hits.len() - primary_hits) as f64 / term_count as f64;
            } else if rec.lower_title == q.phrase {
                rank = 0.0;
            } else if rec.lower_title.contains(&q.phrase) || rec.tags_lower.contains(&q.phrase) {
                rank = 1.0;
            } else {
                rank = 2.0 + (hits.len() - primary_hits) as f64 / hits.len() as f64;
            }
        }
        let tier: i64 = if rec.selection == "featured" {
            0
        } else if rec.selection.is_empty() {
            1
        } else {
            2
        };
        let score = (rank * 1000.0 + 0.5).floor() as i64 + tier * 100 + (100 - rec.quality);
        out.push(Entry { idx: ri, score });
    }
    let sort_out = |items: &mut Vec<Entry>| {
        items.sort_by(|a, b| {
            let ra = &records[a.idx];
            let rb = &records[b.idx];
            a.score
                .cmp(&b.score)
                .then_with(|| ra.norm_title.cmp(&rb.norm_title))
                .then_with(|| ra.id.cmp(&rb.id))
        });
    };
    sort_out(&mut out);
    if !q.normalized.is_empty() {
        let mut seen: HashSet<&str> = HashSet::new();
        for entry in &mut out {
            let rec = &records[entry.idx];
            let source = if rec.source_id.is_empty() {
                rec.id.as_str()
            } else {
                rec.source_id.as_str()
            };
            if seen.contains(source) {
                entry.score += 100000;
            }
            seen.insert(source);
        }
        sort_out(&mut out);
    }
    let take = if out.len() < 6 { out.len() } else { 6 };
    let ids: Vec<&str> = out
        .iter()
        .take(take)
        .map(|entry| records[entry.idx].id.as_str())
        .collect();
    format!("{}:{}", out.len(), ids.join(","))
}

fn fnv1a(lines: &[String]) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for line in lines {
        for byte in line.as_bytes().iter().chain(b"\n".iter()) {
            hash ^= *byte as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
    }
    format!("{:016x}", hash)
}

fn percentile(sorted: &[f64], fraction: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    let mut index = (fraction * sorted.len() as f64).ceil() as isize - 1;
    if index < 0 {
        index = 0;
    }
    if index as usize >= sorted.len() {
        index = sorted.len() as isize - 1;
    }
    sorted[index as usize]
}

fn round3(value: f64) -> f64 {
    (value * 1000.0).round() / 1000.0
}

fn main() {
    let mut workload = String::new();
    let mut iters: usize = 2;
    let mut repeat: usize = 3;
    for arg in env::args().skip(1) {
        if let Some(value) = arg.strip_prefix("--workload=") {
            workload = value.to_string();
        } else if let Some(value) = arg.strip_prefix("--iters=") {
            iters = value.parse::<usize>().map(|n| n.max(1)).unwrap_or(2);
        } else if let Some(value) = arg.strip_prefix("--repeat=") {
            repeat = value.parse::<usize>().map(|n| n.max(1)).unwrap_or(3);
        }
    }
    if workload.is_empty() {
        eprintln!("Pass --workload=<dir>");
        std::process::exit(2);
    }

    let load_start = Instant::now();
    let (records, queries) = load(&workload);
    let load_ms = load_start.elapsed().as_secs_f64() * 1000.0;

    let cold_start = Instant::now();
    let expected: Vec<String> = queries.iter().map(|q| evaluate_query(q, &records)).collect();
    let cold_ms = cold_start.elapsed().as_secs_f64() * 1000.0;

    let mut samples: Vec<f64> = Vec::with_capacity(queries.len() * iters);
    let mut deterministic = true;
    for _ in 0..iters {
        for (i, q) in queries.iter().enumerate() {
            let start = Instant::now();
            let mut result = String::new();
            for _ in 0..repeat {
                result = evaluate_query(q, &records);
            }
            samples.push(start.elapsed().as_secs_f64() * 1000.0 / repeat as f64);
            if result != expected[i] {
                deterministic = false;
            }
        }
    }
    let warm_total: f64 = samples.iter().sum();
    let mut ordered = samples.clone();
    ordered.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let mean = if samples.is_empty() {
        0.0
    } else {
        warm_total / samples.len() as f64
    };
    let results_json = expected
        .iter()
        .map(|line| format!("\"{}\"", line))
        .collect::<Vec<_>>()
        .join(",");
    println!(
        "{{\"language\":\"Rust\",\"loadMs\":{:.3},\"records\":{},\"queries\":{},\"iters\":{},\"coldMeanMs\":{:.3},\"meanMs\":{:.3},\"p50Ms\":{:.3},\"p95Ms\":{:.3},\"minMs\":{:.3},\"maxMs\":{:.3},\"warmTotalMs\":{:.3},\"qps\":{:.3},\"deterministic\":{},\"digest\":\"{}\",\"results\":[{}]}}",
        round3(load_ms),
        records.len(),
        queries.len(),
        iters,
        round3(cold_ms / (queries.len().max(1) as f64)),
        round3(mean),
        round3(percentile(&ordered, 0.5)),
        round3(percentile(&ordered, 0.95)),
        round3(*ordered.first().unwrap_or(&0.0)),
        round3(*ordered.last().unwrap_or(&0.0)),
        round3(warm_total),
        round3(samples.len() as f64 / warm_total.max(1e-9) * 1000.0),
        deterministic,
        fnv1a(&expected),
        results_json
    );
}
