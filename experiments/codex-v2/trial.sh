#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mode=${1:---mock}
[[ "$mode" == --mock || "$mode" == --live || "$mode" == --compare || "$mode" == --matrix || "$mode" == --pair || "$mode" == --dynamic || "$mode" == --web ]] || exit 2
if [[ "$mode" == --dynamic ]];then
  read -rp '使用默认工具配置，2 次合成时间和记忆更新测试，会消耗 Codex 额度。输入 yes 继续 ' answer
  [[ "$answer" == yes ]] || exit 0
elif [[ "$mode" == --pair ]];then
  read -rp '同一临时线程 2 次真实请求，含合成资料，使用默认工具配置，消耗 Codex 额度。输入 yes 继续 ' answer
  [[ "$answer" == yes ]] || exit 0
elif [[ "$mode" == --matrix ]];then
  read -rp '4 次真实 V2 短请求，比较精简配置和默认工具配置，均为只读沙箱，会消耗额度。输入 yes 继续 ' answer
  [[ "$answer" == yes ]] || exit 0
elif [[ "$mode" == --compare ]];then
  read -rp '原版和 V2 各两次相同合成请求，共 4 次，会消耗 Codex 额度。输入 yes 继续 ' answer
  [[ "$answer" == yes ]] || exit 0
elif [[ "$mode" == --live ]];then
  read -rp '两次合成短请求会消耗 Codex 账号额度。输入 yes 继续 ' answer
  [[ "$answer" == yes ]] || exit 0
fi
asU=(sudo -H -u uranus-ai --)
dir=$("${asU[@]}" mktemp -d /tmp/u-codex-v2.XXXXXXXX)
trap '"${asU[@]}" rm -rf -- "$dir"' EXIT
for file in provider-mode.jsx web-stage.mjs web-check.mjs dynamic-live.mjs render-stage.mjs dynamic.mjs history.mjs sessions.mjs session-check.mjs codex-v2.mjs stage.mjs hook.txt trial-run.mjs pair.mjs matrix.mjs compare.mjs fake-cli.mjs;do
  "${asU[@]}" tee "$dir/$file" < "$file" >/dev/null
done
"${asU[@]}" bash -s -- "$dir" "$mode" <<'SCRIPT'
set -euo pipefail
cd "$1"
umask 077
cp /opt/uranus-ai/app/server/src/{codex-chat.mjs,codex-auth.mjs,llm.js} .
node stage.mjs
node --check llm.preview.mjs
node --check trial.mjs
if [[ "$2" == --mock || "$2" == --web ]];then
  cp /opt/uranus-ai/app/server/src/{prompt.js,imessage.js} .
  node render-stage.mjs
  node --check prompt.preview.mjs
  node --check imessage.preview.mjs
  if [[ "$2" == --web ]];then
    cp /opt/uranus-ai/app/server/src/config.js .
    cp /opt/uranus-ai/app/client/src/panels/api.jsx .
    node web-stage.mjs
    node --check config.preview.mjs
    node web-check.mjs /opt/uranus-ai/app/client
  fi
  chmod 700 fake-cli.mjs
  export URANUS_CODEX_BIN="$PWD/fake-cli.mjs"
  grep -q 'process.env.URANUS_CODEX_BIN' codex-auth.mjs
  export HOME="$PWD" CODEX_HOME="$PWD/mock-home"
else
  command -v codex >/dev/null
  export URANUS_CODEX_BIN="$(command -v codex)"
fi
export URANUS_CODEX_CWD="$PWD/session"
mkdir session
echo "U isolated trial $2"
case "$2" in
  --dynamic) node dynamic-live.mjs ;;
  --pair) node pair.mjs ;;
  --matrix) node matrix.mjs ;;
  --compare) node compare.mjs ;;
  --mock|--web) node trial-run.mjs "$2"; node session-check.mjs ;;
  *) node trial-run.mjs "$2" ;;
esac
SCRIPT
