#!/usr/bin/env bash
set -euo pipefail
umask 077
repo=Oscar0912351/open-design
host=207.180.234.72
admin="$HOME/.ssh/id_ed25519_contabo_passwordless"
script="$(dirname "$0")/deploy.sh"
[[ -r "$admin" && -r "$script" ]]
[[ $(gh repo view "$repo" --json viewerPermission --jq .viewerPermission) == ADMIN ]]
names=$(gh secret list -R "$repo" --json name --jq '.[].name')
if grep -Eq '^TRADER_SSH_(HOST|USER|KEY|HOST_KEY)$' <<<"$names"; then
  echo "Existing SSH configuration found; refusing to overwrite." >&2
  exit 1
fi
pin=$(ssh-keygen -F "$host" -f "$HOME/.ssh/known_hosts" |
  awk -v host="$host" '$2=="ssh-ed25519" {print host, $2, $3}')
[[ -n "$pin" && "$pin" != *$'\n'* ]] || {
  echo "Expected one trusted Ed25519 host key." >&2
  exit 1
}
bash -n <(tr -d '\r' < "$script")
if [[ ${1:-} != --apply ]]; then
  echo "Preflight OK. Use --apply to install the restricted key and set Actions secrets."
  exit 0
fi

tmp=$(mktemp -d "$HOME/.ssh/open-design.XXXXXXXX")
trap 'rm -f "$tmp/key" "$tmp/key.pub" "$tmp/hosts"; rmdir "$tmp"' EXIT
printf '%s\n' "$pin" > "$tmp/hosts"
opts=(-o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes
  -o ConnectTimeout=15 -o HostKeyAlgorithms=ssh-ed25519 -o UserKnownHostsFile="$tmp/hosts")
remote=(ssh "${opts[@]}" -i "$admin" "root@$host")
handler=/usr/local/sbin/open-design-deploy
"${remote[@]}" 'set -eu; command -v flock curl docker >/dev/null; docker info >/dev/null
  test ! -e /usr/local/sbin/open-design-deploy
  test -f ~/.ssh/authorized_keys
  ! grep -q "open-design-actions$" ~/.ssh/authorized_keys'
ssh-keygen -q -t ed25519 -N '' -C open-design-actions -f "$tmp/key"
tr -d '\r' < "$script" | "${remote[@]}" \
  "set -euC; umask 077; cat > $handler; bash -n $handler; chmod 700 $handler"
printf '\nrestrict,command="%s" %s\n' "$handler" "$(cat "$tmp/key.pub")" |
  "${remote[@]}" 'cat >> ~/.ssh/authorized_keys'
ssh "${opts[@]}" -o IdentityAgent=none -i "$tmp/key" "root@$host" check
printf '%s\n' "$pin" | gh secret set TRADER_SSH_HOST_KEY -R "$repo"
gh secret set TRADER_SSH_KEY -R "$repo" < "$tmp/key"
names=$(gh secret list -R "$repo" --json name --jq '.[].name')
grep -Fxq TRADER_SSH_HOST_KEY <<<"$names"
grep -Fxq TRADER_SSH_KEY <<<"$names"
echo "Restricted deploy access verified; both Actions secrets are present."
