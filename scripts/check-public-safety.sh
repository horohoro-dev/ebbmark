#!/usr/bin/env bash
# 公開リポジトリに載せてはいけないものが、コミット済み・ステージ済みの内容に
# 紛れていないかを調べる。問題があれば一覧を出して終了コード 1 で終わる。
#
# 使い方: scripts/check-public-safety.sh [比較の基点]
#   比較の基点を省略すると、上流ブランチ（なければ全履歴）からの差分を調べる。
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

fail=0
report() {
  echo "NG: $*" >&2
  fail=1
}

noreply_re='@users\.noreply\.github\.com$'

# 1〜2 はコミットを作る手元の環境向け。CI（GitHub Actions など）ではファイル内容の確認だけを行う
if [[ "${CI:-}" != "true" ]]; then

# 1. これから作るコミットの作者メールアドレス
email="$(git config user.email || true)"
if [[ ! "$email" =~ $noreply_re ]]; then
  report "git config user.email が GitHub の noreply アドレスではありません: '${email}'"
fi

# 2. まだ公開していないコミットの作者とコミッター
base="${1:-}"
if [[ -z "$base" ]]; then
  base="$(git rev-parse --abbrev-ref --symbolic-full-name '@{upstream}' 2>/dev/null || true)"
fi
if [[ -n "$base" ]]; then
  range="${base}..HEAD"
else
  range="HEAD"
fi
while IFS=$'\t' read -r sha ae ce; do
  [[ -z "$sha" ]] && continue
  if [[ ! "$ae" =~ $noreply_re ]]; then
    report "コミット ${sha:0:9} の作者メールアドレスが noreply ではありません: ${ae}"
  fi
  # GitHub の Web 画面で作ったコミットのコミッターは noreply@github.com になる
  if [[ ! "$ce" =~ $noreply_re && "$ce" != "noreply@github.com" ]]; then
    report "コミット ${sha:0:9} のコミッターメールアドレスが noreply ではありません: ${ce}"
  fi
done < <(git log --format='%H%x09%ae%x09%ce' "$range" 2>/dev/null || true)

fi

# 3. 追跡中とステージ済みのファイル
mapfile -t files < <( { git ls-files; git diff --cached --name-only --diff-filter=ACMR; } | sort -u )

for f in "${files[@]}"; do
  [[ -f "$f" ]] || continue
  case "$f" in
    # このスクリプト自身は検査用の正規表現を含むので除く
    scripts/check-public-safety.sh) continue ;;
  esac

  base_name="$(basename "$f")"
  case "$base_name" in
    .env|.env.*|*.pem|*.p12|*.key|*.mobileprovision)
      report "秘密情報の可能性があるファイルです: $f" ;;
  esac

  # バイナリは中身を調べない
  if ! grep -Iq . "$f" 2>/dev/null; then
    continue
  fi

  # 秘密鍵やトークンらしき文字列
  if grep -nE -- '-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}' "$f" >/dev/null; then
    report "秘密情報らしき文字列があります: $f"
  fi

  # 個人のホームディレクトリを含む絶対パス（説明用の /Users/you などは許可）
  if grep -nE '/Users/[A-Za-z0-9._-]+' "$f" | grep -vE '/Users/(you|USER|username|<[^>]+>)' >/dev/null; then
    report "個人のホームディレクトリらしきパスがあります: $f"
  fi

  # noreply と example ドメイン以外のメールアドレス
  if grep -noE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' "$f" \
    | grep -vE '@(users\.noreply\.github\.com|noreply\.github\.com|github\.com|anthropic\.com|example\.(com|org|net))$' \
    | grep -vE ':[^:]*@[0-9]' >/dev/null; then
    report "noreply と example 以外のメールアドレスがあります: $f"
  fi

  # 問題データは samples/、テスト用の素材、docs/ 以外に置かない
  case "$f" in
    *.md)
      case "$f" in
        samples/*|docs/*|*/__fixtures__/*|tests/fixtures/*|.claude/*|CLAUDE.md|README.md) ;;
        *)
          if grep -qE '^## \[[^]]+\]' "$f"; then
            report "問題データらしき Markdown が許可された場所の外にあります: $f"
          fi
          ;;
      esac
      ;;
  esac
done

if [[ "$fail" -ne 0 ]]; then
  echo "公開前チェックに失敗しました。上の項目を直してから再実行してください。" >&2
  exit 1
fi
echo "公開前チェック: 問題は見つかりませんでした。"
