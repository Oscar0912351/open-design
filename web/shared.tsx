import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, X } from "lucide-react";
import type { InspectedElementOk } from "../src/catalog/contract";
export function Dialog({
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
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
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

/**
 * What the grid, its filters and the search read. `/api/samples` sends only this,
 * so the first screen does not carry the full record of every reference.
 */
export type SampleCard = Pick<
  InspectedElementOk,
  "id" | "title" | "kind" | "viewport" | "width" | "height" | "alt" | "selection"
> & {
  tags: string[];
  observation?: string;
  motionFrames?: number;
  contextAvailable?: boolean;
  quality?: number;
  code?: Pick<NonNullable<InspectedElementOk["code"]>, "license">;
  design?: Pick<
    NonNullable<InspectedElementOk["design"]>,
    "summary" | "theme" | "traits"
  >;
  source: { id?: string; title: string; owner?: string };
  /** Set by the local review list only. */
  archive?: boolean;
};

/** The full record, fetched per reference when a tile opens. */
export type Sample = SampleCard & {
  usage: InspectedElementOk["usage"];
  componentRef?: string;
  page?: InspectedElementOk["page"];
  details?: InspectedElementOk["details"];
  code?: InspectedElementOk["code"];
  design?: NonNullable<InspectedElementOk["design"]>;
  source: InspectedElementOk["source"];
  revision?: number;
  similar?: { id: string; title: string; kind: string }[];
  attribution?: string;
};

export function group(item: SampleCard) {
  return item.kind === "website"
    ? "Websites"
    : item.kind === "interface"
      ? "Interfaces"
      : "Elements";
}

export function imageUrl(item: SampleCard, context: boolean, motion = false) {
  if (item.archive) return `/api/archive/${item.id}`;
  return `/api/samples/${item.id}/${motion ? "frames" : context ? "context" : "original"}`;
}

export function Preview({
  item,
  context = false,
  reading = false,
  cover = false,
  motion = false,
  agent = false,
}: {
  item: SampleCard;
  context?: boolean;
  reading?: boolean;
  cover?: boolean;
  motion?: boolean;
  agent?: boolean;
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
          decoding="async"
          {...(!context && !motion && !agent && {
            width: item.width,
            height: item.height,
          })}
          src={`${agent ? "/api/samples/" + item.id + "/crop" : imageUrl(item, context, motion)}?attempt=${attempt}${cover && item.archive && item.kind === "website" ? "&cover=1" : ""}`}
        />
      )}
    </span>
  );
}

export function CopyButton({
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
        void Promise.resolve()
          .then(() => navigator.clipboard.writeText(text))
          .then(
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

export function Snippet({
  label,
  text,
  code,
  mask = "",
}: {
  label: string;
  text: string;
  code?: boolean;
  mask?: string;
}) {
  return (
    <figure className="snippet">
      <figcaption>
        {label}
        <CopyButton text={text} label="Copy" />
      </figcaption>
      <pre tabIndex={0} className={code ? "code" : undefined}>
        {mask ? text.replaceAll(mask, "od_••••••••") : text}
      </pre>
    </figure>
  );
}

const clientLogos = {
  "Codex / ChatGPT": "codex",
  "Claude Code": "claudecode",
  Cursor: "cursor",
  "VS Code": "vscode",
  Devin: "devin",
  Other: "mcp",
};
export type Client = keyof typeof clientLogos;
export const clients = Object.keys(clientLogos) as Client[];

export function ClientLogo({ client }: { client: Client }) {
  return (
    <img
      className="client-logo"
      src={`/logos/${clientLogos[client]}.svg`}
      alt=""
      width="32"
      height="32"
    />
  );
}

export function preferredClient(): Client {
  try {
    const saved = localStorage.getItem("od-client");
    return clients.find((c) => c === saved) ?? "Codex / ChatGPT";
  } catch {
    return "Codex / ChatGPT";
  }
}

export function ClientSelect({
  client,
  choose,
}: {
  client: Client;
  choose: (v: Client) => void;
}) {
  return (
    <div className="client-choice" role="radiogroup" aria-label="MCP client">
      {clients.map((c) => (
        <label key={c}>
          <input
            type="radio"
            name="mcp-client"
            value={c}
            checked={client === c}
            onChange={() => {
              choose(c);
            }}
          />
          <ClientLogo client={c} />
          {c === "Other" ? "Other MCP client" : c}
        </label>
      ))}
    </div>
  );
}

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(path, { signal });
  if (!res.ok) throw new Error("Cannot load library");
  return (await res.json()) as T;
}

export function samples(path: string, signal: AbortSignal) {
  return read<SampleCard[]>(path, signal);
}

/** The local review list serves full records, so it skips the detail request. */
export function records(path: string, signal: AbortSignal) {
  return read<Sample[]>(path, signal);
}

/** One full reference record, requested when its tile opens. */
export function detail(id: string, signal: AbortSignal) {
  return read<Sample>(`/api/samples/${encodeURIComponent(id)}`, signal);
}

export function readSaved() {
  return (localStorage.getItem("od-saved") ?? "").split(",").filter(Boolean);
}
export function readCollections(): { name: string; ids: string[] }[] {
  const saved: unknown = JSON.parse(
    localStorage.getItem("od-collections") ?? "[]",
  );
  if (
    !Array.isArray(saved) ||
    !saved.every(
      (row: unknown) =>
        typeof row === "object" &&
        row !== null &&
        "name" in row &&
        typeof row.name === "string" &&
        "ids" in row &&
        Array.isArray(row.ids) &&
        row.ids.every((id: unknown) => typeof id === "string"),
    )
  )
    throw new Error("Invalid collections");
  return saved as { name: string; ids: string[] }[];
}
