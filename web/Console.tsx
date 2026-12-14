import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import {
  Activity,
  FolderOpen,
  Settings,
  Monitor,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  ClientSelect,
  preferredClient,
  readSaved,
  samples,
  type SampleCard,
  readCollections,
} from "./shared";
import "./console.css";

export const consolePages = [
  "#console",
  "#keys",
  "#agents",
  "#collections",
  "#settings",
  "#requests",
  "#verify",
  "#login-error",
];
export type Session = {
  mode: "central" | "preview" | "unavailable";
  name: string | null;
  avatarUrl: string | null;
};
type Key = {
  id: string;
  name: string;
  suffix: string;
  created: number;
  revoked: number | null;
  revealable: boolean;
  lastUsed: number | null;
  calls: number;
};
type RequestRow = {
  id: number;
  at: number;
  name: string;
  operation: string;
  references: string[];
  suffix: string;
  status: number;
  duration: number;
};
export type Data = {
  keys: Key[];
  history: RequestRow[];
  more: boolean;
  daily: { day: string; calls: number; errors: number }[];
};
type Props = {
  page: string;
  Dialog: ComponentType<{
    title: string;
    close: () => void;
    children: ReactNode;
  }>;
};
const date = (value: number) =>
  new Date(value).toLocaleString("en-GB", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const links = [
  ["#console", "Overview", LayoutDashboard],
  ["#agents", "Agents", Monitor],
  ["#keys", "API keys", KeyRound],
  ["#requests", "Activity", Activity],
  ["#collections", "Collections", FolderOpen],
  ["#settings", "Settings", Settings],
] as const;

const providers = ["Google", "GitHub", "Discord"];
type Modal =
  | "create"
  | {
      action: "revoke" | "rename" | "show" | "verify" | "unavailable";
      key: Key;
      provider?: string | null;
    };

class Expired extends Error {}
class Failed extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super("Request failed");
  }
}
export async function api<T>(path: string, method = "GET", body?: object) {
  const response = await fetch(`/api/${path}`, {
    method,
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (response.status === 401) throw new Expired();
  if (!response.ok)
    throw new Failed(response.status, await response.json().catch(() => null));
  return (await response.json()) as T;
}

function Collections() {
  try {
    const saved = readSaved();
    const folders = readCollections();
    return (
      <>
        <p>
          Saved in this browser. Use the folder icon on a library reference to
          create a collection.
        </p>
        <div className="collection-list">
          {[{ name: "Bookmarks", ids: saved }, ...folders].map((f, i) => (
            <a
              key={i}
              href={
                i === 0
                  ? "#library?view=saved"
                  : "#library?collection=" + encodeURIComponent(f.name)
              }
            >
              <div>
                <h3>{f.name}</h3>
                <small>{f.ids.length} saved</small>
              </div>
              <ArrowRight />
            </a>
          ))}
        </div>
        <a className="btn primary" href="#library">
          Browse library <ArrowRight />
        </a>
      </>
    );
  } catch {
    return (
      <p role="alert">
        Couldn’t open collections. Check your browser’s local storage settings.
      </p>
    );
  }
}
function Preferences({ session }: { session: Session }) {
  const [client, set] = useState(preferredClient);
  const [message, tell] = useState("");
  return (
    <>
      <div className="settings">
        <h3>{session.name}</h3>
        <p>
          {session.mode === "preview"
            ? "Local preview workspace"
            : "Signed in with OSSI Central"}
        </p>
      </div>
      <div className="settings">
        <h3>Default client</h3>
        <p>
          Choose the client selected by default in MCP setup on this browser.
        </p>
        <ClientSelect
          client={client}
          choose={(c) => {
            try {
              localStorage.setItem("od-client", c);
              set(c);
              tell("Preference saved.");
            } catch {
              tell("Couldn’t save your preference in this browser.");
            }
          }}
        />
        <small role="status">{message}</small>
      </div>
    </>
  );
}
function Agents({
  data,
  activity,
}: {
  data: Data;
  activity: (key: string) => void;
}) {
  const keys = data.keys.filter((k) => !k.revoked);
  return (
    <>
      <p>
        Each active key represents one connection. Use a separate key per client
        to distinguish their traffic.
      </p>
      {keys.map((k) => (
        <div className="keyrow" key={k.id}>
          <div>
            <h3>{k.name}</h3>
            <code>•••••{k.suffix}</code>
          </div>
          <div>
            {k.calls} requests
            <small>
              {k.lastUsed
                ? "Last used " + date(k.lastUsed)
                : "Waiting for first request"}
            </small>
          </div>
          <button
            className="btn"
            onClick={() => {
              activity(k.id);
            }}
          >
            View activity <ArrowRight />
          </button>
        </div>
      ))}
      {!keys.length && <p>No active keys yet.</p>}
      <a className="btn primary" href="#connect">
        Connect agent <ArrowRight />
      </a>
    </>
  );
}
function History({ rows }: { rows: RequestRow[] }) {
  if (!rows.length)
    return (
      <div className="quiet">
        <Activity />
        <h3>No requests yet</h3>
        <p>Authenticated MCP requests will appear here.</p>
        <a href="#connect">
          View setup instructions <ArrowUpRight />
        </a>
      </div>
    );
  return (
    <div className="ledger">
      <table>
        <thead>
          <tr>
            <th>Operation</th>
            <th>API key</th>
            <th>HTTP</th>
            <th>Duration</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <code>{r.operation}</code>
                {!!r.references.length && (
                  <div className="thumbs">
                    {r.references.map((id) => (
                      <a
                        key={id}
                        href={"#library?ref=" + encodeURIComponent(id)}
                        title={id}
                      >
                        <img
                          alt={"Inspect " + id}
                          loading="lazy"
                          src={
                            "/api/samples/" +
                            encodeURIComponent(id) +
                            "/original"
                          }
                        />
                      </a>
                    ))}
                  </div>
                )}
              </td>
              <td title={r.name}>
                {r.name} · {r.suffix}
              </td>
              <td>
                <span className={r.status >= 400 ? "bad" : "good"}>
                  {r.status}
                </span>
              </td>
              <td>{r.duration} ms</td>
              <td>{date(r.at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function RecentReferences({ rows }: { rows: RequestRow[] }) {
  const counts = new Map<string, number>();
  for (const row of rows)
    for (const id of row.references) counts.set(id, (counts.get(id) ?? 0) + 1);
  const ids = [...counts.keys()]
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
    .slice(0, 3)
    .join(",");
  const [refs, set] = useState<SampleCard[]>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (!ids) return;
    const ctrl = new AbortController();
    void samples("/api/samples?ids=" + encodeURIComponent(ids), ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) set(result);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true);
      });
    return () => {
      ctrl.abort();
    };
  }, [ids]);
  if (!ids) return null;
  return (
    <section className="most-viewed">
      <div className="row">
        <h3>Inspected by your agents</h3>
        <small>Recent activity</small>
      </div>
      {failed ? (
        <p role="alert">Couldn’t load references. Refresh to try again.</p>
      ) : !refs ? (
        <p role="status">Loading references…</p>
      ) : !refs.length ? (
        <p>References unavailable.</p>
      ) : (
        <div className="recent-covers">
          {ids.split(",").map((id) => {
            const x = refs.find((r) => r.id === id);
            if (!x) return null;
            return (
              <a key={id} href={"#library?ref=" + encodeURIComponent(id)}>
                <img
                  alt={x.title}
                  src={"/api/samples/" + encodeURIComponent(id) + "/original"}
                />
                <b>{x.title.replace(/ \/ Landing page$/, "")}</b>
                <small>
                  {x.source.owner ?? x.source.title} · {counts.get(id)}×
                </small>
              </a>
            );
          })}
        </div>
      )}
    </section>
  );
}
function Overview({ data }: { data: Data }) {
  if (!data.history.length) {
    const key = data.keys.find((k) => !k.revoked);
    return (
      <section className="onboard">
        <span className="eyebrow">Getting started</span>
        <h2>
          {key ? (
            <>
              Make your <em>first request.</em>
            </>
          ) : (
            <>
              Connect your <em>first agent.</em>
            </>
          )}
        </h2>
        <p>
          {key
            ? "Add your key to your client, then run the visual test. Your first request will appear here."
            : "Create a read-only key, add Open Design to your client and check that your agent receives images."}
        </p>
        <a className="btn primary" href="#connect">
          Set up MCP <ArrowRight />
        </a>
        <div className="first-links">
          <a href="#keys">
            API keys <small>{key ? key.name : "No active keys"}</small>
          </a>
          <a href="#requests">
            Activity <small>Waiting for first request</small>
          </a>
        </div>
      </section>
    );
  }
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() - (6 - i) * 86400000)
      .toISOString()
      .slice(0, 10);
    return (
      data.daily.find((x) => x.day === day) ?? { day, calls: 0, errors: 0 }
    );
  });
  const max = Math.max(1, ...days.map((x) => x.calls));
  return (
    <>
      <section className="usage">
        <div className="metrics">
          <div>
            Requests <b>{days.reduce((a, x) => a + x.calls, 0)}</b>
          </div>
          <div>
            HTTP errors <b>{days.reduce((a, x) => a + x.errors, 0)}</b>
          </div>
          <div>
            Active keys <b>{data.keys.filter((k) => !k.revoked).length}</b>
          </div>
        </div>
        <div className="week" aria-label="Requests per day, UTC">
          {days.map((x) => (
            <div key={x.day}>
              <strong>{x.calls}</strong>
              <span style={{ height: `${(88 * x.calls) / max}px` }} />
              <time dateTime={x.day}>
                {x.day.slice(8)}{" "}
                {new Date(x.day).toLocaleString("en", {
                  month: "short",
                  timeZone: "UTC",
                })}
              </time>
            </div>
          ))}
        </div>
        <small>Last 7 days · UTC</small>
      </section>
      <RecentReferences rows={data.history} />
      {!data.keys.some((k) => !k.revoked) && (
        <div className="first-key row">
          <div>
            <h3>Connect your first agent</h3>
            <p>Create a read-only key for your MCP client.</p>
          </div>
          <a href="#keys" className="btn primary">
            API keys <ArrowRight />
          </a>
        </div>
      )}
      <div className="row">
        <h3>Recent requests</h3>
        <a href="#requests">
          View all <ArrowRight />
        </a>
      </div>
      <History rows={data.history.slice(0, 5)} />
    </>
  );
}

