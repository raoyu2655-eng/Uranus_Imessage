#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mode=${1:---check}
case "$mode" in --apply|--undo|--check) ;; *) exit 2;; esac
if [[ $mode != --undo ]];then
  node --test temp-tools.test.mjs mcp-chain.test.mjs
fi
asU=(sudo -H -u uranus-ai --)
unit=uranus-ai.service
stage(){
  "${asU[@]}" bash -c '
    set -euo pipefail
    cd /opt/uranus-ai/app
    base=$PWD
    if [[ -w .. ]];then base=$(dirname "$PWD");fi
    exec 9>>"$base/.u-codex-v2.lock"
    flock -n 9
    tmp=$(mktemp -d /tmp/u-temp-tools.XXXXXXXX)
    trap "rm -rf -- $tmp" EXIT
    cat > "$tmp/temp-tools.mjs"
    node "$tmp/temp-tools.mjs" "$1"
  ' _ "$1" <temp-tools.mjs
}
  health(){
    local current invocation startup=""
    current=$(sudo systemctl show "$unit" -p MainPID --value) || return 1
    [[ $current =~ ^[1-9][0-9]*$ ]] || return 1
    invocation=$(sudo systemctl show "$unit" -p InvocationID --value) || invocation=""
    if [[ -z ${U_HEALTH_PORT:-} && $invocation =~ ^[a-fA-F0-9]{32}$ ]];then
      startup=$(sudo journalctl -u "$unit" "_SYSTEMD_INVOCATION_ID=$invocation" --no-pager -o cat -q \
        -g '^[[:space:]]*→ http://localhost:[0-9]{1,5}[[:space:]]*$' -n 1 2>/dev/null |
        sed -nE 's|^[[:space:]]*→ http://localhost:([0-9]{1,5})[[:space:]]*$|\1|p') || startup=""
    fi
    "${asU[@]}" python3 -I - "$current" "${U_HEALTH_PORT:-}" "$startup" <health.py
  }
restart(){
  sudo systemctl restart "$unit" || return 1
  for i in {1..30};do
    if health >/dev/null 2>&1;then sleep 2; health && sudo systemctl is-active --quiet "$unit" && return 0;fi
    sleep 1
  done
  health || true
  return 1
}

if [[ $mode == --check ]];then stage --check; exit; fi
[[ $(sudo systemctl show "$unit" -p User --value) == uranus-ai ]] || exit 1
if [[ $mode == --apply ]];then
  stage --check
  pid=$(sudo systemctl show "$unit" -p MainPID --value)
  cwd=$(sudo readlink -f "/proc/$pid/cwd")
  [[ "$cwd" == /opt/uranus-ai/app || "$cwd" == /opt/uranus-ai/app/server ]] || exit 1
  health || { echo "STOP U health check failed before install"; exit 1; }
fi
read -rp "$mode 将修改 U 的临时工具续聊逻辑并重启 U，当前聊天可能中断。输入 yes 继续 " confirm
[[ $confirm == yes ]] || exit 0
result=$(stage "$mode")
if [[ $result != CHANGED ]];then echo "$result"; exit 0;fi
if restart;then echo "PASS Temporary tools $mode U healthy"; exit 0;fi
if [[ $mode == --apply ]];then
  echo 'Health check failed. Removing Temporary tools patch.'
  stage --undo
  restart && echo 'Previous adapter restored and U healthy'
fi
exit 1
