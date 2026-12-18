#!/usr/bin/env bash
# 実際の Tauri アプリ（Linux 版）を仮想ディスプレイ上で起動し、tauri-driver で操作して確認する。
# 前提: libwebkit2gtk-4.1-dev などの Tauri の Linux 向けパッケージ、webkit2gtk-driver、xvfb、
#       cargo install tauri-driver --locked
# ワークスペースとデータ領域は一時フォルダに作るので、手元のデータには触れない。
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

if [[ "${1:-}" != "--no-build" ]]; then
  npx tauri build --debug --no-bundle
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cp -r samples "$tmp/ws"
cp samples/programming/images/stack.png "$tmp/outside.png"
data="$tmp/xdg/io.github.horohoro-dev.ebbmark"
mkdir -p "$data"
printf '{"version":1,"workspacePath":"%s","newPerDay":20}' "$tmp/ws" > "$data/settings.json"

export XDG_DATA_HOME="$tmp/xdg"
export EBBMARK_APP="$PWD/src-tauri/target/debug/ebbmark"
export EBBMARK_WS="$tmp/ws"
export EBBMARK_DATA="$data"
export EBBMARK_OUTSIDE="$tmp/outside.png"

xvfb-run -a -s "-screen 0 1280x900x24" bash -c '
  tauri-driver > "$XDG_DATA_HOME/../tauri-driver.log" 2>&1 &
  driver=$!
  sleep 2
  status=0
  node e2e/tauri.e2e.cjs || status=$?
  kill $driver
  exit $status
'
