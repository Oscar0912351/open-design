import { useState, useEffect, useRef } from "react";
import { ArrowRight, ArrowLeft, Check } from "lucide-react";
import {
  clients,
  preferredClient,
  ClientSelect,
  Snippet,
  CopyButton,
  type Client,
} from "./shared";
import { briefs } from "./Landing";
import { api, type Session, type Data } from "./Console";
function Configuration({
  client,
  keyValue,
}: {
  client: Client;
  keyValue: string;
}) {
  const [visible, reveal] = useState(false);
  const mask = visible ? "" : keyValue;
  const key = keyValue || "od_YOUR_KEY";
  const url = location.origin + "/mcp";
  const bearer = `Bearer ${key}`;
  const codex = `[mcp_servers.open-design]\nurl = "${url}"\nhttp_headers = { Authorization = "${bearer}" }`;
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
    <>
      {keyValue && (
        <div className="row mask-row">
          <small>
            Copy includes the full key. Keep it out of shared files.
          </small>
          <button
            className="btn"
            aria-pressed={visible}
            onClick={() => {
              reveal(!visible);
            }}
          >
            {visible ? "Hide key" : "Show key"}
          </button>
        </div>
      )}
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
              <code>{mask ? "Bearer od_••••••••" : bearer}</code>
              <CopyButton text={bearer} label="Copy header value" icon />
            </dd>
          </dl>
          <p>From a terminal, the Devin CLI does the same:</p>
          <Snippet
            mask={mask}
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
          <Snippet
            mask={mask}
            label="mcp.json"
            text={json("mcpServers")}
            code
          />
        </>
      )}
      {client === "Claude Code" && (
        <>
          <p>Run this once in a terminal.</p>
          <Snippet
            mask={mask}
            label="Terminal"
            text={`claude mcp add --transport http open-design ${url} --header "Authorization: ${bearer}"`}
          />
        </>
      )}
      {client === "Codex / ChatGPT" && (
        <>
          <p>
            In the ChatGPT app, open <b>Settings</b>, then <b>MCP servers</b>,
            then <b>Add server</b>. The Codex CLI and the IDE extension read the
            same entry, so add the server once.
          </p>
          <Snippet mask={mask} label="config.toml" text={codex} code />
          <p>
            ChatGPT on the web does not read this file, and its plugins do not
            accept an API key. Use Codex inside the ChatGPT app.
          </p>
        </>
      )}
      {client === "VS Code" && (
        <>
          <p>
            Add the server to <code>.vscode/mcp.json</code> in your workspace.
          </p>
          <Snippet
            mask={mask}
            label=".vscode/mcp.json"
            text={json("servers", "http")}
            code
          />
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
              <code>Authorization: {mask ? "Bearer od_••••••••" : bearer}</code>
              <CopyButton
                text={`Authorization: ${bearer}`}
                label="Copy header"
                icon
              />
            </dd>
          </dl>
          <p>Most clients that read a JSON config accept this shape:</p>
          <Snippet
            mask={mask}
            label="MCP config"
            text={json("mcpServers")}
            code
          />
        </>
      )}
    </>
  );
}
function VisualTest({ prompt, keyId }: { prompt: string; keyId: string }) {
  const [status, set] = useState("");
  const [busy, wait] = useState(false);
  async function check() {
    wait(true);
    try {
      const data = await api<Data>("console?key=" + encodeURIComponent(keyId));
      const key = data.keys.find((k) => k.id === keyId);
      const request = data.history[0];
      set(
        !key || key.revoked
          ? "This key is no longer active."
          : request
            ? "Last authenticated request · " +
              request.operation +
              " · HTTP " +
              String(request.status) +
              " · " +
              new Date(request.at).toLocaleString("en-GB")
            : "No requests yet. Reload the server in your client and try again.",
      );
    } catch {
      set("Couldn’t load activity. Open the console to check your sign-in.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <h2>Can your agent see the references?</h2>
      <p>
        Reload Open Design in your client. Look for{" "}
        <code>suggest_directions</code>, <code>explore_elements</code> and{" "}
        <code>inspect_elements</code>. Send this in a fresh chat.
      </p>
      <Snippet label="Test prompt" text={prompt} />
      {keyId && (
        <>
          <button
            className="btn"
            disabled={busy}
            onClick={() => {
              void check();
            }}
          >
            {busy ? "Checking…" : "Check key activity"}
          </button>
          <p role="status">{status}</p>
        </>
      )}
      <p>
        Look for an image and a description that matches it. An HTTP response
        alone can’t confirm that the model sees images.
      </p>
      <details>
        <summary>Troubleshoot the connection</summary>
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
      </details>
    </>
  );
}

export function Connect({ params }: { params: URLSearchParams }) {
  const [step, go] = useState(params.get("step") === "setup" ? 1 : 0);
  const [client, choose] = useState<Client>(() => preferredClient());
  const [entered, enter] = useState("");
  const [keyId, setId] = useState("");
  const [name, rename] = useState("");
  const [session, setSession] = useState<Session>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const top = useRef<HTMLHeadingElement>(null);
  const selected = briefs[Number(params.get("brief"))] ?? briefs[0];
  const ref = selected.ids.find((id) => id === params.get("ref"));
  const prompt = ref
    ? "Use Open Design to call inspect_elements on " +
      ref +
      " with view 'crop'. Find similar work with explore_elements using that ID as 'like'. Show the images and explain how you’d adapt the layout for this brief without copying it: " +
      selected.name +
      "."
    : "Use Open Design to call suggest_directions for this brief: " +
      selected.name +
      ". Show the directions, pick one and explain why. Use inspect_elements on its first reference. Describe what you see in the images. If you only receive text, say so.";
  const pasted = entered.trim().replace(/^Bearer\s+/i, "");
  const valid = /^od_[\w-]{43}$/.test(pasted);
  const requested = params.get("client");
  useEffect(() => {
    if (requested) {
      const match = clients.find((c) => c === requested);
      if (match) choose(match);
    }
  }, [requested]);
  useEffect(() => {
    if (step !== 1) return;
    let active = true;
    void api<Session>("session")
      .then((user) => {
        if (active) setSession(user);
      })
      .catch(() => {
        if (active) fail("Couldn’t check your sign-in. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [step]);
  function move(i: number) {
    go(i);
    fail("");
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }
  async function create() {
    wait(true);
    fail("");
    try {
      const result = await api<{ id: string; secret: string }>("keys", "POST", {
        name: name.trim() || client,
      });
      enter(result.secret);
      setId(result.id);
    } catch {
      fail("Couldn’t create a key. Check your console sign-in or try again.");
      setSession(undefined);
    } finally {
      wait(false);
    }
  }
  function signIn() {
    const next = new URLSearchParams();
    next.set("brief", String(briefs.indexOf(selected)));
    if (ref) next.set("ref", ref);
    next.set("step", "setup");
    next.set("client", client);
    try {
      sessionStorage.setItem("od-resume", "#connect?" + next.toString());
    } catch {
      fail("Return to MCP setup after signing in.");
    }
  }
  return (
    <main className="wrap connect">
      <div>
        <h1 ref={top} tabIndex={-1}>
          Connect
          <br />
          <em>your agent.</em>
        </h1>
        <ol className="steps">
          {["Client", "Setup", "Visual test"].map((label, i) => (
            <li key={label} aria-current={step === i ? "step" : undefined}>
              <button
                disabled={busy || i >= step}
                onClick={() => {
                  move(i);
                }}
              >
                {i < step ? <Check /> : "0" + String(i + 1)} {label}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <section className="setup-panel">
        {step === 0 ? (
          <>
            <h2>Which client do you use?</h2>
            <p>
              Choose where your agent will look at the references. Your client
              needs to pass images to a vision model.
            </p>
            <ClientSelect client={client} choose={choose} />
            <div className="brief-summary">
              {ref && (
                <img
                  src={"/api/samples/" + ref + "/original"}
                  alt="Selected reference"
                />
              )}
              <small>
                Example brief / {selected.name}
                {ref ? " · " + ref : ""}
              </small>
            </div>
          </>
        ) : step === 1 ? (
          <>
            <h2>Connect {client}</h2>
            <p>
              Create a read-only key for this client or use an existing key.
              Keep your configuration private.
            </p>
            {!keyId && (
              <>
                {session?.name ? (
                  <form
                    className="connect-key"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void create();
                    }}
                  >
                    <label className="key">
                      <span>Key name</span>
                      <input
                        placeholder={client}
                        maxLength={60}
                        value={name}
                        onChange={(e) => {
                          rename(e.target.value);
                        }}
                      />
                    </label>
                    <button className="btn primary" disabled={busy || !!pasted}>
                      {busy ? "Creating…" : "Create key"}
                    </button>
                  </form>
                ) : session || error ? (
                  <a className="btn" href="#console" onClick={signIn}>
                    Sign in to create a key <ArrowRight />
                  </a>
                ) : (
                  <p role="status">Checking sign-in…</p>
                )}
                {error && (
                  <p role="alert" className="bad">
                    {error}
                  </p>
                )}
                <label className="key existing">
                  <span>Existing key</span>
                  <input
                    autoComplete="off"
                    type="password"
                    placeholder="od_…"
                    disabled={busy}
                    spellCheck={false}
                    value={entered}
                    aria-invalid={!!pasted && !valid}
                    aria-describedby="key-status"
                    onChange={(e) => {
                      enter(e.target.value);
                    }}
                  />
                </label>
                <small
                  id="key-status"
                  role="status"
                  className={!pasted ? "" : valid ? "good" : "bad"}
                >
                  {!pasted
                    ? "Preview only. Replace od_YOUR_KEY before installing."
                    : valid
                      ? "Key format accepted. Configuration updated."
                      : "Expected a 46-character key starting with od_."}
                </small>
              </>
            )}
            {keyId && (
              <div className="created">
                <strong>Copy and save your key now</strong>
                <p>You won’t see it again after leaving setup.</p>
                <CopyButton text={pasted} label="Copy key" />
              </div>
            )}
            <hr />
            <Configuration
              key={valid ? "key" : "preview"}
              client={client}
              keyValue={valid ? pasted : ""}
            />
          </>
        ) : (
          <VisualTest keyId={keyId} prompt={prompt} />
        )}
        <div className="row setup-actions">
          {step === 0 ? (
            <a href="#">
              <ArrowLeft /> Home
            </a>
          ) : (
            <button
              disabled={busy}
              onClick={() => {
                move(step - 1);
              }}
            >
              <ArrowLeft /> Back
            </button>
          )}
          {step === 2 ? (
            <a href="#console" className="btn primary">
              Open console <ArrowRight />
            </a>
          ) : (
            <button
              className="btn primary"
              disabled={busy || (step === 1 && !!pasted && !valid)}
              onClick={() => {
                move(step + 1);
              }}
            >
              {step === 0 ? "Continue" : "Visual test"} <ArrowRight />
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
