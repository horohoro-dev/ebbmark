// 最小限の WebDriver クライアント（tauri-driver 用）
const BASE = 'http://127.0.0.1:4444'
async function req(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json()
  if (json.value?.error) throw new Error(`${path}: ${json.value.error} ${json.value.message}`)
  return json.value
}
const EL = 'element-6066-11e4-a52e-4f735466cecf'
module.exports = async function session(app) {
  const s = await req('POST', '/session', {
    capabilities: { alwaysMatch: { 'tauri:options': { application: app } } },
  })
  const id = s.sessionId
  const api = {
    async find(css) {
      return (await req('POST', `/session/${id}/element`, { using: 'css selector', value: css }))[
        EL
      ]
    },
    async findAll(css) {
      return (
        await req('POST', `/session/${id}/elements`, { using: 'css selector', value: css })
      ).map((e) => e[EL])
    },
    async xpath(x) {
      return (await req('POST', `/session/${id}/element`, { using: 'xpath', value: x }))[EL]
    },
    async click(el) {
      return req('POST', `/session/${id}/element/${el}/click`, {})
    },
    async text(el) {
      return req('GET', `/session/${id}/element/${el}/text`)
    },
    async exec(script, args = []) {
      return req('POST', `/session/${id}/execute/sync`, { script, args })
    },
    async button(label) {
      return api.xpath(`//button[normalize-space(.)='${label}']`)
    },
    async clickButton(label) {
      return api.click(await api.button(label))
    },
    async screenshot(path) {
      require('node:fs').writeFileSync(
        path,
        Buffer.from(await req('GET', `/session/${id}/screenshot`), 'base64'),
      )
    },
    async close() {
      return req('DELETE', `/session/${id}`)
    },
  }
  return api
}
