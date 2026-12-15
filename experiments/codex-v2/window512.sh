#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mode=${1:---check}
[[ $mode == --check || $mode == --probe || $mode == --live ]] || exit 2
node --test window512.test.mjs
asU=(sudo -H -u uranus-ai --)
dir=$("${asU[@]}" mktemp -d /tmp/u-window512.XXXXXXXX)
trap '"${asU[@]}" rm -rf -- "$dir"' EXIT
for f in window512.mjs affinity.mjs codex-v2.mjs failure.mjs;do
  "${asU[@]}" tee "$dir/$f" <"$f" >/dev/null
done
"${asU[@]}" bash -c '
set -euo pipefail
umask 077
cd "$1"
mkdir codex-session session
cp /opt/uranus-ai/app/server/src/codex-session/lifecycle.mjs codex-session/
cp /opt/uranus-ai/app/server/src/codex-auth.mjs .
export URANUS_CODEX_BIN="$(command -v codex)" URANUS_CODEX_CWD="$PWD/session"
codex --version
node window512.mjs --check
if [[ $2 != --check ]];then exec node window512.mjs "$2";fi
' _ "$dir" "$mode"
