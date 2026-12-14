import { useState, useEffect } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import {
  ClientLogo,
  clients,
  Dialog,
  Preview,
  samples,
  type Sample,
} from "./shared";
const names = [
  ["Architectural linework", "Material studies", "Warm photography"],
  ["Cinematic contrast", "Quiet minimalism", "Graphic collage"],
  ["Dark interface", "Soft neutrals", "Bold typography"],
];
const notes = [
  [
    "Lead with one precise drawing. Leave generous margins so visitors can read the structure before they reach the project list.",
    "Open on a close crop of wood or stone. Let texture and light introduce the studio’s craft before showing the whole building.",
    "Show the people who use a space. Pair a warm, full-width photograph with a single large project name.",
  ],
  [
    "Keep the type sharp against a nearly black field. Give one reflective form room to move.",
    "Use a small, centered introduction and let a strip of projects bring in the first note of color.",
    "Pick a single accent color to connect photographs, cutouts and oversized lettering.",
  ],
  [
    "Set the value proposition beside a clear product view. Use a dark backdrop to bring the interface forward.",
    "Use warm paper tones and a centered heading to soften a technical product.",
    "Set a compact, oversized headline above a playful glimpse of the product.",
  ],
];

export const briefs: [
  { name: string; ids: string[] },
  ...{ name: string; ids: string[] }[],
] = [
  {
    name: "Architecture studio",
    ids: ["iw-heron-ai", "lp-charles-fr", "lp-apolloworkspace-com"],
  },
  {
    name: "Creative studio",
    ids: ["lp-clevante-cz", "lp-sydopia-com", "lp-trykala-com"],
  },
  {
    name: "A developer tool for teams",
    ids: ["lp-tale-dev", "lp-brand-ai", "lp-plnty-app"],
  },
];
const picks = briefs.flatMap((b) => b.ids).join(",");
function credit(x: Sample) {
  const title = x.title.replace(/ \/ Landing page$/, "");
  return x.source.owner && title !== x.source.owner
    ? title + " by " + x.source.owner
    : title;
}
export function Landing() {
  const [index, show] = useState(0);
  const [items, set] = useState<Sample[]>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [agent, viewAgent] = useState(false);
  const [detail, open] = useState<number>();
  const brief = briefs[index] ?? briefs[0];
  const link = "#connect?brief=" + String(index);
  useEffect(() => {
    const abort = new AbortController();
    void samples("/api/samples?ids=" + picks, abort.signal)
      .then((result) => {
        if (!abort.signal.aborted) set(result);
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true);
      });
    return () => {
      abort.abort();
    };
  }, [attempt]);
  const refs = brief.ids.map((id) => items?.find((x) => x.id === id));
  const current = detail === undefined ? undefined : refs[detail];
  return (
    <main className="wrap landing">
      <section className="intro">
        <h1>
          Give your agent
          <br />
          <em>a visual direction.</em>
        </h1>
        <div>
          <p>
            Open Design gives your AI agent real websites to compare, from full
            layouts down to the details.
          </p>
          <div className="actions">
            <a className="btn primary" href={link}>
              Connect agent <ArrowRight />
            </a>
            <a href="#library">
              Browse library <ArrowUpRight />
            </a>
          </div>
          <div className="client-links">
            <small>Set up with</small>
            {clients
              .filter((c) => c !== "Other")
              .map((c) => (
                <a
                  key={c}
                  href={`${link}&step=setup&client=${encodeURIComponent(c)}`}
                  aria-label={`Set up with ${c}`}
                  title={c}
                >
                  <ClientLogo client={c} />
                </a>
              ))}
          </div>
        </div>
      </section>
      <section id="how">
        <div className="row brief-bar">
          <label>
            <span className="eyebrow">Example brief</span>
            <select
              value={index}
              onChange={(e) => {
                show(Number(e.target.value));
              }}
            >
              {briefs.map((b, i) => (
                <option value={i} key={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <small>Explore a direction to see what your agent could use</small>
        </div>
        {failed ? (
          <div role="alert">
            Couldn’t load the examples.{" "}
            <button
              className="btn"
              onClick={() => {
                fail(false);
                retry(attempt + 1);
              }}
            >
              Try again
            </button>
          </div>
        ) : !items ? (
          <p role="status">Loading references…</p>
        ) : (
          <div key={index} className="directions" aria-label={brief.name}>
            {refs.map((x, j) =>
              x ? (
                <article key={x.id}>
                  <div className="tile">
                    <Preview item={x} cover />
                    <button
                      aria-label={"Explore " + (names[index]?.[j] ?? x.title)}
                      onClick={() => {
                        open(j);
                      }}
                    />
                  </div>
                  <div className="row">
                    <button
                      className="direction"
                      onClick={() => {
                        open(j);
                      }}
                    >
                      <span>{"ABC"[j]}</span>
                      {names[index]?.[j]}
                    </button>
                    <div className="swatches">
                      {x.design?.palette.slice(0, 4).map((color) => (
                        <i key={color} style={{ backgroundColor: color }} />
                      ))}
                    </div>
                  </div>
                  <a
                    className="credit"
                    href={x.source.origin}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {credit(x)} <ArrowUpRight />
                  </a>
                </article>
              ) : (
                <p key={brief.ids[j]}>
                  Reference unavailable.{" "}
                  <a href="#library">Browse the library</a>
                </p>
              ),
            )}
          </div>
        )}
      </section>
      <section className="picks">
        <div>
          <span className="eyebrow">Inside the library</span>
          <h2>
            Look <em>closer.</em>
          </h2>
        </div>
        <div>
          {[
            ["websites", "Whole websites", "Study a page from top to bottom."],
            [
              "motion",
              "Motion & interactions",
              "See the original frames in sequence.",
            ],
            ["code", "With source code", "Find components with licensed code."],
          ].map(([key, title, description]) => (
            <a key={key} href={"#library?view=" + (key ?? "")}>
              <div>
                <strong>{title}</strong>
                <small>{description}</small>
              </div>
              <ArrowRight />
            </a>
          ))}
        </div>
      </section>
      {current && detail !== undefined && (
        <Dialog
          title={names[index]?.[detail] ?? current.title}
          close={() => {
            open(undefined);
            viewAgent(false);
          }}
        >
          <div className="direction-view">
            <Preview
              key={agent ? "agent" : "original"}
              item={current}
              reading={!agent}
              agent={agent}
            />
            <div className="tabs">
              <button
                aria-pressed={!agent}
                onClick={() => {
                  viewAgent(false);
                }}
              >
                Scroll page
              </button>
              <button
                aria-pressed={agent}
                onClick={() => {
                  viewAgent(true);
                }}
              >
                Agent view
              </button>
            </div>
            {agent && (
              <small>
                Full-page image from <code>inspect_elements</code>. Your agent
                can also request individual sections.
              </small>
            )}
            <p>{notes[index]?.[detail]}</p>
            <a
              className="credit"
              href={current.source.origin}
              target="_blank"
              rel="noreferrer"
            >
              {credit(current)} <ArrowUpRight />
            </a>
            <div className="actions">
              <a className="btn primary" href={link + "&ref=" + current.id}>
                Use in test prompt <ArrowRight />
              </a>
              <a href={"#library?ref=" + current.id}>Inspect reference</a>
            </div>
          </div>
        </Dialog>
      )}
    </main>
  );
}
