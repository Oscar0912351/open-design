import type { Selection } from "../src/catalog/contract";
import { inSelection, orderValue, rankRecords } from "../src/catalog/search";
import {
  lazy,
  Suspense,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Code,
  Search,
  FolderPlus,
  Clapperboard,
  Monitor,
  Sun,
  Moon,
} from "lucide-react";
import {
  Dialog,
  Preview,
  group,
  imageUrl,
  Snippet,
  readSaved,
  readCollections,
  detail,
  records,
  samples,
  type Sample,
  type SampleCard,
} from "./shared";
import {
  applyAppearance,
  readAppearance,
  saveAppearance,
  type Appearance,
} from "./theme";
import "@fontsource-variable/dm-sans";
import "@fontsource/instrument-serif/400-italic.css";
import "./style.css";

const appearances = [
  ["system", Monitor, "System"],
  ["light", Sun, "Light"],
  ["dark", Moon, "Dark"],
] as const;

function AppearanceControl({
  appearance,
  choose,
}: {
  appearance: Appearance;
  choose: (value: Appearance) => void;
}) {
  return (
    <div className="appearance" role="group" aria-label="Appearance">
      {appearances.map(([value, Icon, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={appearance === value}
          aria-label={label}
          title={label}
          onClick={() => {
            choose(value);
          }}
        >
          <Icon />
        </button>
      ))}
    </div>
  );
}

// The library is the first screen; the other routes load on demand.
const Landing = lazy(async () => ({ default: (await import("./Landing")).Landing }));
const Connect = lazy(async () => ({ default: (await import("./Connect")).Connect }));
const Console = lazy(async () => ({ default: (await import("./Console")).Console }));
const consolePages = [
  "#console",
  "#keys",
  "#agents",
  "#collections",
  "#settings",
  "#requests",
  "#verify",
  "#login-error",
];

// Best-ranked first, categories interleaved so the first screen shows a mix.
function arrange(rows: SampleCard[]) {
  const sorted = rows.sort((a, b) => orderValue(0, a) - orderValue(0, b));
  const seen = new Map<string, number>();
  const ranked = sorted.map((item) => {
    const rank = seen.get(item.kind) ?? 0;
    seen.set(item.kind, rank + 1);
    return { item, rank };
  });
  return ranked.sort((a, b) => Number(b.item.selection === "featured") - Number(a.item.selection === "featured") || a.rank - b.rank).map(({ item }) => item);
}

function SourceCode({ item }: { item: Sample }) {
  const code = item.code;
  const bundled = !!code?.files?.length;
  const [files, setFiles] = useState<{ path: string; content: string }[]>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [active, pick] = useState(0);
  useEffect(() => {
    if (!bundled) return;
    const abort = new AbortController();
    void fetch(`/api/samples/${item.id}/code`, { signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Source unavailable");
        setFiles(
          (
            (await response.json()) as {
              files: { path: string; content: string }[];
            }
          ).files,
        );
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true);
      });
    return () => {
      abort.abort();
    };
  }, [item.id, bundled, attempt]);
  if (!code) return null;
  const file = files?.[active];
  return (
    <div className="source">
      <p>
        Published by {item.source.owner || item.source.title} under{" "}
        <a href={code.licenseUrl} target="_blank" rel="noreferrer">
          {code.license}
        </a>
        {code.stack ? `. ${code.stack}.` : "."} Keep the licence notice when you
        use it.
      </p>
      {code.install && <Snippet label="Install" text={code.install} />}
      {!!code.dependencies?.length && (
        <p className="deps">Needs {code.dependencies.join(", ")}</p>
      )}
      {!bundled && (
        <p>
          This licence does not allow the source to be passed on, so it is not
          stored here. Install it with the command above or read it at the
          maker’s registry.
        </p>
      )}
      {bundled && failed && (
        <p role="alert">
          Couldn’t load the source.{" "}
          <button
            className="link"
            onClick={() => {
              fail(false);
              retry(attempt + 1);
            }}
          >
            Try again
          </button>
        </p>
      )}
      {bundled && !failed && !files && <p role="status">Loading source…</p>}
      {files && files.length > 1 && (
        <select
          aria-label="Source file"
          value={active}
          onChange={(e) => {
            pick(Number(e.target.value));
          }}
        >
          {files.map((f, index) => (
            <option key={f.path} value={index}>
              {f.path}
            </option>
          ))}
        </select>
      )}
      {file && (
        <Snippet key={file.path} label={file.path} text={file.content} code />
      )}
      {code.sourceUrl && (
        <a
          className="btn"
          href={code.sourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          Open at source <ArrowUpRight />
        </a>
      )}
    </div>
  );
}

function Inspection({
  item,
  open,
}: {
  item: Sample;
  open: (id: string) => void;
}) {
  const [context, set] = useState(false);
  const [motion, play] = useState(false);
  const [source, showSource] = useState(false);
  const website = group(item) !== "Elements";
  const [reading, read] = useState(website && item.height > 1400);
  return (
    <article>
      <h3>{item.title}</h3>
      {source ? (
        <SourceCode item={item} />
      ) : (
        <Preview
          key={`${String(context)}-${String(reading)}-${String(motion)}`}
          item={item}
          context={context}
          reading={reading && !motion}
          motion={motion}
        />
      )}
      <div className="tabs">
        {website && item.height > 1400 ? (
          <>
            <button
              aria-pressed={reading && !motion && !source}
              onClick={() => {
                read(true);
                play(false);
                showSource(false);
              }}
            >
              Scroll page
            </button>
            <button
              aria-pressed={!reading && !motion && !source}
              onClick={() => {
                read(false);
                play(false);
                showSource(false);
              }}
            >
              Overview
            </button>
          </>
        ) : (
          (item.contextAvailable || !!item.motionFrames || !!item.code) && (
            <button
              aria-pressed={!context && !motion && !source}
              onClick={() => {
                set(false);
                play(false);
                showSource(false);
              }}
            >
              Still
            </button>
          )
        )}
        {item.contextAvailable && (
          <button
            aria-pressed={context && !source}
            onClick={() => {
              set(true);
              play(false);
              showSource(false);
            }}
          >
            Page context
          </button>
        )}
        {!!item.motionFrames && (
          <button
            aria-pressed={motion && !source}
            onClick={() => {
              play(true);
              set(false);
              showSource(false);
            }}
          >
            Motion · {item.motionFrames} frames
          </button>
        )}
        {item.code && (
          <button
            aria-pressed={source}
            onClick={() => {
              showSource(true);
            }}
          >
            Code · {item.code.license}
          </button>
        )}
        {!source && (
          <a
            className="btn"
            href={imageUrl(item, context, motion)}
            target="_blank"
            rel="noreferrer"
          >
            Full size <ArrowUpRight />
          </a>
        )}
      </div>
      {item.page && (
        <button
          className="related"
          onClick={() => {
            if (item.page) open(item.page.id);
          }}
        >
          View full reference: {item.page.title} <ArrowRight />
        </button>
      )}
      {!!item.details?.length && (
        <div className="related-list">
          <strong>From this page</strong>
          {item.details.map((detail) => (
            <button
              className="related"
              key={detail.id}
              onClick={() => {
                open(detail.id);
              }}
            >
              {detail.title} <ArrowRight />
            </button>
          ))}
        </div>
      )}
      <p>{item.observation ?? item.alt}</p>
      {item.design && (
        <section className="design-notes" aria-label="Design notes">
          <strong>Design notes</strong>
          <p>{item.design.summary.replace(/ Palette: .*$/, "")}</p>
          <ul className="palette">
            {item.design.palette.map((color) => (
              <li key={color}>
                <span style={{ background: color }} aria-hidden="true" />
                {color}
              </li>
            ))}
          </ul>
          {item.design.traits.length > 0 && (
            <ul className="traits">
              {item.design.traits.map((trait) => (
                <li key={trait}>{trait.replace(/-/g, " ")}</li>
              ))}
            </ul>
          )}
          <small>
            Automatic: palette measured from the pixels, traits suggested by an
            image model.
          </small>
        </section>
      )}
      {!!item.similar?.length && (
        <div className="related-list">
          <strong>More like this</strong>
          {item.similar.map((similar) => (
            <button
              className="related"
              key={similar.id}
              onClick={() => {
                open(similar.id);
              }}
            >
              {similar.title} <ArrowRight />
            </button>
          ))}
        </div>
      )}
      {(item.source.rights === "licensed" ||
        item.source.rights === "reference") &&
        !item.archive && (
          <div className="tabs">
            <a
              className="btn"
              href={item.source.origin}
              target="_blank"
              rel="noreferrer"
            >
              Visit source <ArrowUpRight />
            </a>
            <a
              className="btn"
              href="/credits.txt"
              target="_blank"
              rel="noreferrer"
            >
              Credits <ArrowUpRight />
            </a>
          </div>
        )}
      {item.attribution && (
        <div className="tabs">
          <a
            className="btn"
            href={item.source.origin}
            target="_blank"
            rel="noreferrer"
          >
            Visit source <ArrowUpRight />
          </a>
          <a
            className="btn"
            href={item.attribution}
            target="_blank"
            rel="noreferrer"
          >
            Archive credit <ArrowUpRight />
          </a>
        </div>
      )}
      <dl>
        {Object.entries({
          "Reference ID": item.id,
          ...(item.revision ? { Revision: item.revision } : {}),
          Size: `${item.width} × ${item.height} · ${item.viewport}`,
          ...(item.selection ? { Selection: item.selection } : {}),
          ...(item.quality !== undefined
            ? { Rank: `${String(item.quality)} / 100` }
            : {}),
          Source: item.source.title,
          ...(item.source.owner ? { Owner: item.source.owner } : {}),
          Rights: item.source.rights,
          Usage:
            item.usage === "inspiration"
              ? "Inspiration only"
              : item.code
                ? `Code under ${item.code.license}`
                : `Reusable · ${item.componentRef ?? ""}`,
        }).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

function Library({
  archive,
  params,
}: {
  archive: boolean;
  params: URLSearchParams;
}) {
  const view = archive ? null : params.get("view");
  const ref = archive ? null : params.get("ref");
  const [theme, setTheme] = useState("");
  const [motion, setMotion] = useState(view === "motion");
  const [collection, setCollection] = useState(
    archive ? null : params.get("collection"),
  );
  const [folders, setFolders] = useState<ReturnType<typeof readCollections>>(
    [],
  );
  const [target, setTarget] = useState<SampleCard>();
  const [folderName, setName] = useState("");
  const [folderError, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const activeFolder = folders.find((f) => f.name === collection);
  function file(name: string) {
    if (!target || !name) return;
    const exists = folders.find((folder) => folder.name === name);
    const next = exists
      ? folders.map((f) =>
          f !== exists
            ? f
            : {
                name,
                ids: f.ids.includes(target.id)
                  ? f.ids.filter((id) => id !== target.id)
                  : [...f.ids, target.id],
              },
        )
      : [...folders, { name, ids: [target.id] }];
    try {
      localStorage.setItem("od-collections", JSON.stringify(next));
      setFolders(next);
      setName("");
      setError("");
    } catch {
      setError("Couldn’t save this collection in your browser.");
    }
  }
  const [items, setItems] = useState<SampleCard[]>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [kind, filter] = useState("");
  const [scope, setScope] = useState(view === "websites" ? "Websites" : "All");
  const [shown, more] = useState(60);
  const [device, selectDevice] = useState("");
  const [edition, setEdition] = useState<Selection>(view === "featured" ? "featured" : "library");
  const [query, search] = useState(archive ? "" : (params.get("q") ?? "").slice(0, 120));
  const [savedOnly, toggle] = useState(view === "saved");
  const [codeOnly, onlyCode] = useState(view === "code");
  const [saved, save] = useState<string[]>([]);
  const [storageError, warn] = useState(false);
  const [selection, select] = useState<SampleCard[]>([]);
  const [opened, inspect] = useState<Sample[]>([]);
  // The local review list already holds full records; the library fetches them.
  const [full, rememberFull] = useState<Sample[]>([]);
  const [wanted, want] = useState<string[]>([]);
  const [opening, setOpening] = useState(false);
  const [openFailed, failOpen] = useState(false);
  const [openTry, retryOpen] = useState(0);
  useEffect(() => {
    try {
      save(readSaved());
      if (!archive) setFolders(readCollections());
    } catch {
      warn(true);
    }
    const abort = new AbortController();
    async function load() {
      if (archive) {
        const rows = await records("/api/archive", abort.signal);
        if (abort.signal.aborted) return;
        rememberFull(rows);
        setItems(arrange(rows));
        return;
      }
      const rows = await samples("/api/samples", abort.signal);
      if (abort.signal.aborted) return;
      if (ref) {
        if (rows.some((x) => x.id === ref)) want([ref]);
        else setMissing(true);
      }
      setItems(arrange(rows));
    }
    void load().catch(() => {
      if (!abort.signal.aborted) fail(true);
    });
    return () => {
      abort.abort();
    };
  }, [attempt, archive, ref]);
  // A tile carries only the grid fields; the dialog needs the whole record.
  useEffect(() => {
    if (!wanted.length) return;
    const abort = new AbortController();
    setOpening(true);
    failOpen(false);
    inspect([]);
    void Promise.all(wanted.map((id) => detail(id, abort.signal)))
      .then((rows) => {
        if (abort.signal.aborted) return;
        inspect(rows);
        setOpening(false);
      })
      .catch(() => {
        if (abort.signal.aborted) return;
        failOpen(true);
        setOpening(false);
      });
    return () => {
      abort.abort();
    };
  }, [wanted, openTry]);
  function open(ids: string[]) {
    if (archive) {
      inspect(full.filter((x) => ids.includes(x.id)));
      return;
    }
    setOpening(true);
    want(ids);
  }
  function close() {
    want([]);
    inspect([]);
    setOpening(false);
    failOpen(false);
  }
  function bookmark(id: string) {
    const next = saved.includes(id)
      ? saved.filter((x) => x !== id)
      : [...saved, id];
    save(next);
    try {
      localStorage.setItem("od-saved", next.join(","));
    } catch {
      warn(true);
    }
  }
  const allItems = useMemo(() => items ?? [], [items]);
  const list = useMemo(
    () => archive || savedOnly || collection ? allItems : allItems.filter((x) => inSelection(x, edition)),
    [allItems, archive, edition, savedOnly, collection],
  );
  const savedSet = useMemo(() => new Set(saved), [saved]);
  const byId = useMemo(() => new Map(allItems.map((x) => [x.id, x])), [allItems]);
  const counts = useMemo(() => {
    const byGroup = new Map<string, number>();
    let code = 0;
    let motionRefs = 0;
    const savedRefs = allItems.filter((item) => savedSet.has(item.id)).length;
    for (const x of list) {
      const kind = group(x);
      byGroup.set(kind, (byGroup.get(kind) ?? 0) + 1);
      if (x.code) code += 1;
      if (x.motionFrames) motionRefs += 1;
    }
    return { byGroup, code, motion: motionRefs, saved: savedRefs };
  }, [allItems, list, savedSet]);
  const devices = useMemo(() => [...new Set(allItems.map((x) => x.viewport))], [allItems]);
  const scoped = useMemo(
    () => list.filter((x) => scope === "All" || group(x) === scope),
    [list, scope],
  );
  // Keep typing responsive: the list re-filters after the keystroke paints.
  const deferredQuery = useDeferredValue(query);
  const searchText = deferredQuery.trim().toLowerCase();
  const visible = useMemo(
    () => {
      const filtered = scoped.filter(
        (x) =>
          (!kind || x.kind === kind) &&
          (!device || x.viewport === device) &&
          (!savedOnly || savedSet.has(x.id)) &&
          (!codeOnly || !!x.code) &&
          (!motion || !!x.motionFrames) &&
          (!theme || x.design?.theme === theme) &&
          (collection === null || activeFolder?.ids.includes(x.id)),
      );
      if (!searchText) return filtered;
      return rankRecords(filtered, searchText).map(({ record }) => record);
    },
    [
      scoped,
      kind,
      device,
      savedOnly,
      savedSet,
      codeOnly,
      motion,
      theme,
      collection,
      activeFolder,
      searchText,
    ],
  );
  if (failed)
    return (
      <main className="wrap">
        <p role="alert">Couldn’t load the library.</p>
        <button
          className="btn"
          onClick={() => {
            fail(false);
            retry(attempt + 1);
          }}
        >
          Try again
        </button>
      </main>
    );
  if (!items)
    return (
      <main className="wrap" role="status">
        Loading library…
      </main>
    );
  function reset() {
    filter("");
    setScope("All");
    search("");
    selectDevice("");
    toggle(false);
    onlyCode(false);
    setEdition("library");
    setTheme("");
    setMotion(false);
    setCollection(null);
  }
  return (
    <main className="wrap library">
      <div className="row">
        <h1>
          {archive ? (
            "Private archive"
          ) : (
            <>
              Visual <em>library</em>
            </>
          )}
        </h1>
        <button
          className="btn"
          aria-pressed={savedOnly}
          onClick={() => {
            if (!savedOnly) {
              setScope("All");
              filter("");
            }
            toggle(!savedOnly);
          }}
        >
          <Bookmark /> Saved ({counts.saved})
        </button>
      </div>
      <p className="library-note">
        {archive
          ? "Local review only. These references are not shared with agents or published."
          : "Interactions, motion, 3D, heroes and whole websites by working designers. Every reference credits its maker, and open-source components come with their code."}
      </p>
      {missing && <p role="alert">This reference is no longer available.</p>}
      <div className="scope">
        {["All", "Websites", "Interfaces", "Elements"]
          .filter(
            (label) =>
              label === "All" || (counts.byGroup.get(label) ?? 0) > 0,
          )
          .map((label) => (
            <button
              key={label}
              aria-pressed={scope === label}
              onClick={() => {
                setScope(label);
                filter("");
              }}
            >
              {label}{" "}
              <small>
                {label === "All" ? list.length : (counts.byGroup.get(label) ?? 0)}
              </small>
            </button>
          ))}
      </div>
      {storageError && (
        <p role="alert">
          Browser storage is unavailable. Changes may be lost when you reload.
        </p>
      )}
      <div className="filters">
        <label>
          <Search />
          <input
            type="search"
            aria-label="Search references"
            placeholder="Search library"
            value={query}
            onChange={(e) => {
              search(e.target.value);
            }}
          />
        </label>
        <select
          aria-label="Device"
          value={device}
          onChange={(e) => {
            selectDevice(e.target.value);
          }}
        >
          <option value="">All devices</option>
          {devices.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        {!archive && (
          <>
            {!savedOnly && collection === null && (
              <select aria-label="Selection" value={edition} onChange={(e) => {
                setEdition(e.target.value as Selection);
                filter("");
                setScope("All");
              }}>
                <option value="library">Library</option>
                <option value="featured">Editor's picks</option>
                <option value="experimental">Experimental</option>
                <option value="alternate">Alternate takes</option>
                <option value="all">All references</option>
              </select>
            )}
            <select
              aria-label="Theme"
              value={theme}
              onChange={(e) => {
                setTheme(e.target.value);
              }}
            >
              <option value="">All themes</option>
              {["light", "dark", "mixed"].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            {folders.length > 0 && (
              <select
                className="collection-select"
                aria-label="Collection"
                value={collection ?? ""}
                onChange={(e) => {
                  setCollection(e.target.value || null);
                }}
              >
                <option value="">All collections</option>
                {folders.map((f) => (
                  <option key={f.name} value={f.name}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
            {(counts.motion > 0 || motion) && (
              <button
                className="btn"
                aria-pressed={motion}
                onClick={() => {
                  setMotion(!motion);
                }}
              >
                <Clapperboard /> Motion
              </button>
            )}
          </>
        )}
        {(counts.code > 0 || codeOnly) && (
          <button
            className="btn"
            aria-pressed={codeOnly}
            onClick={() => {
              onlyCode(!codeOnly);
            }}
          >
            <Code /> With code ({counts.code})
          </button>
        )}
      </div>
      <div className="tabs kinds">
        {collection !== null && (
          <button
            onClick={() => {
              setCollection(null);
            }}
          >
            {collection} ×
          </button>
        )}
        {(edition !== "library" || theme ||
          query ||
          motion ||
          codeOnly ||
          device ||
          kind ||
          savedOnly ||
          collection !== null ||
          scope !== "All") && <button onClick={reset}>Clear filters</button>}
        {scope === "Elements" &&
          ["", ...new Set(scoped.map((x) => x.kind))].map((k) => (
            <button
              key={k}
              onClick={() => {
                filter(k);
              }}
              aria-pressed={k === kind}
            >
              {k.replaceAll("-", " ") || "All elements"}
            </button>
          ))}
        <small aria-live="polite">{visible.length} results</small>
      </div>
      {!visible.length && (
        <section className="empty">
          <h2>
            {savedOnly ? "No saved references here" : "No matching references"}
          </h2>
          <p>
            {savedOnly
              ? "Use the bookmark on any reference to save it in this browser."
              : "Try a different search or clear your filters."}
          </p>
          <button className="btn" onClick={reset}>
            Show all references
          </button>
        </section>
      )}
      <div className="grid">
        {visible.slice(0, shown).map((x) => {
          const chosen = selection.includes(x);
          return (
            <article key={x.id}>
              <div className="tile">
                <Preview item={x} cover />
                {x.code && (
                  <span className="has-code">
                    <Code /> Code
                  </span>
                )}
                <button
                  aria-label={`Inspect ${x.title}`}
                  onClick={() => {
                    open([x.id]);
                  }}
                />
              </div>
              <div className="row">
                <button
                  className="title"
                  onClick={() => {
                    open([x.id]);
                  }}
                >
                  {x.title}
                </button>
                {!archive && (
                  <button
                    className="round folder-btn"
                    title="Add to collection"
                    aria-label={"Organize " + x.title}
                    onClick={() => {
                      setName("");
                      setError("");
                      setTarget(x);
                    }}
                  >
                    <FolderPlus />
                  </button>
                )}
                <button
                  className="round"
                  aria-pressed={saved.includes(x.id)}
                  aria-label={`Bookmark ${x.title}`}
                  onClick={() => {
                    bookmark(x.id);
                  }}
                >
                  <Bookmark />
                </button>
              </div>
              <div className="row">
                <small>
                  {x.kind.replaceAll("-", " ")} ·{" "}
                  {x.source.owner ?? x.source.title}
                </small>
                <label>
                  <input
                    type="checkbox"
                    checked={chosen}
                    disabled={!chosen && selection.length >= 3}
                    onChange={() => {
                      select(
                        chosen
                          ? selection.filter((s) => s !== x)
                          : [...selection, x],
                      );
                    }}
                  />
                  Compare
                </label>
              </div>
            </article>
          );
        })}
      </div>
      {visible.length > shown && (
        <button
          className="btn more"
          onClick={() => {
            more(shown + 60);
          }}
        >
          Show more ({visible.length - shown} left)
        </button>
      )}
      {selection.length > 0 && (
        <div className="tray">
          <button
            onClick={() => {
              select([]);
            }}
          >
            Clear
          </button>
          <button
            className="btn primary"
            disabled={selection.length < 2}
            onClick={() => {
              open(selection.map((s) => s.id));
            }}
          >
            Compare {selection.length} of 3 <ArrowRight />
          </button>
        </div>
      )}
      {target && (
        <Dialog
          title="Organize reference"
          close={() => {
            setTarget(undefined);
          }}
        >
          <div className="folders">
            <p>{target.title} · Stored in this browser</p>
            {folders.map((f) => (
              <button
                className="btn"
                key={f.name}
                aria-pressed={f.ids.includes(target.id)}
                onClick={() => {
                  file(f.name);
                }}
              >
                {f.name} · {f.ids.includes(target.id) ? "Remove" : "Add"}
              </button>
            ))}
            <form
              className="connect-key"
              onSubmit={(e) => {
                e.preventDefault();
                file(folderName.trim());
              }}
            >
              <label className="key">
                <input
                  aria-label="New collection"
                  placeholder="New collection"
                  value={folderName}
                  maxLength={50}
                  required
                  onChange={(e) => {
                    setName(e.target.value);
                  }}
                />
              </label>
              <button
                className="btn primary"
                disabled={
                  !folderName.trim() ||
                  folders.some((f) => f.name === folderName.trim())
                }
              >
                Create & add
              </button>
            </form>
            {folderError && <p role="alert">{folderError}</p>}
            <a href="#collections">
              View collections in console <ArrowUpRight />
            </a>
          </div>
        </Dialog>
      )}
      {!!(wanted.length || opened.length) && (
        <Dialog
          key={(wanted.length ? wanted : opened.map((x) => x.id)).join(",")}
          title={
            (wanted.length || opened.length) > 1
              ? "Compare references"
              : (opened[0] ?? byId.get(wanted[0] ?? ""))?.kind === "website"
                ? "Website"
                : (opened[0] ?? byId.get(wanted[0] ?? ""))?.kind ===
                    "interface"
                  ? "Interface"
                  : "Element"
          }
          close={close}
        >
          <div className="compare">
            {opened.map((x) => (
              <Inspection
                key={x.id}
                item={x}
                open={(id) => {
                  open([id]);
                }}
              />
            ))}
          </div>
          {!opened.length &&
            (openFailed ? (
              <p role="alert">
                Couldn’t load this reference.{" "}
                <button
                  className="link"
                  onClick={() => {
                    retryOpen(openTry + 1);
                  }}
                >
                  Try again
                </button>
              </p>
            ) : (
              opening && <p role="status">Loading reference…</p>
            ))}
        </Dialog>
      )}
    </main>
  );
}

function App() {
  const [route, go] = useState(location.hash);
  const [page = "", query] = route.split("?");
  const params = new URLSearchParams(query);
  const inConsole = consolePages.includes(page);
  const [appearance, setAppearance] = useState<Appearance>(readAppearance);
  useEffect(() => {
    applyAppearance(appearance);
    if (appearance !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    function update() {
      applyAppearance("system");
    }
    media.addEventListener("change", update);
    return () => {
      media.removeEventListener("change", update);
    };
  }, [appearance]);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === "od-appearance") setAppearance(readAppearance());
    }
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("storage", sync);
    };
  }, []);
  function chooseAppearance(value: Appearance) {
    if (value === appearance) return;
    const root = document.documentElement;
    root.classList.add("theme-animating");
    saveAppearance(value);
    setAppearance(value);
    window.setTimeout(() => {
      root.classList.remove("theme-animating");
    }, 260);
  }
  useEffect(() => {
    function update() {
      go(location.hash);
    }
    window.addEventListener("hashchange", update);
    return () => {
      window.removeEventListener("hashchange", update);
    };
  }, []);
  useEffect(() => {
    if (page === "#how") document.getElementById("how")?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [route, page]);
  return (
    <>
      <header>
        <div className="wrap row">
          <a className="brand" href="#">
            <img src="/open-design.svg" width="36" height="36" alt="" />
            Open Design
          </a>

          <nav>
            <a
              aria-current={page === "#library" ? "page" : undefined}
              href="#library"
            >
              Library
            </a>
            <a
              aria-current={page === "#connect" ? "page" : undefined}
              href="#connect"
            >
              MCP setup
            </a>
            <a
              aria-current={inConsole ? "page" : undefined}
              className="btn"
              href="#console"
            >
              Console <ArrowUpRight />
            </a>
            <AppearanceControl
              appearance={appearance}
              choose={chooseAppearance}
            />
          </nav>
        </div>
      </header>
      <Suspense
        fallback={
          <main className="wrap" role="status">
            Loading…
          </main>
        }
      >
        {inConsole ? (
          <Console page={page} Dialog={Dialog} />
        ) : page === "#library" || page === "#archive" ? (
          <Library key={route} archive={page === "#archive"} params={params} />
        ) : page === "#connect" ? (
          <Connect key={route} params={params} />
        ) : (
          <Landing />
        )}
      </Suspense>
    </>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
