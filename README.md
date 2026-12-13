# Open Design

The project root contains the React site, sample library, account console and
read-only MCP server. Use Node 24.19 or later in the Node 24 line.

## Local preview

Run `npm ci` and `npm run preview`. Open `http://127.0.0.1:18975/`, then
**Open console → Open local workspace**. This explicitly local, shared test
identity is not an OSSI account. Do not expose the preview through a proxy.
Use `PORT` to change the loopback port.

Create a key per client and store the one-time value in the client's private
settings. Use Streamable HTTP at `/mcp` with `Authorization: Bearer <key>`.
The console counts authenticated HTTP requests including initialization.
HTTP 200 does not imply tool success or model vision support. Browser activity
in the public sample gallery does not generate MCP requests.

`npm run demo` is a separate MCP-only fixture server for the blind vision
protocol. It does not use account keys or serve the console.

## Central mode

`npm start` requires `OPEN_DESIGN_ORIGIN=https://design.ossidev.dk`.
The process binds to loopback; HTTPS termination must preserve the original
Host header. Central owns the `/oauth-callback` registration for `open-design`
(`ossi-opendesign`). Login uses PKCE, state, Central 2FA when requested,
and an authenticated Central profile check. Only admins with a complete
profile and current terms can sign in. Local sessions last 15 minutes and
are lost on restart. Logging out of Open Design does not revoke agent keys.

Single-process storage: persist and privately back up `.local/console.sqlite`
using a SQLite-aware backup. Preview uses `.local/preview.sqlite` instead.
The database contains key digests, names, suffixes and request metadata.
History is retained until an operator implements a retention policy.
No legacy database, logs, assets or keys are imported.

The gallery is public sample data only. Never point the public sample routes
at a private catalog. Production rollout is pending a real Central sign-in
test, storage/backup review and explicit deployment approval.

## Checks

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
The Central contract tests use a local provider double; no production calls.
