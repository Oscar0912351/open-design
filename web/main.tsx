import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Code,
  Search,
  FolderPlus,
  Clapperboard,
} from "lucide-react";
import {
  Dialog,
  Preview,
  group,
  imageUrl,
  Snippet,
  readSaved,
  readCollections,
  samples,
  type Sample,
} from "./shared";
import { Landing } from "./Landing";
import { Connect } from "./Connect";
import { Console, consolePages } from "./Console";
import "@fontsource-variable/dm-sans";
import "@fontsource/instrument-serif/400-italic.css";
import "./style.css";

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
        Published by {item.source.owner ?? item.source.title} under{" "}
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
  const [target, setTarget] = useState<Sample>();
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
  const [items, setItems] = useState<Sample[]>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [kind, filter] = useState("");
  const [scope, setScope] = useState(view === "websites" ? "Websites" : "All");
  const [shown, more] = useState(60);
  const [device, selectDevice] = useState("");
  const [query, search] = useState("");
  const [savedOnly, toggle] = useState(view === "saved");
  const [codeOnly, onlyCode] = useState(view === "code");
  const [saved, save] = useState<string[]>([]);
  const [storageError, warn] = useState(false);
  const [selection, select] = useState<Sample[]>([]);
  const [opened, inspect] = useState<Sample[]>([]);
  useEffect(() => {
    try {
      save(readSaved());
      if (!archive) setFolders(readCollections());
    } catch {
      warn(true);
    }
    const abort = new AbortController();
    void samples(archive ? "/api/archive" : "/api/samples", abort.signal)
      .then((result) => {
        if (abort.signal.aborted) return;
        if (ref) {
          const match = result.find((x) => x.id === ref);
          if (match) inspect([match]);
          else setMissing(true);
        }
        const sorted = result.sort(
          (a, b) => (b.quality ?? 50) - (a.quality ?? 50),
        );
        // Interleave categories, best-ranked first within each.
        const seen = new Map<string, number>();
        const ranked = sorted.map((item) => {
          const rank = seen.get(item.kind) ?? 0;
          seen.set(item.kind, rank + 1);
          return { item, rank };
        });
        setItems(
          ranked.sort((a, b) => a.rank - b.rank).map(({ item }) => item),
        );
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true);
      });
    return () => {
      abort.abort();
    };
  }, [attempt, archive, ref]);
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
  const scoped = items.filter((x) => scope === "All" || group(x) === scope);
  const visible = scoped.filter(
    (x) =>
      (!kind || x.kind === kind) &&
      (!device || x.viewport === device) &&
      (!savedOnly || saved.includes(x.id)) &&
      (!codeOnly || !!x.code) &&
      (!motion || !!x.motionFrames) &&
      (!theme || x.design?.theme === theme) &&
      (collection === null || activeFolder?.ids.includes(x.id)) &&
      [
        x.id,
        x.title,
        x.kind,
        x.alt,
        x.observation,
        x.source.title,
        x.design?.summary,
        ...(x.design?.traits ?? []),
        ...x.tags,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function reset() {
    filter("");
    setScope("All");
    search("");
    selectDevice("");
    toggle(false);
    onlyCode(false);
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
          <Bookmark /> Saved ({items.filter((x) => saved.includes(x.id)).length}
          )
        </button>
      </div>
      <p className="library-note">
        {archive
          ? "Local review only. These references are not shared with agents or published."
          : "Interactions, motion, 3D, heroes and whole websites by working designers. Every reference credits its maker, and open-source components come with their code."}
      </p>
      {missing && <p role="alert">This reference is no longer available.</p>}
      <div className="scope">
        {(archive
          ? ["All", "Websites", "Elements"]
          : ["All", "Websites", "Interfaces", "Elements"]
        )
          .filter(
            (label) => label === "All" || items.some((x) => group(x) === label),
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
                {
                  items.filter((x) => label === "All" || group(x) === label)
                    .length
                }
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
          {[...new Set(items.map((x) => x.viewport))].map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        {!archive && (
          <>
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
            {items.some((x) => x.motionFrames) && (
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
        {items.some((x) => x.code) && (
          <button
            className="btn"
            aria-pressed={codeOnly}
            onClick={() => {
              onlyCode(!codeOnly);
            }}
          >
            <Code /> With code ({items.filter((x) => x.code).length})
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
        {(theme ||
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
                    inspect([x]);
                  }}
                />
              </div>
              <div className="row">
                <button
                  className="title"
                  onClick={() => {
                    inspect([x]);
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
              inspect(selection);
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
      {!!opened.length && (
        <Dialog
          key={opened.map((x) => x.id).join(",")}
          title={
            opened.length > 1
              ? "Compare references"
              : opened[0]?.kind === "website"
                ? "Website"
                : opened[0]?.kind === "interface"
                  ? "Interface"
                  : "Element"
          }
          close={() => {
            inspect([]);
          }}
        >
          <div className="compare">
            {opened.map((x) => (
              <Inspection
                key={x.id}
                item={x}
                open={(id) => {
                  const next = items.find((item) => item.id === id);
                  if (next) inspect([next]);
                }}
              />
            ))}
          </div>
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
            <svg viewBox="0 0 36 36" aria-hidden="true">
              <path d="M1 10 18 1l17 9-17 9zM1 18l5-2.7 12 6.4 12-6.4 5 2.7-17 9zM1 26l5-2.7 12 6.4 12-6.4 5 2.7-17 9z" />
            </svg>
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
          </nav>
        </div>
      </header>
      {inConsole ? (
        <Console page={page} Dialog={Dialog} />
      ) : page === "#library" || page === "#archive" ? (
        <Library key={route} archive={page === "#archive"} params={params} />
      ) : page === "#connect" ? (
        <Connect key={route} params={params} />
      ) : (
        <Landing />
      )}
    </>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
