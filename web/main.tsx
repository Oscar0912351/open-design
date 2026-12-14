import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Cable,
  Check,
  Code,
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
          Let your agent explore entire websites, compare layouts and look
          closer at individual details through MCP.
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
            Compare three pages side by side, read a long page in sections or
            trace a detail back to its original layout.
          </p>
          <h3>Choose what fits</h3>
          <p>
            The agent decides what to adapt. Each reference includes its source
            and whether it’s inspiration only or open source with its code.
          </p>
          <a href="#connect" className="btn primary">
            Set up MCP <ArrowRight />
          </a>
        </div>
      </section>
    </main>
  );
}

type Sample = Pick<
  InspectedElementOk,
  | "id"
  | "title"
  | "kind"
  | "viewport"
  | "width"
  | "height"
  | "alt"
  | "usage"
  | "componentRef"
  | "observation"
  | "page"
  | "details"
  | "motionFrames"
  | "code"
  | "quality"
  | "design"
  | "similar"
> & {
  source: Pick<InspectedElementOk["source"], "title" | "origin" | "rights"> & {
    owner?: string;
  };
  revision?: number;
  tags: string[];
  archive?: boolean;
  attribution?: string;
  contextAvailable?: boolean;
};

function group(item: Sample) {
  return item.kind === "website" ? "Websites" : item.kind === "interface" ? "Interfaces" : "Elements";
}

function imageUrl(item: Sample, context: boolean, motion = false) {
  if (item.archive) return `/api/archive/${item.id}`;
  return `/api/samples/${item.id}/${motion ? "frames" : context ? "context" : "original"}`;
}

