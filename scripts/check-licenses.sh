#!/usr/bin/env bash
# 依存のライセンスが MIT で公開するうえで支障のないものだけかを調べる。
# npm は配布物に入る依存（--production）を、Rust はアプリに組み込まれる依存を調べる。
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

allowed_npm='MIT;Apache-2.0;BSD-2-Clause;BSD-3-Clause;ISC;0BSD;CC0-1.0;Unlicense;MIT OR Apache-2.0;Apache-2.0 OR MIT;BlueOak-1.0.0;Python-2.0;CC-BY-4.0'
echo "== npm (production) =="
npx --yes license-checker-rseidelsohn --production --excludePrivatePackages --onlyAllow "$allowed_npm" --summary

echo "== cargo =="
if [[ -f src-tauri/Cargo.toml ]]; then
  bad="$(cargo tree --manifest-path src-tauri/Cargo.toml -e normal,build --prefix none --format '{p}|{l}' \
    | sort -u \
    | grep -vE '\|.*(MIT|Apache-2\.0|BSD-[23]-Clause|ISC|Zlib|CC0-1\.0|Unlicense|0BSD|BSL-1\.0|Unicode-3\.0|Unicode-DFS-2016|MPL-2\.0)' \
    | grep -v '^ebbmark ' || true)"
  # GPL 系は選択式（OR）の片方であっても目視で確認できるよう表示する
  gpl="$(cargo tree --manifest-path src-tauri/Cargo.toml -e normal,build --prefix none --format '{p}|{l}' | sort -u | grep -E 'GPL' | grep -vE '(MIT|Apache-2\.0)' || true)"
  if [[ -n "$bad$gpl" ]]; then
    echo "許可されていない、または確認が必要なライセンスの crate:"; echo "$bad"; echo "$gpl"; exit 1
  fi
  echo "cargo: 問題なし"
fi
