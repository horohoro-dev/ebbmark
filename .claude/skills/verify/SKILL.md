---
name: verify
description: ebbmark でコミットする前、または作業の完了を報告する前に、型検査・静的検査・テスト・公開前チェック・依存ライセンスの確認を通す手順。コミット、プッシュ、完了報告の直前に使う。
---

# 変更の確認手順

コミットや完了報告の前に、次の順で確認します。失敗したら直してから最初からやり直します。

## 1. Node.js の版

`node -v` が 24 以上であることを確認します。クラウド環境で 22 になっている場合は `use-node-24` を実行します。

## 2. 検査とテスト

```bash
npm run check
```

`npm run check` は型検査、Biome の検査、Vitest、`cargo test`、公開前チェックをまとめて実行します。まだ `check` スクリプトがない段階では、存在するものを個別に実行します。

```bash
npm run typecheck
npm run lint
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

Rust を変えた場合は `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings` も実行します。

## 3. 公開前チェック

```bash
scripts/check-public-safety.sh
```

このスクリプトは次を調べます。

- `git config user.email` と未公開のコミットのメールアドレスが GitHub の noreply アドレスか
- 秘密鍵やトークンらしき文字列、`.env` などのファイルがないか
- 個人のホームディレクトリを含むパスや、noreply と example 以外のメールアドレスがないか
- 問題データらしき Markdown が `samples/`、`docs/`、テスト用の素材の外にないか

## 4. 依存を足した場合のライセンス確認

`package.json` か `src-tauri/Cargo.toml` に依存を足した場合は、推移的な依存まで含めてライセンスを確認します。

```bash
npx --yes license-checker-rseidelsohn --production --summary
cargo tree --manifest-path src-tauri/Cargo.toml -e normal --format '{p} {l}' | sort -u
```

MIT、Apache-2.0、BSD、ISC、CC0、Unlicense、Zlib、MPL-2.0 との選択式（`OR`）は許可します。GPL、AGPL、LGPL のみのもの、ライセンス不明のものがあれば、依存を入れずに代案を探し、ユーザーに報告します。

## 5. 仕様と文書の整合

- 問題形式に関わる変更なら、`question-format` skill のチェックリストを満たしているか確認します。
- 開発コマンドや構成を変えたら、`CLAUDE.md` と `README.md` を更新します。

## 6. 完了報告

報告には、実行したコマンドとその結果（通ったテストの数、失敗の有無）を書きます。実行できなかった確認（Mac でしかできない `.app` のビルドなど）は、未確認として明記します。
