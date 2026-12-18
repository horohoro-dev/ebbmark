/**
 * 実際の Tauri アプリ（Linux 版）を tauri-driver で操作する確認。scripts/e2e-linux.sh から実行する。
 *
 * 環境変数:
 *   EBBMARK_APP   アプリの実行ファイル
 *   EBBMARK_WS    ワークスペース（samples/ のコピー。テスト中に書き換える）
 *   EBBMARK_DATA  アプリのデータ領域（$XDG_DATA_HOME/<バンドル識別子>）
 *   EBBMARK_OUTSIDE ワークスペースの外にある画像ファイル
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const session = require('./webdriver.cjs')

const APP = process.env.EBBMARK_APP
const WS = process.env.EBBMARK_WS
const DATA = process.env.EBBMARK_DATA
const OUTSIDE = process.env.EBBMARK_OUTSIDE
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitFor(d, css, timeoutMs = 10000) {
  for (let t = 0; t < timeoutMs; t += 200) {
    if ((await d.findAll(css)).length > 0) return
    await sleep(200)
  }
  throw new Error(`${css} が表示されません`)
}

async function statValues(d) {
  return d
    .exec(`return [...document.querySelectorAll('.stats .stat-value')].map((e) => e.textContent)`)
    .then((values) => values.slice(0, 4))
}

async function main() {
  const d = await session(APP)
  const step = (name) => console.log(`- ${name}`)
  try {
    await waitFor(d, '.stats')
    step('前回のワークスペース（設定に保存した値）を開いて起動する')
    assert.equal(await d.text(await d.find('.panel .mono')), fs.realpathSync(WS))
    // [期限が来た復習, 今日の新しい問題, 出題できる問題, 除外した問題]
    assert.deepEqual(await statValues(d), ['0', '8', '8', '13'])

    step('一通り回答し、回答のたびに記録する')
    await d.clickButton('学習を始める')
    const seen = []
    let imageOk = false
    for (let i = 0; i < 20; i++) {
      await sleep(250)
      const ids = await d.findAll('.qid')
      if (ids.length === 0) break
      const id = await d.text(ids[0])
      seen.push(id)
      const isSelf = (await d.findAll('.choice input')).length === 0
      if (isSelf) {
        await d.clickButton('答えを見る')
        await sleep(150)
      }
      const imgs = await d.exec(
        `return [...document.querySelectorAll('.md img')].map((i) => [i.src, i.naturalWidth])`,
      )
      for (const [src, w] of imgs) {
        assert.match(src, /^ebbimg:\/\/localhost\//)
        assert.ok(w > 0, `${id} の画像を読めません: ${src}`)
        imageOk = true
      }
      if (isSelf) {
        await d.clickButton('普通')
      } else {
        await d.click((await d.findAll('.choice input'))[0])
        await d.clickButton('回答する')
        await sleep(150)
        await d.clickButton('次へ')
      }
    }
    assert.equal(new Set(seen).size, 8, `出題された問題: ${seen.join(',')}`)
    assert.ok(imageOk, '画像のある問題が出題されませんでした')

    step('学習履歴をデータ領域の history.json に保存する')
    await sleep(500)
    const hist = JSON.parse(fs.readFileSync(path.join(DATA, 'history.json'), 'utf8'))
    assert.deepEqual(Object.keys(hist.cards).sort(), [...seen].sort())

    step('ワークスペースの外・画像以外・外部 URL の画像は読めない')
    const load = (url) =>
      d.exec(
        `return await new Promise((res) => { const i = new Image(); i.onload = () => res('loaded'); i.onerror = () => res('blocked'); i.src = arguments[0]; setTimeout(() => res('timeout'), 3000) })`,
        [url],
      )
    assert.equal(await load('ebbimg://localhost/programming%2Fimages%2Fstack.png'), 'loaded')
    fs.symlinkSync(OUTSIDE, path.join(WS, 'link.png'))
    for (const url of [
      `ebbimg://localhost/..%2F${encodeURIComponent(path.basename(OUTSIDE))}`,
      `ebbimg://localhost/${encodeURIComponent(OUTSIDE)}`,
      'ebbimg://localhost/link.png',
      'ebbimg://localhost/network%2Fbasics.md',
      'https://example.com/x.png',
    ]) {
      assert.equal(await load(url), 'blocked', url)
    }
    fs.rmSync(path.join(WS, 'link.png'))

    step('ファイルの追加と不備を自動で反映する')
    await d.clickButton('ホーム')
    fs.writeFileSync(path.join(WS, 'added.md'), '## [add-001] 追加\n問題\n### 答え\nx\n')
    await sleep(2000)
    assert.deepEqual((await statValues(d)).slice(1), ['1', '9', '13'])
    fs.writeFileSync(path.join(WS, 'added.md'), '## [add-001] 追加\n問題\n')
    await sleep(2000)
    assert.deepEqual((await statValues(d)).slice(1), ['0', '8', '14'])

    step('回答済みの問題を消しても履歴は残る')
    const basics = path.join(WS, 'network/basics.md')
    fs.writeFileSync(
      basics,
      fs.readFileSync(basics, 'utf8').replace(/## \[net-003\][\s\S]*?(?=## \[net-004\])/, ''),
    )
    await sleep(2000)
    await d.clickButton('サマリー')
    await sleep(300)
    const rows = await d.exec(
      `return [...document.querySelectorAll('tr.row-link')].map((r) => r.innerText.replace(/\\s+/g, ' '))`,
    )
    assert.ok(
      rows.some((r) => r.startsWith('net-003') && r.includes('見つからない')),
      rows.join('\n'),
    )
    const hist2 = JSON.parse(fs.readFileSync(path.join(DATA, 'history.json'), 'utf8'))
    assert.ok(hist2.cards['net-003'])

    step('ID と場所をコピーできる')
    // 行には「今日は出さない」のボタンもあるので、コピーのボタンを文字で選ぶ
    const copyButton = `(//tr[contains(@class, 'row-link')])[1]//button[normalize-space(.)='コピー' or normalize-space(.)='コピーしました']`
    await d.click(await d.xpath(copyButton))
    await sleep(200)
    assert.equal(await d.text(await d.xpath(copyButton)), 'コピーしました')
    step('ポモドーロの作業時間を study_time.json に保存し、一時停止中は数えない')
    await d.clickButton('タイマー')
    await waitFor(d, '.timer-clock')
    await d.clickButton('開始')
    await sleep(2500)
    await d.clickButton('一時停止')
    await sleep(1500)
    const st = JSON.parse(fs.readFileSync(path.join(DATA, 'study_time.json'), 'utf8'))
    assert.equal(st.segments.length, 1)
    const ms = Date.parse(st.segments[0].end) - Date.parse(st.segments[0].start)
    assert.ok(ms >= 2000 && ms < 4000, `作業区間の長さ: ${ms}`)
    assert.equal(st.timer.status, 'paused')

    step('カレンダーで今日の回答数を確認でき、ナビに一時停止中のタイマーが出る')
    await d.clickButton('カレンダー')
    await waitFor(d, '.cal-today')
    assert.match(await d.text(await d.find('.nav-timer')), /一時停止/)
    assert.match(await d.text(await d.find('.cal-today')), /\d+問/)
    console.log('OK')
  } finally {
    await d.close()
  }
}

main().catch((e) => {
  console.error('FAILED:', e)
  process.exit(1)
})
