import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
} from "lucide-react";
import "./console.css";

export const consolePages = [
  "#console",
  "#keys",
  "#requests",
  "#verify",
  "#login-error",
];
type Session = {
  mode: "central" | "preview" | "unavailable";
  name: string | null;
};
type Key = {
  id: string;
  name: string;
  suffix: string;
  created: number;
  revoked: number | null;
  lastUsed: number | null;
  calls: number;
};
type RequestRow = {
  id: number;
  at: number;
  name: string;
  operation: string;
  status: number;
  duration: number;
};
type Data = {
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
  ["#console", "Dashboard", LayoutDashboard],
  ["#keys", "API keys", KeyRound],
  ["#requests", "Requests", Activity],
] as const;

class Expired extends Error {}
async function api<T>(path: string, method = "GET", body?: object) {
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
  if (!response.ok) throw new Error("Request failed");
  return (await response.json()) as T;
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
              </td>
              <td>{r.name}</td>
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
function Overview({ data }: { data: Data }) {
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
  const [data, setData] = useState<Data>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [revision, reload] = useState(0);
  const [modal, open] = useState<"create" | Key>();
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
    choose("");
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
  async function act(action: () => Promise<void>) {
    fail("");
    wait(true);
    try {
      await action();
      refresh();
    } catch (e) {
      if (e instanceof Expired) {
        close();
        setSession(undefined);
        refresh();
      } else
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
              {["Google", "GitHub", "Discord"].map((p) => (
                <a
                  key={p}
                  href={`/api/login/${p.toLowerCase()}`}
                  className="btn"
                >
                  Continue with {p}
                  <ArrowUpRight />
                </a>
              ))}
            </>
          )}
          {alert}
        </div>
        <div className="auth-art" aria-hidden="true">
          Open Design
        </div>
      </main>
    );
  return (
    <main className="wrap console">
      <aside>
        <div className="identity">
          <span>{session.name.slice(0, 1).toUpperCase()}</span>
          {session.name}
        </div>
        <div className="links">
          {links.map(([url, label, Icon]) => (
            <a
              key={url}
              aria-current={
                page === url || (!requests && !keys && url === "#console")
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
          <h1>{keys ? "API keys" : requests ? "Requests" : "Dashboard"}</h1>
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
                    <button
                      className="btn bad"
                      disabled={busy}
                      onClick={() => {
                        open(k);
                      }}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))
            )}
          </>
        ) : requests ? (
          <>
            <p>
              Authenticated MCP traffic, including connection and tool
              discovery. Status is the HTTP response.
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
            secret
              ? "Save your API key"
              : modal === "create"
                ? "Create API key"
                : "Revoke key?"
          }
          close={() => {
            if (!busy) close();
          }}
        >
          <div className="keyform">
            {secret ? (
              <>
                <p>
                  This key won’t be shown again. Save it in your client’s secret
                  store.
                </p>
                <code>{secret}</code>
                <button
                  className="btn"
                  onClick={() => {
                    void navigator.clipboard.writeText(secret).then(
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
            ) : (
              <>
                <p>
                  Clients using <b>{modal.name}</b> will immediately lose
                  access. This cannot be undone.
                </p>
                <button
                  className="btn bad"
                  disabled={busy}
                  onClick={() => {
                    void act(async () => {
                      await api(`keys/${modal.id}`, "DELETE");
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
