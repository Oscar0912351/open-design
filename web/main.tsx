import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Cable,
  Check,
  Copy,
  Layers,
  Menu,
  Search,
  X,
} from "lucide-react";
import type { InspectedElementOk } from "../src/catalog/contract";
import { Console, consolePages } from "./Console";
import "@fontsource-variable/dm-sans";
import "@fontsource/instrument-serif/400-italic.css";
import "./style.css";

const studies = [
  [
    "chair",
    "Maison",
    "Quiet objects",
    "Product detail",
    "A single object and a small price label leave room to judge the silhouette.",
  ],
  [
    "alpine",
    "Ridge",
    "Beyond the ordinary",
    "Travel hero",
    "A white serif headline sits against the darker foreground, leaving the horizon clear.",
  ],
  [
    "run",
    "Pace®",
    "MOVE FAST",
    "Campaign",
    "A tight crop and compressed lettering give the image a direction of travel.",
  ],
  [
    "building",
    "Forma",
    "City studies",
    "Architecture",
    "A low viewpoint draws the eye toward the title in the open sky.",
  ],
  [
    "plant",
    "Loam",
    "Ground work",
    "Editorial",
    "A close-up of the materials makes an abstract story about soil feel tangible.",
  ],
] as const;
type Study = (typeof studies)[number];

function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="row">
          <h2>{title}</h2>
          <button className="round" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}

function StudyArt({ study }: { study: Study }) {
  const [key, name, title] = study;
  return (
    <span className={`study ${key}`}>
      <span className="mini">
        <b>{name}</b>
        <span>
          {key === "chair"
            ? "Collection　 Studio　 Bag (0)"
            : "Index　 About　 Contact"}
        </span>
        <Menu />
      </span>
      <strong>{title}</strong>
      <span className="mini foot">
        <span>
          {key === "chair"
            ? "No. 06　 Lounge chair　 /　 €480"
            : key === "alpine"
              ? "Explore the Alps"
              : "View collection"}
        </span>
        <ArrowUpRight />
      </span>
    </span>
  );
}

function Showcase() {
  const [active, set] = useState(1);
  const [detail, show] = useState<Study>();
  const touch = useRef(0);
  function move(n: number) {
    set((i) => (i + n + studies.length) % studies.length);
  }
  return (
    <section className="showcase" aria-label="Illustrative design studies">
      <div
        className="strip"
        onTouchStart={(e) => {
          touch.current = e.touches[0]?.clientX ?? 0;
        }}
        onTouchEnd={(e) => {
          const delta = touch.current - (e.changedTouches[0]?.clientX ?? 0);
          if (Math.abs(delta) > 50) move(Math.sign(delta));
        }}
      >
        {[-2, -1, 0, 1, 2].map((offset) => {
          const item =
            studies[(active + offset + studies.length) % studies.length];
          return (
            item && (
              <button
                key={item[0]}
                className={`sample pos${offset}`}
                tabIndex={offset === 0 ? 0 : -1}
                aria-label={`Inspect ${item[1]}`}
                onClick={() => {
                  show(item);
                }}
              >
                <StudyArt study={item} />
              </button>
            )
          );
        })}
        <span className="pointer" aria-hidden="true">
          <svg viewBox="0 0 32 32">
            <path d="M3 2 28 17 16 19 10 30Z" />
          </svg>
          Agent
        </span>
      </div>
      <div className="controls">
        <button
          className="round"
          aria-label="Previous design"
          onClick={() => {
            move(-1);
          }}
        >
          <ArrowLeft />
        </button>
        <button
          className="caption"
          aria-live="polite"
          onClick={() => {
            show(studies[active]);
          }}
        >
          {studies[active]?.[1]} <span> / {studies[active]?.[3]}</span>
        </button>
        <button
          className="round"
          aria-label="Next design"
          onClick={() => {
            move(1);
          }}
        >
          <ArrowRight />
        </button>
      </div>
      {detail && (
        <Dialog
          title={`${detail[1]} / ${detail[3]}`}
          close={() => {
            show(undefined);
          }}
        >
          <StudyArt study={detail} />
          <p>{detail[4]}</p>
          <small>Illustrative study only. Not shared with agents.</small>
        </Dialog>
      )}
    </section>
  );
}

