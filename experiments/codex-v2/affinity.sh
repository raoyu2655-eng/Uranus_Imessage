#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
node --test affinity.test.mjs
asU=(sudo -H -u uranus-ai --)
dir=$("${asU[@]}" mktemp -d /tmp/u-affinity.XXXXXXXX)
trap '"${asU[@]}" rm -rf -- "$dir"' EXIT
for f in affinity.mjs codex-v2.mjs;do
  "${asU[@]}" tee "$dir/$f" <"$f" >/dev/null
done
"${asU[@]}" bash -s -- "$dir" <<'SCRIPT'
set -euo pipefail
cd "$1"
umask 077
cp /opt/uranus-ai/app/server/src/codex-auth.mjs .
cp /opt/uranus-ai/app/server/src/codex-chat.mjs prompt.mjs
node --check prompt.mjs
node --check codex-auth.mjs
mkdir session
codex --version
SCRIPT
read -rp '最多 3 次 gpt-6-astra 合成请求，消耗 Codex 额度。输入 yes 继续 ' answer
[[ "$answer" == yes ]] || exit 0
"${asU[@]}" bash -c 'cd "$1" && export URANUS_CODEX_BIN="$(command -v codex)" URANUS_CODEX_CWD="$PWD/session" && node affinity.mjs' _ "$dir"
