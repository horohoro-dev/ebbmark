#!/usr/bin/env bash
# Claude Code の Stop フック。.claude/progress.md に未完了の項目（"- [ ]"）が残っていれば、
# 応答の終了を止めて作業を続けさせる。
# 次のどれかに当てはまれば終了を許す。
#   - 未完了の項目がない
#   - progress.md に "BLOCKED:" で始まる行がある（ユーザーの判断や Mac が必要で進めない）
#   - 終了を止めても進捗表と git の状態が変わらないことが 3 回続いた（空回りの防止）
set -euo pipefail

input="$(cat)"
root="$(git -C "${CLAUDE_PROJECT_DIR:-.}" rev-parse --show-toplevel 2>/dev/null || exit 0)"
progress="$root/.claude/progress.md"
[[ -f "$progress" ]] || exit 0

if grep -qE '^BLOCKED:' "$progress"; then exit 0; fi
remaining="$(grep -cE '^\s*- \[ \]' "$progress" || true)"
[[ "${remaining:-0}" -eq 0 ]] && exit 0

# 空回りの検出。状態はリポジトリの外（git ディレクトリ内）に置く
state_dir="$(git -C "$root" rev-parse --git-dir)"
state="$state_dir/ebbmark-stop-hook"
fingerprint="$( { cat "$progress"; git -C "$root" rev-parse HEAD; git -C "$root" status --porcelain; } | sha256sum | cut -d' ' -f1)"
prev_fp=""; count=0
if [[ -f "$state" ]]; then read -r prev_fp count < "$state" || true; fi
if [[ "$fingerprint" == "$prev_fp" ]]; then count=$((count + 1)); else count=0; fi
echo "$fingerprint $count" > "$state"
if [[ "$count" -ge 3 ]]; then exit 0; fi

next="$(grep -m1 -E '^\s*- \[ \]' "$progress" | sed -E 's/^\s*- \[ \] //')"
reason="未完了の項目が ${remaining} 件あります。次の項目: ${next}。ユーザーの確認を待たずに続けてください。ユーザーの判断や Mac が必要で進められない場合は、.claude/progress.md に 'BLOCKED: 理由' の行を書いてから終えてください。"
python3 -c 'import json,sys; print(json.dumps({"decision":"block","reason":sys.argv[1]}, ensure_ascii=False))' "$reason"