export function Console({ page, Dialog }: Props) {
  const [session, setSession] = useState<Session>();
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const [data, setData] = useState<Data>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [revision, reload] = useState(0);
  const [modal, open] = useState<Modal>();
  const [secret, reveal] = useState("");
  const [name, rename] = useState("");
  const [copy, setCopy] = useState("");
  const [filter, choose] = useState("");
  const [cursors, paginate] = useState<number[]>([]);
  const [code, setCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(true);
  const requests = page === "#requests";
  const keys = page === "#keys";
  const before = cursors.at(-1);
  function close() {
    open(undefined);
    reveal("");
    rename("");
    setCopy("");
  }
  useEffect(() => {
    close();
    if (page !== "#requests") choose("");
    paginate([]);
    fail("");
  }, [page]);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams();
    if (requests && filter) query.set("key", filter);
    if (requests && before) query.set("before", String(before));
    setData(undefined);
    void api<Session>("session")
      .then(async (user) => {
        controller.signal.throwIfAborted();
        setSession(user);
        if (user.name) {
          if (page === "#console") {
            let resume: string | null = null;
            try {
              resume = sessionStorage.getItem("od-resume");
              sessionStorage.removeItem("od-resume");
            } catch {
              console.warn("Could not resume MCP setup");
            }
            if (resume?.startsWith("#connect?") || resume === "#keys") {
              location.hash = resume;
              return;
            }
          }
          const result = await api<Data>(`console?${query.toString()}`);
          controller.signal.throwIfAborted();
          setData(result);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          fail("Could not load the console. Refresh to try again.");
      });
    return () => {
      controller.abort();
    };
  }, [page, revision, filter, before, requests]);
  function refresh() {
    fail("");
    reload((v) => v + 1);
  }
  function expire() {
    close();
    setSession(undefined);
    refresh();
  }
  async function showKey(key: Key) {
    fail("");
    wait(true);
    try {
      const result = await api<{ secret: string }>(
        `keys/${key.id}/reveal`,
        "POST",
      );
      reveal(result.secret);
      open({ action: "show", key });
    } catch (e) {
      if (e instanceof Expired) expire();
      else if (e instanceof Failed && e.status === 403) {
        const body = e.body as { provider?: string | null } | null;
        open({ action: "verify", key, provider: body?.provider ?? null });
      } else if (e instanceof Failed && e.status === 409)
        open({ action: "unavailable", key });
      else fail("Could not reveal this key. Please try again.");
    } finally {
      wait(false);
    }
  }
  function verifyThenShow(key: Key, provider: string) {
    try {
      sessionStorage.setItem("od-resume", "#keys");
      sessionStorage.setItem(
        "od-reveal",
        JSON.stringify({ id: key.id, at: Date.now() }),
      );
    } catch {
      console.warn("Could not remember the key to reveal");
    }
    location.href = `/api/login/${provider.toLowerCase()}`;
  }
  useEffect(() => {
    if (!keys || !data) return;
    let pending: { id?: string; at?: number } | null = null;
    try {
      pending = JSON.parse(sessionStorage.getItem("od-reveal") ?? "null") as {
        id?: string;
        at?: number;
      } | null;
      sessionStorage.removeItem("od-reveal");
    } catch {
      console.warn("Could not resume revealing a key");
    }
    const key = data.keys.find((k) => k.id === pending?.id);
    if (key && Date.now() - (pending?.at ?? 0) < 600000) void showKey(key);
  }, [keys, data]);
  async function act(action: () => Promise<void>) {
    fail("");
    wait(true);
    try {
      await action();
      refresh();
    } catch (e) {
      if (e instanceof Expired) expire();
      else
        fail(
          page === "#verify"
            ? "Verification failed. Check your code or restart sign-in."
            : "Could not complete this action. Please try again.",
        );
    } finally {
      wait(false);
    }
  }
  const alert = error && (
    <p role="alert" className="bad">
      {error}
    </p>
  );
  const retry = (
    <button className="btn" disabled={busy} onClick={refresh}>
      <RefreshCw />
      Refresh
    </button>
  );
  if (!session)
    return (
      <main className="wrap">
        {error ? (
          <>
            {alert}
            {retry}
          </>
        ) : (
          <p role="status">Opening console…</p>
        )}
      </main>
    );
  if (!session.name)
    return (
      <main className="wrap auth">
        <div>
          <h1>
            {page === "#verify" ? "Two-step verification" : "Open your console"}
          </h1>
          <p>Manage API keys and see how your agents use Open Design.</p>
          {page === "#login-error" && (
            <p role="alert" className="bad">
              Sign-in failed. Use an approved OSSI admin account with a
              completed profile.
            </p>
          )}
          {session.mode === "preview" ? (
            <>
              <p>
                Local preview · This isolated workspace does not access your
                OSSI account.
              </p>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() => {
                  void act(async () => {
                    await api("preview", "POST");
                  });
                }}
              >
                Open local workspace <ArrowRight />
              </button>
            </>
          ) : session.mode === "unavailable" ? (
            <p>Central sign-in requires the registered Open Design domain.</p>
          ) : page === "#verify" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  await api("verify", "POST", { code, trustDevice });
                  setCode("");
                  location.hash = "console";
                });
              }}
            >
              <label>
                Authenticator code
                <input
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                  }}
                />
              </label>
              <label className="remember">
                <input
                  type="checkbox"
                  checked={trustDevice}
                  disabled={busy}
                  onChange={(e) => {
                    setTrustDevice(e.target.checked);
                  }}
                />
                Remember this browser across OSSI apps
              </label>
              <button
                className="btn primary"
                disabled={busy || code.length !== 6}
              >
                Verify
              </button>
              <a href="#console">Restart sign-in</a>
            </form>
          ) : (
            <>
              <p>Sign in with OSSI Central</p>
              {providers.map((p) => (
                <a
                  key={p}
                  href={`/api/login/${p.toLowerCase()}`}
                  className="btn"
                >
                  <img
                    src={`/logos/${p.toLowerCase()}.svg`}
                    width="20"
                    height="20"
                    alt=""
                  />
                  Continue with {p}
                  <ArrowUpRight />
                </a>
              ))}
            </>
          )}
          {alert}
        </div>
        <div className="auth-art" aria-hidden="true">
          <img src="/open-design.svg" width="72" height="72" alt="" />
          Open Design
        </div>
      </main>
    );
  return (
    <main className="wrap console">
      <aside>
        <div className="identity">
          {session.avatarUrl && session.avatarUrl !== failedAvatar ? (
            <img
              src={session.avatarUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => {
                setFailedAvatar(session.avatarUrl);
              }}
            />
          ) : (
            <span aria-hidden="true">
              {session.name.slice(0, 1).toUpperCase()}
            </span>
          )}
          {session.name}
        </div>
        <div className="links">
          {links.map(([url, label, Icon]) => (
            <a
              key={url}
              aria-current={
                page === url || (page === "#verify" && url === "#console")
                  ? "page"
                  : undefined
              }
              href={url}
            >
              <Icon />
              {label}
            </a>
          ))}
        </div>
        <button
          disabled={busy}
          onClick={() => {
            void act(async () => {
              await api("logout", "POST");
              close();
              setSession(undefined);
              location.hash = "console";
            });
          }}
        >
          <LogOut />
          Sign out
        </button>
      </aside>
      <section>
        <div className="row">
          <h1>{links.find(([url]) => url === page)?.[1] ?? "Overview"}</h1>
          {keys ? (
            <button
              className="btn primary"
              disabled={busy || !data}
              onClick={() => {
                open("create");
              }}
            >
              <Plus />
              Create key
            </button>
          ) : (
            retry
          )}
        </div>
        {!modal && alert}
        {!data ? (
          error ? (
            keys && retry
          ) : (
            <p role="status">Loading activity…</p>
          )
        ) : page === "#agents" ? (
          <Agents
            data={data}
            activity={(id) => {
              choose(id);
              location.hash = "requests";
            }}
          />
        ) : page === "#settings" ? (
          <Preferences session={session} />
        ) : page === "#collections" ? (
          <Collections />
        ) : keys ? (
          <>
            <p>
              Read-only access to the library over MCP.{" "}
              <a href="#connect">
                Setup guide <ArrowUpRight />
              </a>
            </p>
            {!data.keys.length ? (
              <div className="quiet">
                <KeyRound />
                <h3>No keys yet</h3>
                <p>Give each client a separate key to track its activity.</p>
              </div>
            ) : (
              data.keys.map((k) => (
                <div className="keyrow" key={k.id}>
                  <div>
                    <h3>{k.name}</h3>
                    <code>od_•••••{k.suffix}</code>
                    <small>Created {date(k.created)}</small>
                  </div>
                  <div>
                    {k.calls} requests
                    <small>
                      {k.lastUsed
                        ? `Last used ${date(k.lastUsed)}`
                        : "Never used"}
                    </small>
                  </div>
                  {k.revoked ? (
                    <small>Revoked {date(k.revoked)}</small>
                  ) : (
                    <div className="keyactions">
                      {k.revealable && (
                        <button
                          className="btn"
                          disabled={busy}
                          onClick={() => {
                            void showKey(k);
                          }}
                        >
                          <Eye />
                          Reveal
                        </button>
                      )}
                      <button
                        className="btn"
                        disabled={busy}
                        onClick={() => {
                          rename(k.name);
                          open({ action: "rename", key: k });
                        }}
                      >
                        <Pencil />
                        Rename
                      </button>
                      <button
                        className="btn bad"
                        disabled={busy}
                        onClick={() => {
                          open({ action: "revoke", key: k });
                        }}
                      >
                        Revoke
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </>
        ) : requests ? (
          <>
            <p>
              Authenticated MCP traffic, including connection and tool
              discovery. Status is the HTTP response. Previews cover the latest
              500 inspections on this server and clear on restart.
            </p>
            <select
              aria-label="Filter by key"
              value={filter}
              onChange={(e) => {
                choose(e.target.value);
                paginate([]);
              }}
            >
              <option value="">All keys</option>
              {data.keys.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name} · {k.suffix}
                </option>
              ))}
            </select>
            <History rows={data.history} />
            {(before || data.more) && (
              <div className="row">
                <button
                  className="btn"
                  disabled={!before}
                  onClick={() => {
                    paginate(cursors.slice(0, -1));
                  }}
                >
                  Newer
                </button>
                <button
                  className="btn"
                  disabled={!data.more}
                  onClick={() => {
                    const cursor = data.history.at(-1)?.id;
                    if (cursor) paginate([...cursors, cursor]);
                  }}
                >
                  Older
                </button>
              </div>
            )}
          </>
        ) : (
          <Overview data={data} />
        )}
      </section>
      {modal && (
        <Dialog
          title={
            modal === "create"
              ? secret
                ? "Save your API key"
                : "Create API key"
              : {
                  show: modal.key.name,
                  rename: "Rename key",
                  verify: "Confirm it’s you",
                  unavailable: "Key can’t be shown",
                  revoke: "Revoke key?",
                }[modal.action]
          }
          close={() => {
            if (!busy) close();
          }}
        >
          <div className="keyform">
            {secret ? (
              <>
                <p>
                  {modal === "create"
                    ? "Save it in your client’s secret store. You can reveal it again after confirming it’s you."
                    : "Keep this key private. Anyone with it can read the library as you."}
                </p>
                <code>{secret}</code>
                <button
                  className="btn"
                  onClick={() => {
                    void Promise.resolve()
                      .then(() => navigator.clipboard.writeText(secret))
                      .then(
                        () => {
                          setCopy("Copied");
                        },
                        () => {
                          setCopy("Select and copy the key manually.");
                        },
                      );
                  }}
                >
                  {copy === "Copied" ? <Check /> : <Copy />}Copy key
                </button>
                <span role="status">{copy}</span>
                <button className="btn primary" onClick={close}>
                  Done
                </button>
              </>
            ) : modal === "create" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(async () => {
                    const result = await api<{ secret: string }>(
                      "keys",
                      "POST",
                      { name },
                    );
                    reveal(result.secret);
                  });
                }}
              >
                <label>
                  Key name
                  <input
                    placeholder="e.g. Design workstation"
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) => {
                      rename(e.target.value);
                    }}
                  />
                </label>
                <button className="btn primary" disabled={busy || !name.trim()}>
                  Create read-only key
                </button>
              </form>
            ) : modal.action === "rename" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(async () => {
                    await api(`keys/${modal.key.id}`, "PATCH", { name });
                    close();
                  });
                }}
              >
                <label>
                  Key name
                  <input
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) => {
                      rename(e.target.value);
                    }}
                  />
                </label>
                <button
                  className="btn primary"
                  disabled={
                    busy || !name.trim() || name.trim() === modal.key.name
                  }
                >
                  Save name
                </button>
              </form>
            ) : modal.action === "verify" ? (
              session.mode === "preview" ? (
                <>
                  <p>
                    Revealing a key needs a recent sign-in. Confirm the local
                    workspace again to continue.
                  </p>
                  <button
                    className="btn primary"
                    disabled={busy}
                    onClick={() => {
                      void (async () => {
                        try {
                          await api("preview", "POST");
                        } catch {
                          fail("Could not confirm. Please try again.");
                          return;
                        }
                        await showKey(modal.key);
                      })();
                    }}
                  >
                    Confirm and reveal
                  </button>
                </>
              ) : (
                <>
                  <p>
                    Revealing a key needs a recent sign-in. OSSI Central lets a
                    browser you trust straight through and asks for your
                    authenticator code otherwise.
                  </p>
                  {providers
                    .filter(
                      (p) =>
                        !modal.provider || p.toLowerCase() === modal.provider,
                    )
                    .map((p) => (
                      <button
                        key={p}
                        className="btn primary"
                        onClick={() => {
                          verifyThenShow(modal.key, p);
                        }}
                      >
                        Continue with {p}
                        <ArrowUpRight />
                      </button>
                    ))}
                </>
              )
            ) : modal.action === "unavailable" ? (
              <>
                <p>
                  <b>{modal.key.name}</b> was created before keys could be
                  revealed, so only its last characters are stored. Create a new
                  key if you lost this one, then revoke it.
                </p>
                <button className="btn primary" onClick={close}>
                  Done
                </button>
              </>
            ) : (
              <>
                <p>
                  Clients using <b>{modal.key.name}</b> will immediately lose
                  access. This cannot be undone.
                </p>
                <button
                  className="btn bad"
                  disabled={busy}
                  onClick={() => {
                    void act(async () => {
                      await api(`keys/${modal.key.id}`, "DELETE");
                      close();
                    });
                  }}
                >
                  Confirm revocation
                </button>
              </>
            )}
            {alert}
          </div>
        </Dialog>
      )}
    </main>
  );
}
