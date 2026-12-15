#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mode=${1:---check}
case "$mode" in --apply|--rollback|--check|--diagnose|--undo-diagnose|--refresh|--undo-refresh|--window|--window-check|--undo-window|--window-fix|--window-fix-check|--undo-window-fix|--memory|--memory-check|--undo-memory|--errors|--errors-check|--undo-errors|--placement|--placement-check|--undo-placement|--continuity|--continuity-check|--undo-continuity|--budget|--budget-check|--undo-budget|--delta|--delta-check|--undo-delta|--menu|--menu-check|--undo-menu|--recent|--recent-check|--undo-recent|--notes|--notes-check|--undo-notes) ;; *) exit 2;; esac
asU=(sudo -H -u uranus-ai --)
if [[ $mode != --check && $mode != --window-check && $mode != --window-fix-check && $mode != --memory-check && $mode != --errors-check && $mode != --placement-check && $mode != --continuity-check && $mode != --budget-check && $mode != --delta-check && $mode != --menu-check && $mode != --recent-check && $mode != --notes-check ]]; then
  unit=uranus-ai.service
  [[ $(sudo systemctl show "$unit" -p User --value) == uranus-ai ]] || { echo 'Unexpected service user; no changes'; exit 1; }
  if sudo systemctl is-active --quiet "$unit";then
    pid=$(sudo systemctl show "$unit" -p MainPID --value)
    cwd=$(sudo readlink -f "/proc/$pid/cwd")
    [[ "$cwd" == /opt/uranus-ai/app || "$cwd" == /opt/uranus-ai/app/server ]] || { echo 'Service path mismatch'; exit 1; }
  elif [[ $mode != --rollback ]];then
    echo 'U service not active; no changes'; exit 1
  fi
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
  if [[ $mode == --apply || $mode == --diagnose || $mode == --refresh || $mode == --window || $mode == --window-fix || $mode == --memory || $mode == --errors || $mode == --placement || $mode == --continuity || $mode == --budget || $mode == --delta || $mode == --menu || $mode == --recent || $mode == --notes ]];then health || { echo 'STOP: no files replaced, U not restarted';exit 1; };fi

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
if [[ "$mode" != --check && $mode != --window-check && $mode != --window-fix-check && $mode != --memory-check && $mode != --errors-check && $mode != --placement-check && $mode != --continuity-check && $mode != --budget-check && $mode != --delta-check && $mode != --menu-check && $mode != --recent-check && $mode != --notes-check ]];then
  action="替换 U 代码和前端"
  if [[ $mode == *diagnose ]];then action="仅更新 U 的会话诊断模块";fi
  if [[ $mode == *refresh ]];then action="仅更新 U 的 Codex 会话和适配模块";fi
  if [[ $mode == --window || $mode == --window-fix || $mode == --memory || $mode == --errors || $mode == --placement || $mode == --continuity || $mode == --budget || $mode == --delta || $mode == --menu || $mode == --recent || $mode == --notes ]];then
    stage "${mode}-check"
    "${asU[@]}" rm -rf -- "$dir/window"
    action="启用临时线程窗口更新（最多续用两轮，自动裁剪的旧消息和旧召回仍可能被模型看到）"
    if [[ $mode == --memory ]];then action="更新记忆校验（旧召回仍可能在临时线程中可见）";fi
    if [[ $mode == --errors ]];then action="仅增加 V2 脱敏错误分类";fi
    if [[ $mode == --placement ]];then action="更新 V2 注入位置校验";fi
    if [[ $mode == --continuity ]];then action="更新存档校验与尾部上限，旧窗口内容仍可能在临时线程中可见";fi
    if [[ $mode == --budget ]];then action="启用 60 分钟空闲保留和动态续用，临时线程可能保留更多旧消息和旧召回";fi
    if [[ $mode == --delta ]];then action="启用增量更新（含 60 分钟空闲与动态续用），旧消息可能仍在临时线程中可见";fi
    if [[ $mode == --menu ]];then action="启用麦当劳提示增量替换，旧菜单可能仍在临时线程内";fi
    if [[ $mode == --recent ]];then action="启用近期记忆自然过期校验，旧内容仍可能留在临时线程中";fi
    if [[ $mode == --notes ]];then action="启用备忘录与日记来源校验，旧内容仍可能留在临时线程内";fi
  elif [[ $mode == --undo-notes ]];then action="还原备忘录与日记更新前的模块"
  elif [[ $mode == --undo-recent ]];then action="还原本次近期记忆补丁"
  elif [[ $mode == --undo-menu ]];then action="恢复本次菜单更新前的模块"
  elif [[ $mode == --undo-delta ]];then action="还原本次增量更新前的模块"
  elif [[ $mode == --undo-budget ]];then action="恢复 2 分钟空闲和两轮续用上限"
  elif [[ $mode == --undo-continuity ]];then action="撤销存档校验与尾部上限更新"
  elif [[ $mode == --undo-placement ]];then action="撤销注入位置校验更新"
  elif [[ $mode == --undo-errors ]];then action="撤销 V2 错误分类"
  elif [[ $mode == --undo-memory ]];then action="撤销记忆校验更新"
  elif [[ $mode == --undo-window-fix ]];then action="撤销本次窗口补丁";
  elif [[ $mode == --undo-window ]];then action="恢复严格模式";fi
  read -rp "$mode 会${action}并重启 U，可能中断聊天。输入 yes 继续 " confirm
  [[ $confirm == yes ]] || exit 0
fi
stage "$mode"
if [[ "$mode" == --check || "$mode" == --window-check || "$mode" == --window-fix-check || "$mode" == --memory-check || "$mode" == --errors-check || "$mode" == --placement-check || $mode == --continuity-check || $mode == --budget-check || $mode == --delta-check || $mode == --menu-check || $mode == --recent-check || $mode == --notes-check ]];then echo 'CHECK ONLY: U unchanged'; exit 0;fi
restart(){
  sudo systemctl restart "$unit" || return 1
  for i in {1..30};do
    if health >/dev/null 2>&1;then sleep 2; health && sudo systemctl is-active --quiet "$unit" && return 0;fi
    sleep 1
  done
  health || true
  return 1
}
if restart;then echo "PASS $mode U healthy";exit 0;fi
if [[ "$mode" == --diagnose || "$mode" == --refresh || "$mode" == --window || "$mode" == --window-fix || "$mode" == --memory || "$mode" == --errors || "$mode" == --placement || $mode == --continuity || $mode == --budget || $mode == --delta || $mode == --menu || $mode == --recent || $mode == --notes ]];then
  echo 'Health check failed. Restoring previous module.'
  stage "--undo-${mode#--}"
  restart && echo 'Previous U restored and healthy'
elif [[ "$mode" == --apply ]];then
  echo 'Health check failed. Restoring previous version.'
  stage --rollback
  restart && echo 'Previous U restored and healthy'
fi
exit 1
