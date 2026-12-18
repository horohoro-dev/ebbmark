# ebbmark

ebbmark は、Mac で動く暗記用のデスクトップアプリです。指定したフォルダ（ワークスペース）にある Markdown と画像を、そのまま問題集として出題します。

- 問題は Markdown で書きます。アプリ内で問題を登録・編集する必要はありません。問題の作成や修正は、Claude Code などの AI に任せることを想定しています。
- 復習の間隔は FSRS（忘却曲線に基づいて次の復習日を決める方法）で計算します。実装には [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) を使います。
- 不備のある問題は出題せず、ファイル名・行番号・理由を一覧に出します。
- 各問題の ID とファイルの場所をコピーできます。AI に「この問題を直して」と頼むときに貼り付けて使います。
- 学習履歴はワークスペースの外（アプリのデータ領域）に、問題の ID ごとに保存します。アプリはワークスペースのファイルを書き換えません。
- ポモドーロタイマーで学習時間を計り、カレンダーで日ごとの学習時間・解いた問題・正解率を確認できます。

問題の書き方は [docs/question-format.md](docs/question-format.md) にあります。別のワークスペースで AI に問題を作らせるときは、この文書を渡してください。

## 使い方

1. アプリを起動し、「フォルダを選ぶ」でワークスペースを選びます。次回からは同じフォルダを自動で開きます。
2. 「学習を始める」で出題が始まります。期限が来た復習問題が先に出て、次に新しい問題が1日の上限まで出ます。
3. 選択問題は、回答すると自動で記録されます。不正解は「もう一度」（FSRS の Again）、正解は「普通」（Good）です。正解したときは、次へ進む前に「難しかった」（Hard）または「簡単だった」（Easy）へ変えられます。
4. 1問1答は、答えを見てから「もう一度」「難しい」「普通」「簡単」の4つから選びます。「もう一度」は不正解、それ以外は正解として数えます。
5. 「サマリー」で、全体と問題ごとの回答数・正解率・回答履歴・次回の出題日を確認できます。行を押すと問題の詳細を開きます。詳細を見ても、履歴と次回の出題日は変わりません。
6. 分からなすぎて先へ進めない問題は、出題中に「今日はもう出さない」を押すと、その日のあいだ出題されなくなります。翌日の午前0時に自動で戻ります。学習履歴と次回の出題日は変わりません。「サマリー」の状態「今日は出さない」で一覧でき、「解除」で今日のうちに戻せます。問題の詳細からも切り替えられます。
7. 「除外一覧」で、出題していない問題とその理由を確認できます。
8. 「設定」で、1日に出す新しい問題の上限を変えられます（初期値は 20）。
9. 「タイマー」はポモドーロタイマーです。作業・小休憩・長休憩の時間（分）と、長休憩までの作業の回数を設定できます（初期値は 25 分・5 分・15 分・4 回）。一時停止、次へ進む、リセットができます。作業や休憩の時間が終わると Mac の通知で知らせます。タイマーは他の画面に移っても動き続け、上部に残り時間が出ます。
10. 「カレンダー」で、日ごとの学習時間と、その日に解いた問題・回答数・正解率を確認できます。日を押すと、作業の記録と解いた問題の一覧を表示します。

学習時間には、ポモドーロの作業の時間が動いていた間だけを数えます。一時停止中と休憩は数えません。作業中の時間は 15 秒ごとに保存するので、アプリを閉じても記録は残ります。作業中に閉じた場合は、次に起動したとき一時停止の状態に戻ります（閉じていた間は数えません）。

初めて通知を出すとき、macOS が通知の許可を求めます。許可しなかった場合は、macOS の「システム設定」の「通知」で ebbmark を許可してください。

ワークスペースのファイルを保存すると、アプリが自動で読み直します。

### 学習履歴の保存先

macOS では `~/Library/Application Support/io.github.horohoro-dev.ebbmark/` です。

- `history.json`: 学習履歴
- `settings.json`: 設定（ワークスペースの場所、新しい問題の上限、今日は出さない問題、タイマーの設定）
- `study_time.json`: 学習時間（ポモドーロの作業の区間）とタイマーの状態
- `*.json.bak`: 直前に保存した内容の控え

## 開発環境の準備

### Mac

1. Xcode Command Line Tools を入れます。

   ```bash
   xcode-select --install
   ```

2. Rust を rustup で入れます（https://rustup.rs/ ）。

   ```bash
   curl --proto '=https' --tlsv1.2 https://sh.rustup.rs -sSf | sh
   ```

3. Node.js 24 以上を入れます。ts-fsrs 6 系が Node.js 24 以上を要求するためです。

4. 依存を入れます。

   ```bash
   npm install
   ```

### Linux（開発と自動確認用）

Tauri の Linux 向けパッケージが必要です（Debian / Ubuntu の場合）。

```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

実際のアプリを自動で操作する確認（`npm run e2e:linux`）には、さらに次のものが必要です。

```bash
sudo apt-get install -y webkit2gtk-driver xvfb
```

```bash
cargo install tauri-driver --locked
```

## 起動

開発モードで起動します。

```bash
npm run tauri dev
```

Tauri を使わず、ブラウザだけで画面を確かめることもできます。このときは `samples/` を読む模擬バックエンドを使い、履歴はブラウザの localStorage に保存します。

```bash
npm run dev:web
```

ブラウザで http://localhost:1420/ を開きます。別のフォルダを読ませるときは、環境変数 `EBBMARK_WEB_WORKSPACE` にパスを指定します。

## ビルド

Mac 用の `.app` を作ります。Mac 上でのみ実行できます。

```bash
npm run tauri build -- --bundles app
```

`src-tauri/target/release/bundle/macos/ebbmark.app` ができます。

Mac が手元にない場合は、GitHub Actions の `build-macos` ワークフロー（`.github/workflows/build-macos.yml`）を手動で実行すると、成果物 `ebbmark-macos.zip` に `.app` が入ります。

`.app` には、開発者証明書を使わない簡易な署名（アドホック署名）だけを付けています。Apple の公証は受けていません。

- 自分の Mac でビルドした `.app` は、そのまま開けます。
- ダウンロードした `.app`（GitHub Actions の成果物など）は、初回に開けない旨の警告が出ます。システム設定の「プライバシーとセキュリティ」に出る「このまま開く」を押すか、次のコマンドでダウンロード時に付く印（quarantine 属性）を外してから開いてください。

  ```bash
  xattr -dr com.apple.quarantine /Applications/ebbmark.app
  ```

- GitHub Actions の `build-macos` が作る `.app` は Apple Silicon（arm64）用です。

## テストと検査

```bash
npm run check
```

型検査、静的検査（Biome）、TypeScript のテスト（Vitest）、Rust のテスト、公開前チェックをまとめて実行します。個別に実行するコマンドは [CLAUDE.md](CLAUDE.md) にあります。

実際のアプリ（Linux 版）を起動して操作する確認は次のコマンドです。

```bash
npm run e2e:linux
```

## サンプル問題集

`samples/` に動作確認用の問題集があります。

- `network/`, `programming/`, `safety/`: 正常な問題
- `invalid/`: 除外される不正な問題。各問題のコメントに理由コードを書いています

## ライセンス

MIT License です。詳しくは [LICENSE](LICENSE) を見てください。
