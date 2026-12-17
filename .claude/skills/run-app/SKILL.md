---
name: run-app
description: ebbmark のアプリを起動して画面で動作を確認する手順。Mac 上での tauri dev / .app のビルド、Linux のクラウド環境での dev:web とスクリーンショット確認を扱う。「起動して確認」「実際のアプリで確認」「スクリーンショット」のときに使う。
---

# アプリの起動と確認

確認する場所によって手順が違います。

| 場所 | できること |
| --- | --- |
| Mac | 本物のアプリの起動、`.app` のビルド、ファイル監視・フォルダ選択ダイアログ・データ領域への保存の確認 |
| Linux のクラウド環境 | `dev:web` での画面確認（Playwright によるスクリーンショット）、実際のアプリ（Linux 版）の自動操作（`npm run e2e:linux`） |

完了条件の「実際のアプリで確認」と「`.app` のビルド」は Mac でしか満たせません。クラウド環境で確認した場合は、Mac で未確認であることを報告に書きます。

## Mac での確認

前提: Xcode Command Line Tools（`xcode-select --install`）、rustup で入れた Rust、Node.js 24 以上。

```bash
npm install
npm run tauri dev
```

アプリが開いたら、ワークスペースとして `samples/` を選びます。

`.app` を作る場合:

```bash
npm run tauri build -- --bundles app
```

成果物は `src-tauri/target/release/bundle/macos/ebbmark.app` にできます。

## クラウド環境での画面確認（dev:web）

`dev:web` は Tauri を使わず、`samples/` を読む模擬バックエンドで画面を動かします。リポジトリの `samples/` を書き換える確認をするときは、コピーを作り `EBBMARK_WEB_WORKSPACE` にそのパスを指定します。画面の流れの確認に使います。読み取り範囲の制限やファイル監視など Rust 側の動作は確認できません。

1. `use-node-24` で Node.js 24 にします。
2. `npm run dev:web` をバックグラウンドで起動します。
3. Playwright（インストール済み。`require('playwright')` で使える）で開き、操作してスクリーンショットを撮ります。スクリプトとスクリーンショットはスクラッチパッドに置き、リポジトリには入れません。

```js
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto('http://localhost:1420/');
  await page.screenshot({ path: 'shot.png' });
  await browser.close();
})();
```

4. 確認が終わったら、起動した開発サーバーを自分が起動したプロセスの ID で止めます。

## クラウド環境での実際のアプリの確認（Linux 版）

Rust 側を含む実際のアプリを、仮想ディスプレイ（Xvfb）上で起動し、tauri-driver（Tauri 公式の WebDriver 中継）で操作します。読み取り範囲の制限、画像の独自スキーム、ファイル監視、データ領域への保存を確認できます。

前提のパッケージを入れます（一度だけ）。

```bash
sudo apt-get update
sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev webkit2gtk-driver xvfb
```

```bash
cargo install tauri-driver --locked
```

実行します。`samples/` のコピーと一時的なデータ領域を使うので、リポジトリと手元のデータは変わりません。

```bash
npm run e2e:linux
```

確認の中身は `e2e/tauri.e2e.cjs` にあります。フォルダ選択ダイアログは自動で操作できないため、設定ファイルにワークスペースのパスを書いてから起動しています。スクリーンショットが必要なら、`e2e/webdriver.cjs` の `screenshot` を使います。

## 確認の観点

機能要件1〜8を一通り操作します。サンプルの不正な問題が除外一覧に、ファイル名・行番号・理由つきで出ることも確認します。
