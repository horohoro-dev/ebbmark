# 進捗表

Stop フック（`scripts/hooks/continue-until-done.sh`）が読みます。未完了の項目（`- [ ]`）が残っている間は、応答を終えずに作業を続けます。
ユーザーの判断や Mac が必要で進められないときは、`BLOCKED: 理由` の行を足してから終えます。
すべての項目が完了したら、この表は空の雛形に戻して構いません。

## 現在の作業: 初版の実装（計画は承認済み）

- [x] 雛形: Vite + React + TypeScript 6.0、Tauri 2、Biome、Vitest、npm スクリプト
- [x] samples/: 正常な問題と不正な問題のサンプル問題集
- [x] 読み込みと解析: src/core の解析・検証とテスト、Rust の走査・読み取り範囲の検査・監視・画像配信とテスト、除外一覧の画面
- [x] 出題と回答: 選択肢の並べ替えと採点とテスト、出題画面と回答画面、ID と場所のコピー
- [x] 復習間隔と履歴: FSRS の記録と Hard/Easy への変更、出題順と新しい問題の上限、履歴の保存と移行、テスト
- [x] サマリー: 集計、並べ替えと絞り込み、問題の詳細（閲覧のみ）
- [x] 文書: docs/question-format.md、README.md、CLAUDE.md の更新
- [x] クラウド環境での確認: npm run check、Linux 版のビルド、dev:web で機能要件1〜8を操作
- [ ] Mac での確認: .app のビルドと実際のアプリでの操作

BLOCKED: Mac での確認（.app のビルドと実際のアプリでの操作）には、ユーザーの Mac を Remote Control でこのセッションにつなぐか、GitHub Actions の build-macos ワークフローの実行が必要。どちらもユーザーの判断を待つ。