function Preview({
  item,
  context = false,
  reading = false,
  cover = false,
  motion = false,
}: {
  item: Sample;
  context?: boolean;
  reading?: boolean;
  cover?: boolean;
  motion?: boolean;
}) {
  const [status, set] = useState("loading");
  const [attempt, retry] = useState(0);
  return (
    <span
      className={`frame ${group(item) !== "Elements" ? "website" : ""} ${reading ? "reading" : ""} device-${item.viewport}`}
      tabIndex={reading ? 0 : undefined}
      aria-label={reading ? `Scroll through ${item.title}` : undefined}
    >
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
          alt={
            motion
              ? `Frames from ${item.title} in time order`
              : context
                ? `Page containing ${item.title}`
                : item.alt
          }
          onError={() => {
            set("failed");
          }}
          onLoad={() => {
            set("ready");
          }}
          loading="lazy"
          src={`${imageUrl(item, context, motion)}?attempt=${attempt}${cover && item.archive && item.kind === "website" ? "&cover=1" : ""}`}
        />
      )}
    </span>
  );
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
        setFiles(((await response.json()) as { files: { path: string; content: string }[] }).files);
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
        {code.stack ? `. ${code.stack}.` : "."} Keep the licence notice when you use it.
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
      {file && <Snippet key={file.path} label={file.path} text={file.content} code />}
      {code.sourceUrl && (
        <a className="btn" href={code.sourceUrl} target="_blank" rel="noreferrer">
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
          <small>Automatic: palette measured from the pixels, traits suggested by an image model.</small>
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
      {(item.source.rights === "licensed" || item.source.rights === "reference") && !item.archive && (
        <div className="tabs">
          <a className="btn" href={item.source.origin} target="_blank" rel="noreferrer">
            Visit source <ArrowUpRight />
          </a>
          <a className="btn" href="/credits.txt" target="_blank" rel="noreferrer">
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
          ...(item.quality !== undefined ? { Rank: `${String(item.quality)} / 100` } : {}),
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

function Library({ archive }: { archive: boolean }) {
  const [items, setItems] = useState<Sample[]>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [kind, filter] = useState("");
  const [scope, setScope] = useState("All");
  const [shown, more] = useState(60);
  const [device, selectDevice] = useState("");
  const [query, search] = useState("");
  const [savedOnly, toggle] = useState(false);
  const [codeOnly, onlyCode] = useState(false);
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
    void fetch(archive ? "/api/archive" : "/api/samples", {
      signal: abort.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Catalog unavailable");
        const samples = ((await response.json()) as Sample[]).sort(
          (a, b) => (b.quality ?? 50) - (a.quality ?? 50),
        );
        // Interleave categories, best-ranked first within each.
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
  }, [attempt, archive]);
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
  const scoped = items.filter(
    (x) => scope === "All" || group(x) === scope,
  );
  const visible = scoped.filter(
    (x) =>
      (!kind || x.kind === kind) &&
      (!device || x.viewport === device) &&
      (!savedOnly || saved.includes(x.id)) &&
      (!codeOnly || !!x.code) &&
      [x.id, x.title, x.kind, x.alt, x.observation, x.source.title, x.design?.summary, ...(x.design?.traits ?? []), ...x.tags]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <main className="wrap library">
      <div className="row">
        <h1>{archive ? "Private archive" : "Visual library"}</h1>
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
      <div className="scope">
        {(archive ? ["All", "Websites", "Elements"] : ["All", "Websites", "Interfaces", "Elements"])
          .filter((label) => label === "All" || items.some((x) => group(x) === label))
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
                items.filter(
                  (x) =>
                    label === "All" ||
                    group(x) === label,
                ).length
              }
            </small>
          </button>
        ))}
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
      <div className="tabs">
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
          <button
            className="btn"
            onClick={() => {
              filter("");
              setScope("All");
              search("");
              selectDevice("");
              toggle(false);
              onlyCode(false);
            }}
          >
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
                  {x.kind.replaceAll("-", " ")} · {x.source.owner ?? x.source.title}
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
      {!!opened.length && (
        <Dialog
          key={opened.map((x) => x.id).join(",")}
          title={
            opened.length > 1
              ? "Compare references"
              : opened[0]?.kind === "website"
                ? "Website"
                : opened[0]?.kind === "interface" ? "Interface" : "Element"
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

function CopyButton({
  text,
  label,
  icon,
}: {
  text: string;
  label: string;
  icon?: boolean;
}) {
  const [state, set] = useState<"" | "copied" | "failed">("");
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => {
      set("");
    }, 2400);
    return () => {
      clearTimeout(timer);
    };
  }, [state]);
  const status =
    state === "copied"
      ? "Copied"
      : state === "failed"
        ? "Select and copy it manually"
        : "";
  return (
    <button
      className={icon ? "round" : "btn"}
      aria-label={icon ? label : undefined}
      title={icon ? label : undefined}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(
          () => {
            set("copied");
          },
          () => {
            set("failed");
          },
        );
      }}
    >
      {state === "copied" ? <Check /> : <Copy />}
      {!icon && (status || label)}
      {icon && (
        <span className="sr" role="status">
          {status}
        </span>
      )}
    </button>
  );
}

function Snippet({
  label,
  text,
  code,
}: {
  label: string;
  text: string;
  code?: boolean;
}) {
  return (
    <figure className="snippet">
      <figcaption>
        {label}
        <CopyButton text={text} label="Copy" />
      </figcaption>
      <pre tabIndex={0} className={code ? "code" : undefined}>
        {text}
      </pre>
    </figure>
  );
}

const clients = [
  "Devin",
  "Cursor",
  "Claude Code",
  "Codex / ChatGPT",
  "VS Code",
  "Other",
] as const;
const checkPrompt =
  "Use the Open Design MCP server. Call explore_elements to see the visual index, open one category, then call inspect_elements on one reference. Describe what you actually see in the images. If you only receive text, say so.";

function Connect() {
  const [entered, enter] = useState("");
  const [client, choose] = useState<(typeof clients)[number]>("Devin");
  const url = location.origin + "/mcp";
  const pasted = entered.trim().replace(/^Bearer\s+/i, "");
  const valid = /^od_[\w-]{43}$/.test(pasted);
  const key = valid ? pasted : "od_YOUR_KEY";
  const bearer = `Bearer ${key}`;
  const toml = `[mcp_servers.open-design]\nurl = "${url}"\nbearer_token_env_var = "OPEN_DESIGN_KEY"`;
  const json = (root: string, type?: string) =>
    JSON.stringify(
      {
        [root]: {
          "open-design": {
            ...(type && { type }),
            url,
            headers: { Authorization: bearer },
          },
        },
      },
      null,
      2,
    );
  return (
    <main className="wrap connect">
      <h1>Connect your agent</h1>
      <p>
        Open Design works with any MCP client that passes image blocks to a
        vision model. Setup takes three steps.
      </p>

      <h3>1. Create an API key</h3>
      <p>
        Create a named key in the console and copy it while it is shown. Paste
        it here to fill in the examples below. The key stays on this page and is
        not stored.
      </p>
      <div className="connect-key">
        <label className="key">
          <span className="sr">API key</span>
          <input
            value={entered}
            placeholder="od_…"
            autoComplete="off"
            spellCheck={false}
            aria-describedby="key-status"
            aria-invalid={pasted !== "" && !valid}
            onChange={(e) => {
              enter(e.target.value);
            }}
          />
        </label>
        <a className="btn primary" href="#keys">
          Create a key <ArrowRight />
        </a>
      </div>
      <small
        id="key-status"
        role="status"
        className={pasted === "" ? "" : valid ? "good" : "bad"}
      >
        {pasted === ""
          ? "Without a key, the examples show od_YOUR_KEY as a placeholder."
          : valid
            ? "The key has the right format. The examples below now include it."
            : `A key starts with od_ and is 46 characters long. This one is ${String(pasted.length)}.`}
      </small>

      <h3>2. Add the server to your client</h3>
      <div className="tabs" role="group" aria-label="Client">
        {clients.map((name) => (
          <button
            key={name}
            aria-pressed={client === name}
            onClick={() => {
              choose(name);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {client === "Devin" && (
        <>
          <p>
            Open <b>New MCP</b> in Devin, fill in the form like this and select{" "}
            <b>Add</b>.
          </p>
          <dl className="fields">
            <dt>Server name</dt>
            <dd>Open Design</dd>
            <dt>Transport type</dt>
            <dd>HTTP</dd>
            <dt>Server URL</dt>
            <dd>
              <code>{url}</code>
              <CopyButton text={url} label="Copy server URL" icon />
            </dd>
            <dt>Authentication</dt>
            <dd>Automatic. Leave it as it is.</dd>
            <dt>Custom headers</dt>
            <dd>Select Add, then enter the name and value below.</dd>
            <dt>Header name</dt>
            <dd>
              <code>Authorization</code>
              <CopyButton text="Authorization" label="Copy header name" icon />
            </dd>
            <dt>Header value</dt>
            <dd>
              <code>{bearer}</code>
              <CopyButton text={bearer} label="Copy header value" icon />
            </dd>
          </dl>
          <p>From a terminal, the Devin CLI does the same:</p>
          <Snippet
            label="Terminal"
            text={`devin mcp add open-design ${url} -H "Authorization: ${bearer}"`}
          />
        </>
      )}
      {client === "Cursor" && (
        <>
          <p>
            Add the server to <code>~/.cursor/mcp.json</code> for all projects,
            or to <code>.cursor/mcp.json</code> in one project.
          </p>
          <Snippet label="mcp.json" text={json("mcpServers")} code />
        </>
      )}
      {client === "Claude Code" && (
        <>
          <p>Run this once in a terminal.</p>
          <Snippet
            label="Terminal"
            text={`claude mcp add --transport http open-design ${url} --header "Authorization: ${bearer}"`}
          />
        </>
      )}
      {client === "Codex / ChatGPT" && (
        <>
          <p>
            Codex in the ChatGPT app, the Codex CLI and the IDE extension share
            one file, <code>~/.codex/config.toml</code>. Add the server once and
            all three read it.
          </p>
          <dl className="fields">
            <dt>In the desktop app</dt>
            <dd>
              Open <b>Settings</b>, then <b>MCP servers</b>, then{" "}
              <b>Add server</b>.
            </dd>
            <dt>Type</dt>
            <dd>Streamable HTTP</dd>
            <dt>URL</dt>
            <dd>
              <code>{url}</code>
              <CopyButton text={url} label="Copy URL" icon />
            </dd>
            <dt>Bearer token env var</dt>
            <dd>
              <code>OPEN_DESIGN_KEY</code>
            </dd>
          </dl>
          <p>Or add the entry to the file yourself:</p>
          <Snippet label="config.toml" text={toml} code />
          <p>From a terminal, put the key in the variable first:</p>
          <Snippet
            label="Terminal"
            text={`export OPEN_DESIGN_KEY='${key}'\ncodex mcp add open-design --url ${url} --bearer-token-env-var OPEN_DESIGN_KEY`}
          />
          <p>
            ChatGPT on the web does not read this file. Its plugins accept OAuth
            or no sign-in only, so use Codex inside the ChatGPT app with the key
            above.
          </p>
        </>
      )}
      {client === "VS Code" && (
        <>
          <p>
            Add the server to <code>.vscode/mcp.json</code> in your workspace.
          </p>
          <Snippet label=".vscode/mcp.json" text={json("servers", "http")} code />
        </>
      )}
      {client === "Other" && (
        <>
          <p>
            Any client with Streamable HTTP and custom headers needs three
            values.
          </p>
          <dl className="fields">
            <dt>Transport</dt>
            <dd>Streamable HTTP</dd>
            <dt>URL</dt>
            <dd>
              <code>{url}</code>
              <CopyButton text={url} label="Copy URL" icon />
            </dd>
            <dt>Header</dt>
            <dd>
              <code>Authorization: {bearer}</code>
              <CopyButton
                text={`Authorization: ${bearer}`}
                label="Copy header"
                icon
              />
            </dd>
          </dl>
          <p>Most clients that read a JSON config accept this shape:</p>
          <Snippet label="MCP config" text={json("mcpServers")} code />
        </>
      )}

      <h3>3. Check that your agent can see</h3>
      <p>
        Reload the server in your client. It should list two tools,{" "}
        <code>explore_elements</code> and <code>inspect_elements</code>. Then
        send this in a fresh chat:
      </p>
      <Snippet label="Prompt" text={checkPrompt} />

      <h3>If it does not connect</h3>
      <dl className="help">
        <dt>401 Unauthorized</dt>
        <dd>
          The header value must be <code>Bearer</code>, one space, then the
          46-character key with nothing after it. Revoked keys are rejected.
        </dd>
        <dt>No tools appear</dt>
        <dd>
          Reload or restart the server in your client, then check that the URL
          ends in <code>/mcp</code>.
        </dd>
        <dt>Text but no pictures</dt>
        <dd>
          Your client or model does not pass MCP image blocks. Switch to a
          vision-capable model.
        </dd>
      </dl>
      <a href="#library" className="btn">
        Browse library <ArrowRight />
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
      ) : page === "#library" || page === "#archive" ? (
        <Library key={page} archive={page === "#archive"} />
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
