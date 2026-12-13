#!/usr/bin/env bash
set -euo pipefail
# Installed on the host by setup-deploy.sh, never evaluated from SSH stdin.
if [[ ${SSH_ORIGINAL_COMMAND:-} == check ]]; then
  docker info >/dev/null
  exit 0
fi
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy[[:space:]]([0-9a-f]{40})$ ]] || exit 64
sha=${BASH_REMATCH[1]}
exec 9>/run/lock/open-design-deploy.lock
flock -n 9
loaded=$(docker load)
[[ "$loaded" == "Loaded image: open-design:$sha" ]]

# Only replace this app, including the original Compose service on first deploy.
current=$(docker ps -q --filter label=dk.ossidev.open-design=production)
legacy=$(docker ps -q --filter label=com.docker.compose.project=open-design \
  --filter label=com.docker.compose.service=open-design)
if [[ -n "$legacy" && -n "$current" ]]; then
  echo "Multiple Open Design services running; refusing cutover." >&2
  exit 1
fi
previous=${current:-$legacy}
[[ "$previous" != *$'\n'* ]]
next=$(docker create --name "open-design-${sha:0:12}-$$" \
  --label dk.ossidev.open-design=production \
  --mount type=volume,source=open_design_console,target=/app/.local \
  -p 127.0.0.1:8787:8787 "open-design:$sha")

rollback() {
  echo "Deployment failed; restoring previous service." >&2
  docker rm -f "$next" || true
  if [[ -n "$previous" ]]; then docker start "$previous"; fi
}
trap rollback EXIT
if [[ -n "$previous" ]]; then docker stop "$previous"; fi
docker start "$next"
probe() {
  curl -fsS --retry 8 --retry-all-errors --retry-delay 2 --max-time 8 "$1"
}
probe http://127.0.0.1:8787/ready | grep -F '"ok":true'
probe https://design.ossidev.dk/ready | grep -F '"ok":true'
probe https://design.ossidev.dk/ | grep -F 'Open Design'
docker update --restart unless-stopped "$next"
trap - EXIT

# Keep the legacy Compose container and its database intact.
if [[ -n "$current" ]]; then
  old_image=$(docker inspect -f '{{.Config.Image}}' "$current")
  docker rm "$current"
  if [[ "$old_image" != "open-design:$sha" ]]; then
    docker image rm "$old_image" || echo "Previous image still in use." >&2
  fi
fi
