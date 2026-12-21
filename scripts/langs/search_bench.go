// Cross-language search benchmark port (Go, standard library only).
//
// Reads the same generated workload (records.tsv + queries.tsv) as the other
// language ports and runs the identical scoring/ranking hot path.
package main

import (
	"encoding/json"
	"fmt"
	"hash/fnv"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

var functionWords = map[string]bool{
	"loader": true, "line-item": true, "payout": true, "sankey": true, "forecast": true,
	"conversation": true, "contact": true, "receipt": true, "order-confirmation": true,
	"testimonial": true, "timeline": true, "comparison": true, "toast": true, "command": true,
	"accordion": true, "breadcrumb": true, "dropdown": true, "picker": true, "carousel": true,
	"player": true, "map": true, "progress": true, "spinner": true, "gallery": true,
	"itinerary": true, "suggestion": true, "credit": true, "stacked": true, "cta": true,
	"theme-switch": true, "toggle": true, "password-reset": true, "invite": true, "upload": true,
	"permission-denied": true, "change-plan": true, "subscription": true, "order-tracking": true,
	"booking": true, "dashboard": true, "login": true, "invoice": true, "table": true,
	"pricing": true, "faq": true, "sidebar": true, "checkout": true, "onboarding": true,
	"setting": true, "calendar": true, "form": true, "navigation": true, "footer": true,
	"hero": true, "chart": true, "payment": true, "transfer": true, "order-summary": true,
	"workspace": true, "inbox": true, "issue-detail": true, "project-management": true,
	"pipeline": true, "otp": true, "audit-log": true, "workflow": true, "kanban": true,
	"signup": true, "invoice-list": true, "empty-state": true, "file-manager": true,
	"date-picker": true, "date-range-picker": true, "search-result": true,
}

var synonyms = map[string][]string{
	"elegant": {"luxury"}, "premium": {"luxury"}, "luxurious": {"luxury"}, "exclusive": {"luxury"},
	"upscale": {"luxury"}, "clean": {"minimal"}, "minimalist": {"minimal"}, "minimalistic": {"minimal"},
	"simple": {"minimal"}, "frosted": {"glassmorphism"}, "glass": {"glassmorphism"}, "glow": {"neon-glow"},
	"3d": {"3d-render"}, "render": {"3d-render"}, "noise": {"grain-texture"}, "grain": {"grain-texture"},
	"grainy": {"grain-texture"}, "saas": {"productivity", "developer-tool", "ai-product"},
	"portfolio": {"agency"}, "studio": {"agency"}, "shop": {"ecommerce"}, "store": {"ecommerce"},
	"commerce": {"ecommerce"}, "fashion": {"ecommerce"}, "finance": {"fintech"}, "bank": {"banking"},
	"banking": {"bank"}, "web3": {"crypto"}, "blockchain": {"crypto"}, "ai": {"ai-product"},
	"dev": {"developer-tool"}, "developer": {"developer-tool"}, "devtool": {"developer-tool", "developer"},
	"graph": {"data-viz", "chart"}, "landing": {"website", "landing-page"}, "typography": {"type"},
	"font": {"type"}, "serif": {"serif-type"}, "mono": {"mono-type"}, "monospace": {"mono-type"},
	"animation": {"motion"}, "animated": {"motion"}, "moving": {"motion"}, "interior": {"architecture"},
	"bento": {"bento-grid"}, "scifi": {"futuristic"}, "sci-fi": {"futuristic"}, "techy": {"futuristic"},
	"vintage": {"retro"}, "y2k": {"retro"}, "fun": {"playful"}, "colorful": {"playful"},
	"colourful": {"playful"}, "moody": {"cinematic"}, "atmospheric": {"cinematic"},
	"photo": {"photography"}, "photos": {"photography"}, "illustrated": {"illustration"}, "doodle": {"hand-drawn"},
}

var labelOnlyExtra = map[string]bool{
	"restaurant": true, "magazine": true, "analytics": true, "data": true, "bank": true, "banking": true,
	"transaction": true, "transactions": true, "support": true, "billing": true,
}

const (
	sNone = iota
	sViewport
	sTheme
	sLogin
	sChat
	sKind
	sFileManager
	sInvoiceList
	sWhite
	sAnimated
	sMotion
	sDashboard
)

type Desc struct {
	Term      string
	Singular  string
	Synonyms  []string
	LabelOnly bool
	Special   int
}

type Rec struct {
	ID         string
	NormTitle  string
	LowerTitle string
	Kind       string
	Viewport   string
	Theme      string
	Motion     bool
	Selection  string
	Quality    int
	SourceID   string
	LoginTag   bool
	TagsLower  map[string]bool
	Labels     map[string]bool
	Words      map[string]bool
	Primary    map[string]bool
}

type Query struct {
	Raw          string
	Normalized   string
	Terms        []string
	TermDescs    []Desc
	ExcludedDesc []Desc
	Phrase       string
	SubjectIdx   []int
	RequiredIdx  []int
}

type Entry struct {
	idx   int
	score int64
}

type Output struct {
	Language      string   `json:"language"`
	LoadMs        float64  `json:"loadMs"`
	Records       int      `json:"records"`
	Queries       int      `json:"queries"`
	Iters         int      `json:"iters"`
	ColdMeanMs    float64  `json:"coldMeanMs"`
	MeanMs        float64  `json:"meanMs"`
	P50Ms         float64  `json:"p50Ms"`
	P95Ms         float64  `json:"p95Ms"`
	MinMs         float64  `json:"minMs"`
	MaxMs         float64  `json:"maxMs"`
	WarmTotalMs   float64  `json:"warmTotalMs"`
	Qps           float64  `json:"qps"`
	Deterministic bool     `json:"deterministic"`
	Digest        string   `json:"digest"`
	Results       []string `json:"results"`
}

func singular(token string) string {
	if len(token) > 3 && strings.HasSuffix(token, "s") && !strings.HasSuffix(token, "ss") && !strings.HasSuffix(token, "as") {
		return token[:len(token)-1]
	}
	return token
}

func describe(term string) Desc {
	key := singular(term)
	special := sNone
	switch term {
	case "mobile", "desktop":
		special = sViewport
	case "dark", "light":
		special = sTheme
	case "login":
		special = sLogin
	case "chat", "message":
		special = sChat
	case "map", "website", "hero", "footer", "pricing":
		special = sKind
	case "file-manager":
		special = sFileManager
	case "invoice-list":
		special = sInvoiceList
	case "white":
		special = sWhite
	case "animated", "animation":
		special = sAnimated
	case "motion":
		special = sMotion
	case "dashboard", "dashboards":
		special = sDashboard
	}
	labelOnly := special == sNone && (functionWords[key] || labelOnlyExtra[term])
	alt := synonyms[key]
	if alt == nil {
		alt = []string{}
	}
	return Desc{Term: term, Singular: key, Synonyms: alt, LabelOnly: labelOnly, Special: special}
}

func hasVocab(set map[string]bool, desc Desc) bool {
	if set[desc.Term] || set[desc.Singular] {
		return true
	}
	for _, alt := range desc.Synonyms {
		if set[alt] {
			return true
		}
	}
	return false
}

func matches(rec *Rec, desc Desc) bool {
	switch desc.Special {
	case sViewport:
		return rec.Viewport == desc.Term
	case sTheme:
		return rec.Theme == desc.Term
	case sLogin:
		return rec.LoginTag || rec.Kind == "login"
	case sChat:
		return rec.Labels["chat"] || rec.Labels["message"]
	case sKind:
		return rec.Kind == desc.Term
	case sFileManager:
		return rec.Labels["file-manager"] || rec.Labels["file-management"]
	case sInvoiceList:
		return rec.Labels["invoice"] && rec.Labels["list"]
	case sWhite:
		return rec.Theme == "light" && rec.Words["white"]
	case sAnimated:
		return rec.Motion
	case sMotion:
		return rec.Motion || rec.Words["motion"]
	case sDashboard:
		return rec.Kind == "dashboard" || (rec.Kind == "interface" && rec.Labels["dashboard"])
	}
	if desc.LabelOnly {
		return hasVocab(rec.Labels, desc)
	}
	return hasVocab(rec.Words, desc)
}

func toSet(value string) map[string]bool {
	set := make(map[string]bool)
	if value == "" {
		return set
	}
	for _, word := range strings.Split(value, "\x1f") {
		set[word] = true
	}
	return set
}

func splitWords(value string) []string {
	if value == "" {
		return []string{}
	}
	return strings.Split(value, " ")
}

func load(workload string) ([]Rec, []Query, error) {
	recordRaw, err := os.ReadFile(filepath.Join(workload, "records.tsv"))
	if err != nil {
		return nil, nil, err
	}
	lines := strings.Split(string(recordRaw), "\n")
	records := make([]Rec, 0, len(lines))
	for _, line := range lines {
		if line == "" {
			continue
		}
		cols := strings.Split(line, "\t")
		if len(cols) != 15 {
			return nil, nil, fmt.Errorf("records.tsv: expected 15 columns, got %d", len(cols))
		}
		quality := 50
		if cols[8] != "" {
			quality, err = strconv.Atoi(cols[8])
			if err != nil {
				return nil, nil, err
			}
		}
		records = append(records, Rec{
			ID: cols[0], NormTitle: cols[1], LowerTitle: cols[2], Kind: cols[3],
			Viewport: cols[4], Theme: cols[5], Motion: cols[6] == "1", Selection: cols[7],
			Quality: quality, SourceID: cols[9], LoginTag: cols[10] == "1",
			TagsLower: toSet(cols[11]), Labels: toSet(cols[12]), Words: toSet(cols[13]),
			Primary: toSet(cols[14]),
		})
	}
	queryRaw, err := os.ReadFile(filepath.Join(workload, "queries.tsv"))
	if err != nil {
		return nil, nil, err
	}
	queries := make([]Query, 0)
	for _, line := range strings.Split(string(queryRaw), "\n") {
		if line == "" {
			continue
		}
		cols := strings.Split(line, "\t")
		if len(cols) != 8 {
			return nil, nil, fmt.Errorf("queries.tsv: expected 8 columns, got %d", len(cols))
		}
		terms := splitWords(cols[3])
		termDescs := make([]Desc, len(terms))
		indexOf := make(map[string]int, len(terms))
		for i, term := range terms {
			termDescs[i] = describe(term)
			indexOf[term] = i
		}
		excluded := splitWords(cols[4])
		excludedDescs := make([]Desc, len(excluded))
		for i, term := range excluded {
			excludedDescs[i] = describe(term)
		}
		subjectIdx := make([]int, 0)
		for _, term := range splitWords(cols[6]) {
			if idx, ok := indexOf[term]; ok {
				subjectIdx = append(subjectIdx, idx)
			}
		}
		requiredIdx := make([]int, 0)
		for _, term := range splitWords(cols[7]) {
			if idx, ok := indexOf[term]; ok {
				requiredIdx = append(requiredIdx, idx)
			} else {
				requiredIdx = append(requiredIdx, -1)
			}
		}
		queries = append(queries, Query{
			Raw: cols[1], Normalized: cols[2], Terms: terms, TermDescs: termDescs,
			ExcludedDesc: excludedDescs, Phrase: cols[5], SubjectIdx: subjectIdx,
			RequiredIdx: requiredIdx,
		})
	}
	return records, queries, nil
}

func evaluateQuery(q *Query, records []Rec) string {
	out := make([]Entry, 0, 128)
	terms := q.Terms
	termDescs := q.TermDescs
	termCount := len(terms)
	for ri := range records {
		rec := &records[ri]
		excluded := false
		for di := range q.ExcludedDesc {
			if matches(rec, q.ExcludedDesc[di]) {
				excluded = true
				break
			}
		}
		if excluded {
			continue
		}
		var rank float64
		if rec.ID == q.Normalized || (termCount == 1 && rec.Kind == terms[0]) || rec.LowerTitle == q.Normalized {
			rank = 0
		} else if termCount == 0 {
			if len(q.ExcludedDesc) > 0 || q.Normalized == "" {
				rank = 0
			} else if strings.Contains(rec.LowerTitle, q.Normalized) {
				rank = 1
			} else {
				continue
			}
		} else {
			hits := make([]int, 0, termCount)
			for i := 0; i < termCount; i++ {
				if matches(rec, termDescs[i]) {
					hits = append(hits, i)
				}
			}
			found := func(list []int, value int) bool {
				for _, item := range list {
					if item == value {
						return true
					}
				}
				return false
			}
			ok := true
			for _, idx := range q.RequiredIdx {
				if idx < 0 || !found(hits, idx) {
					ok = false
					break
				}
			}
			if !ok {
				continue
			}
			if len(q.SubjectIdx) > 0 {
				any := false
				for _, idx := range q.SubjectIdx {
					if found(hits, idx) {
						any = true
						break
					}
				}
				if !any {
					continue
				}
			}
			missing := termCount - len(hits)
			if missing > termCount/2 {
				continue
			}
			primaryHits := 0
			for _, idx := range hits {
				term := terms[idx]
				if term == "dark" || term == "light" || term == "mobile" || term == "desktop" {
					continue
				}
				if hasVocab(rec.Primary, termDescs[idx]) {
					primaryHits++
				}
			}
			if missing > 0 {
				rank = 3 + float64(missing) + float64(len(hits)-primaryHits)/float64(termCount)
			} else if rec.LowerTitle == q.Phrase {
				rank = 0
			} else if strings.Contains(rec.LowerTitle, q.Phrase) || rec.TagsLower[q.Phrase] {
				rank = 1
			} else {
				rank = 2 + float64(len(hits)-primaryHits)/float64(len(hits))
			}
		}
		tier := int64(2)
		if rec.Selection == "featured" {
			tier = 0
		} else if rec.Selection == "" {
			tier = 1
		}
		score := int64(math.Floor(rank*1000+0.5)) + tier*100 + int64(100-rec.Quality)
		out = append(out, Entry{idx: ri, score: score})
	}
	less := func(a, b Entry) bool {
		if a.score != b.score {
			return a.score < b.score
		}
		ra, rb := &records[a.idx], &records[b.idx]
		if ra.NormTitle != rb.NormTitle {
			return ra.NormTitle < rb.NormTitle
		}
		return ra.ID < rb.ID
	}
	sort.SliceStable(out, func(i, j int) bool { return less(out[i], out[j]) })
	if q.Normalized != "" {
		seen := make(map[string]bool)
		for i := range out {
			rec := &records[out[i].idx]
			source := rec.SourceID
			if source == "" {
				source = rec.ID
			}
			if seen[source] {
				out[i].score += 100000
			}
			seen[source] = true
		}
		sort.SliceStable(out, func(i, j int) bool { return less(out[i], out[j]) })
	}
	limit := 6
	if len(out) < limit {
		limit = len(out)
	}
	ids := make([]string, limit)
	for i := 0; i < limit; i++ {
		ids[i] = records[out[i].idx].ID
	}
	return fmt.Sprintf("%d:%s", len(out), strings.Join(ids, ","))
}

func fnv1a(lines []string) string {
	h := fnv.New64a()
	for _, line := range lines {
		_, _ = h.Write([]byte(line))
		_, _ = h.Write([]byte{'\n'})
	}
	return fmt.Sprintf("%016x", h.Sum64())
}

func percentile(sorted []float64, fraction float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
	index := int(math.Ceil(fraction*float64(len(sorted)))) - 1
	if index < 0 {
		index = 0
	}
	if index >= len(sorted) {
		index = len(sorted) - 1
	}
	return sorted[index]
}

func round3(value float64) float64 {
	return math.Round(value*1000) / 1000
}

func main() {
	workload := ""
	iters := 2
	repeat := 3
	for _, arg := range os.Args[1:] {
		if strings.HasPrefix(arg, "--workload=") {
			workload = strings.TrimPrefix(arg, "--workload=")
		} else if strings.HasPrefix(arg, "--repeat=") {
			parsed, err := strconv.Atoi(strings.TrimPrefix(arg, "--repeat="))
			if err == nil && parsed >= 1 {
				repeat = parsed
			}
		} else if strings.HasPrefix(arg, "--iters=") {
			parsed, err := strconv.Atoi(strings.TrimPrefix(arg, "--iters="))
			if err == nil && parsed > 1 {
				iters = parsed
			} else if err == nil {
				iters = 1
			}
		}
	}
	if workload == "" {
		fmt.Fprintln(os.Stderr, "Pass --workload=<dir>")
		os.Exit(2)
	}

	loadStart := time.Now()
	records, queries, err := load(workload)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	loadMs := float64(time.Since(loadStart).Nanoseconds()) / 1e6

	coldStart := time.Now()
	expected := make([]string, len(queries))
	for i := range queries {
		expected[i] = evaluateQuery(&queries[i], records)
	}
	coldMs := float64(time.Since(coldStart).Nanoseconds()) / 1e6

	samples := make([]float64, 0, len(queries)*iters)
	deterministic := true
	for iter := 0; iter < iters; iter++ {
		for i := range queries {
			start := time.Now()
			result := ""
			for r := 0; r < repeat; r++ {
				result = evaluateQuery(&queries[i], records)
			}
			samples = append(samples, float64(time.Since(start).Nanoseconds())/1e6/float64(repeat))
			if result != expected[i] {
				deterministic = false
			}
		}
	}
	warmTotal := 0.0
	for _, sample := range samples {
		warmTotal += sample
	}
	ordered := append([]float64(nil), samples...)
	sort.Float64s(ordered)
	mean := 0.0
	if len(samples) > 0 {
		mean = warmTotal / float64(len(samples))
	}
	minimum, maximum := 0.0, 0.0
	if len(ordered) > 0 {
		minimum = ordered[0]
		maximum = ordered[len(ordered)-1]
	}
	output := Output{
		Language: "Go", LoadMs: round3(loadMs), Records: len(records), Queries: len(queries), Iters: iters,
		ColdMeanMs: round3(coldMs / math.Max(1, float64(len(queries)))), MeanMs: round3(mean),
		P50Ms: round3(percentile(ordered, 0.5)), P95Ms: round3(percentile(ordered, 0.95)),
		MinMs: round3(minimum), MaxMs: round3(maximum), WarmTotalMs: round3(warmTotal),
		Qps: round3(float64(len(samples)) / math.Max(warmTotal, 1e-9) * 1000), Deterministic: deterministic,
		Digest: fnv1a(expected), Results: expected,
	}
	encoded, err := json.Marshal(output)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println(string(encoded))
}
