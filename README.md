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
at a private catalog. Real Central sign-in and production backups still need
operator verification.

## Deploy to Contabo

Run `bash scripts/setup-deploy.sh` in Git Bash for a read-only preflight.
Add `--apply` once to install the restricted Open Design SSH command and
set `TRADER_SSH_KEY` and `TRADER_SSH_HOST_KEY` in this repository only.
It requires the local Contabo admin identity, a trusted Ed25519 known_hosts
entry, and GitHub CLI admin access. It refuses existing SSH configuration.
The server runs a fixed copy of `scripts/deploy.sh` at
`/usr/local/sbin/open-design-deploy`; changes to that file require separate
admin review and installation. The key permits `check` and `deploy <sha>`,
not an interactive shell. Treat deploy access as privileged: Docker loads
images and runs application code with access to the console database.
If setup fails after installation, review the `open-design-actions` entry
in root's authorized_keys, the handler and secret names before retrying.
Keep the existing Caddy proxy
from `design.ossidev.dk` to `127.0.0.1:8787`.

Push to `main` or run **Verify and deploy Open Design** manually on `main`.
Pull requests only verify. CI builds and starts the production image before
uploading it. The server replaces only the Open Design app, restoring the
previous container if readiness or public HTTPS checks fail. Expect a short
restart. The first successful switch leaves the legacy Compose app stopped;
do not restart the old stack on the same port. Postgres and assets stay intact.
Back up the `open_design_console` Docker volume separately: it holds the new
SQLite database, shared across releases. Rollback does not undo data changes.

## Checks

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
The Central contract tests use a local provider double; no production calls.