function Landing() {
  return (
    <main>
      <section className="intro">
        <h1>
          Design inspiration for <em>AI agents.</em>
        </h1>
        <p>
          Give your coding agent a curated library of UI elements to browse,
          inspect and compare visually through MCP.
        </p>
        <div className="actions">
          <a className="btn primary" href="#library">
            <Layers />
            Explore library
          </a>
          <a className="btn" href="#connect">
            <Cable />
            Connect agent
          </a>
        </div>
      </section>
      <Showcase />
      <section className="how wrap" id="how">
        <h2>How it works</h2>
        <div>
          <h3>Browse a contact sheet</h3>
          <p>
            Your agent can ask for navigation, pricing or another category. It
            gets up to six numbered images at a time and can turn the page.
          </p>
          <h3>Inspect the details</h3>
          <p>
            It can open up to three elements together, then see where each one
            sits on the original page when context is available.
          </p>
          <h3>Choose what fits</h3>
          <p>
            The agent decides what to adapt. Each reference includes its source
            and whether it’s inspiration only or approved for reuse.
          </p>
          <a href="#connect" className="btn primary">
            Set up MCP <ArrowRight />
          </a>
        </div>
      </section>
    </main>
  );
}

type Sample = InspectedElementOk & { tags: string[] };
function Preview({
  item,
  context = false,
}: {
  item: Sample;
  context?: boolean;
}) {
  const [status, set] = useState("loading");
  const [attempt, retry] = useState(0);
  return (
    <span className="frame">
      {status === "loading" && <span role="status">Loading image…</span>}
      {status === "failed" ? (
        <button
          onClick={() => {
            set("loading");
            retry(attempt + 1);
          }}
        >
          Image unavailable. Retry
        </button>
      ) : (
        <img
          alt={context ? `Page containing ${item.title}` : item.alt}
          onError={() => {
            set("failed");
          }}
          onLoad={() => {
            set("ready");
          }}
          src={`/api/samples/${item.id}/${context ? "context" : "crop"}?attempt=${attempt}`}
        />
      )}
    </span>
  );
}

