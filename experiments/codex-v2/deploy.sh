#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mode=${1:---check}
case "$mode" in --apply|--rollback|--check) ;; *) exit 2;; esac
asU=(sudo -H -u uranus-ai --)
if [[ $mode != --check ]]; then
  unit=uranus-ai.service
  [[ $(sudo systemctl show "$unit" -p User --value) == uranus-ai ]] || { echo 'Unexpected service user; no changes'; exit 1; }
  if sudo systemctl is-active --quiet "$unit";then
    pid=$(sudo systemctl show "$unit" -p MainPID --value)
    cwd=$(sudo readlink -f "/proc/$pid/cwd")
    [[ "$cwd" == /opt/uranus-ai/app || "$cwd" == /opt/uranus-ai/app/server ]] || { echo 'Service path mismatch'; exit 1; }
  elif [[ $mode != --rollback ]];then
    echo 'U service not active; no changes'; exit 1
  fi
  port=${U_HEALTH_PORT:-8787}
  [[ $port =~ ^[0-9]{1,5}$ ]] || exit 2
  health(){
    curl --noproxy '*' -fsS --max-time 3 "http://127.0.0.1:$port/api/health" 2>/dev/null |
      python3 -c 'import sys,json;r=json.load(sys.stdin);sys.exit(0 if r.get("ok") and r.get("service")=="uranus-imessage" else 1)' 2>/dev/null
  }
  if [[ $mode == --apply ]];then health || { echo 'U health check failed before install';exit 1; };fi

fi
dir=$("${asU[@]}" mktemp -d /tmp/u-v2-install.XXXXXXXX)
trap '"${asU[@]}" rm -rf -- "$dir"' EXIT
for f in deploy.py *.mjs hook.txt provider-mode.jsx;do
  "${asU[@]}" tee "$dir/$f" <"$f" >/dev/null
done
stage(){
  "${asU[@]}" bash -c 'cd "$1" && umask 077 && python3 deploy.py "$2"' _ "$dir" "$1"
}
if [[ "$mode" != --rollback ]];then
  node --test *.test.mjs | tail -n 8
  python3 -B deploy_test.py
fi
if [[ "$mode" != --check ]];then
  read -rp "$mode 会替换 U 代码、前端并重启 U，可能中断聊天。输入 yes 继续 " confirm
  [[ $confirm == yes ]] || exit 0
fi
stage "$mode"
if [[ "$mode" == --check ]];then echo 'CHECK ONLY: U unchanged'; exit 0;fi
restart(){
  sudo systemctl restart "$unit" || return 1
  for i in {1..30};do
    if health;then sleep 2; health && sudo systemctl is-active --quiet "$unit" && return 0;fi
    sleep 1
  done
  return 1
}
if restart;then echo "PASS $mode U healthy";exit 0;fi
if [[ "$mode" == --apply ]];then
  echo 'Health check failed. Restoring previous version.'
  stage --rollback
  restart && echo 'Previous U restored and healthy'
fi
exit 1