function Inspection({ item }: { item: Sample }) {
  const [context, set] = useState(false);
  return (
    <article>
      <h3>{item.title}</h3>
      <Preview key={String(context)} item={item} context={context} />
      <div className="tabs">
        <button
          aria-pressed={!context}
          onClick={() => {
            set(false);
          }}
        >
          Element
        </button>
        <button
          disabled={!item.contextAvailable}
          aria-pressed={context}
          onClick={() => {
            set(true);
          }}
        >
          {item.contextAvailable ? "Page context" : "No page context"}
        </button>
        <a
          className="btn"
          href={`/api/samples/${item.id}/${context ? "context" : "crop"}`}
          target="_blank"
          rel="noreferrer"
        >
          Full size <ArrowUpRight />
        </a>
      </div>
      <p>{item.observation ?? item.alt}</p>
      <dl>
        {Object.entries({
          "Element ID": item.id,
          Revision: item.revision,
          Size: `${item.width} × ${item.height} · ${item.viewport}`,
          Source: item.source.title,
          Owner: item.source.owner,
          Usage:
            item.usage === "inspiration"
              ? "Inspiration only"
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

function Library() {
  const [items, setItems] = useState<Sample[]>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [kind, filter] = useState("");
  const [device, selectDevice] = useState("");
  const [query, search] = useState("");
  const [savedOnly, toggle] = useState(false);
  const [saved, save] = useState<string[]>([]);
  const [storageError, warn] = useState(false);
  const [selection, select] = useState<Sample[]>([]);
  const [opened, inspect] = useState<Sample[]>([]);
  useEffect(() => {
    try {
      save((localStorage.getItem("od-saved") ?? "").split(",").filter(Boolean));
    } catch {
      warn(true);
    }
    const abort = new AbortController();
    void fetch("/api/samples", { signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Catalog unavailable");
        const samples = (await response.json()) as Sample[];
        // Interleave categories without changing the agent's pagination order.
        const seen = new Map<string, number>();
        const ranked = samples.map((item) => {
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
  }, [attempt]);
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
        <p role="alert">Couldn’t load the sample library.</p>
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
  const visible = items.filter(
    (x) =>
      (!kind || x.kind === kind) &&
      (!device || x.viewport === device) &&
      (!savedOnly || saved.includes(x.id)) &&
      [x.id, x.title, x.kind, x.alt, ...x.tags]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <main className="wrap library">
      <div className="row">
        <h1>Sample library</h1>
        <button
          className="btn"
          aria-pressed={savedOnly}
          onClick={() => {
            toggle(!savedOnly);
          }}
        >
          <Bookmark /> Saved ({items.filter((x) => saved.includes(x.id)).length}
          )
        </button>
      </div>
      {storageError && (
        <p role="alert">
          Bookmarks are only available until you reload this page.
        </p>
      )}
      <div className="filters">
        <label>
          <Search />
          <input
            type="search"
            aria-label="Search elements"
            placeholder="Search elements or tags"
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
      </div>
      <div className="tabs">
        {["", ...new Set(items.map((x) => x.kind))].map((k) => (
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
            {savedOnly ? "No saved elements here" : "No matching elements"}
          </h2>
          <p>
            {savedOnly
              ? "Use the bookmark on any element to save it in this browser."
              : "Try a different search or clear your filters."}
          </p>
          <button
            className="btn"
            onClick={() => {
              filter("");
              search("");
              selectDevice("");
              toggle(false);
            }}
          >
            Show all elements
          </button>
        </section>
      )}
      <div className="grid">
        {visible.map((x) => {
          const chosen = selection.includes(x);
          return (
            <article key={x.id}>
              <div className="tile">
                <Preview item={x} />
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
                  {x.kind} / {x.viewport}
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
      {!!opened.length && (
        <Dialog
          title={opened.length > 1 ? "Compare elements" : "Element details"}
          close={() => {
            inspect([]);
          }}
        >
          <div className="compare">
            {opened.map((x) => (
              <Inspection key={x.id} item={x} />
            ))}
          </div>
        </Dialog>
      )}
    </main>
  );
}

function Connect() {
  const [message, set] = useState("");
  const url = location.origin + "/mcp";
  return (
    <main className="wrap connect">
      <h1>Connect your agent</h1>
      <p>Use a client that passes MCP image blocks to a vision model.</p>
      <h3>1. Add a Streamable HTTP server</h3>
      <div className="row">
        <code>{url}</code>
        <button
          className="btn"
          onClick={() => {
            void navigator.clipboard.writeText(url).then(
              () => {
                set("Copied");
              },
              () => {
                set("Select and copy the URL manually.");
              },
            );
          }}
        >
          {message === "Copied" ? <Check /> : <Copy />}Copy URL
        </button>
      </div>
      <span role="status">{message}</span>
      <h3>2. Create a read-only API key</h3>
      <p>
        Create a named key in the console. Set <code>Authorization</code> to
        <code> Bearer </code> followed by the key in your client’s private
        settings.
      </p>
      <a className="btn primary" href="#keys">
        Manage API keys <ArrowRight />
      </a>
      <h3>3. Check image support</h3>
      <p>
        In a fresh chat, ask your agent to use <code>explore_elements</code> and
        then <code>inspect_elements</code>. If it only receives text, check your
        client’s image support.
      </p>
      <a href="#library" className="btn">
        Browse samples <ArrowRight />
      </a>
    </main>
  );
}

function App() {
  const [page, go] = useState(location.hash);
  const inConsole = consolePages.includes(page);
  const [menu, toggle] = useState(false);
  useEffect(() => {
    const update = () => {
      go(location.hash);
      toggle(false);
    };
    window.addEventListener("hashchange", update);
    return () => {
      window.removeEventListener("hashchange", update);
    };
  }, []);
  useEffect(() => {
    if (page === "#how") document.getElementById("how")?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [page]);
  return (
    <>
      <header>
        <div className="wrap row">
          <a
            className="brand"
            href="#"
            onClick={() => {
              toggle(false);
            }}
          >
            <svg viewBox="0 0 36 36" aria-hidden="true">
              <path d="M1 10 18 1l17 9-17 9zM1 18l5-2.7 12 6.4 12-6.4 5 2.7-17 9zM1 26l5-2.7 12 6.4 12-6.4 5 2.7-17 9z" />
            </svg>
            Open Design
          </a>
          <nav
            className={menu ? "open" : ""}
            onClick={() => {
              toggle(false);
            }}
          >
            <a href="#library">Library</a>
            <a href="#how">How it works</a>
            <a href="#connect">MCP setup</a>
          </nav>
          {!inConsole && (
            <a
              className="btn primary"
              href="#console"
              onClick={() => {
                toggle(false);
              }}
            >
              Open console
              <ArrowUpRight />
            </a>
          )}
          <button
            className="mobile"
            aria-expanded={menu}
            aria-label="Navigation"
            onClick={() => {
              toggle(!menu);
            }}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      {inConsole ? (
        <Console page={page} Dialog={Dialog} />
      ) : page === "#library" ? (
        <Library />
      ) : page === "#connect" ? (
        <Connect />
      ) : (
        <Landing />
      )}
    </>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
