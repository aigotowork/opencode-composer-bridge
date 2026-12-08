const { randomBytes, randomUUID } = require("node:crypto")
const http = require("node:http")
const { Schema } = require("effect")
const { Command, Ipc, Plugin } = require("@opencode/plugin/gui")
const { Browser } = require("@opencode/plugin/gui/browser")

const browserSource = "const marker = \"&__oc_composer=\"\nconst pairingPattern = /^([1-9]\\d{0,4})\\.([a-f0-9]{64})$/\nconst maxImageBytes = 512 * 1024\n\nexport class ComposerError extends Error {\n  constructor(code) {\n    super(`OpenCode Composer: ${code}`)\n    this.name = \"ComposerError\"\n    this.code = code\n  }\n}\n\nfunction readPairing() {\n  if (typeof window === \"undefined\") return\n  const url = new URL(window.location.href)\n  const index = url.hash.lastIndexOf(marker)\n  let value\n  if (index >= 0) {\n    value = url.hash.slice(index + marker.length)\n    const originalHash = url.hash.slice(0, index)\n    url.hash = originalHash === \"#\" ? \"\" : originalHash\n    window.history.replaceState(window.history.state, \"\", url)\n  }\n  const key = `oc-composer:v1:${url.pathname}${url.search}`\n  try {\n    if (index < 0) value = window.sessionStorage.getItem(key)\n    else if (pairingPattern.test(value)) window.sessionStorage.setItem(key, value)\n    else window.sessionStorage.removeItem(key)\n  } catch {\n    // Restricted storage still permits the active document to pair.\n  }\n  const match = pairingPattern.exec(value ?? \"\")\n  if (!match || Number(match[1]) > 65535) return\n  return { endpoint: `http://127.0.0.1:${match[1]}/v1/composer`, token: match[2] }\n}\n\nexport class ComposerClient {\n  #pairing\n\n  #connection() {\n    if (this.#pairing === undefined && typeof window !== \"undefined\") {\n      this.#pairing = readPairing() ?? null\n    }\n    return this.#pairing\n  }\n\n  async #request(action, body) {\n    const host = typeof window === \"undefined\" ? undefined : window.opencodeComposer\n    if (host?.version === 1 && typeof host.request === \"function\") {\n      let result\n      try {\n        result = await host.request(action, body)\n      } catch {\n        throw new ComposerError(action === \"probe\" ? \"unreachable\" : \"unconfirmed\")\n      }\n      if (!result || typeof result !== \"object\") throw new ComposerError(\"unconfirmed\")\n      if (typeof result.code === \"string\") throw new ComposerError(result.code)\n      return result\n    }\n\n    const target = this.#connection()\n    if (!target) throw new ComposerError(\"not_paired\")\n    let response, result\n    try {\n      response = await fetch(`${target.endpoint}/${action}`, {\n        method: \"POST\",\n        headers: { authorization: `Bearer ${target.token}`, \"content-type\": \"application/json\" },\n        body: JSON.stringify(body),\n        credentials: \"omit\",\n        redirect: \"error\",\n        cache: \"no-store\",\n        referrerPolicy: \"no-referrer\",\n        signal: AbortSignal.timeout(action === \"probe\" ? 4000 : 16000),\n      })\n      result = await response.json()\n    } catch {\n      throw new ComposerError(action === \"probe\" ? \"unreachable\" : \"unconfirmed\")\n    }\n    if (!response.ok) throw new ComposerError(typeof result?.code === \"string\" ? result.code : \"unconfirmed\")\n    return result\n  }\n\n  async probe() {\n    try {\n      return await this.#request(\"probe\", {})\n    } catch (error) {\n      return { available: false, reason: error instanceof ComposerError ? error.code : \"unreachable\" }\n    }\n  }\n\n  async attach({ comment, source, images = [] } = {}) {\n    if (typeof comment !== \"string\" || !comment.trim() || comment.length > 2000 || !Array.isArray(images) || images.length > 1) {\n      throw new ComposerError(\"invalid_payload\")\n    }\n    const image = images.length ? await encodeImage(images[0]) : undefined\n    return this.#request(\"attach\", { comment, source, image })\n  }\n}\n\nexport const composer = new ComposerClient()\n\nasync function encodeImage(image) {\n  if (!(image instanceof Blob) || image.type !== \"image/png\" || image.size > maxImageBytes || !image.size) {\n    throw new ComposerError(\"invalid_payload\")\n  }\n  const bytes = new Uint8Array(await image.arrayBuffer())\n  let binary = \"\"\n  for (const byte of bytes) binary += String.fromCharCode(byte)\n  return btoa(binary)\n}\n"
const demoHtml = "<!doctype html>\n<html lang=\"zh-CN\">\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>Composer 页面附加测试</title>\n<main id=\"demo\"></main>\n<script type=\"module\">\nimport { composer } from './browser.mjs';\nconst demoTokens = {\n  accent: '#1961c4', space: '16px', font: '16px', ink: '#17212b', paper: '#fff',\n  lineHeight: '1.55', maxWidth: '34rem', pageSpace: '1.5rem', inputGap: '.25rem',\n  outlineWidth: '2px', outlineOffset: '3px', fontFamily: 'system-ui, sans-serif',\n};\nconst demoVariables = Object.entries(demoTokens).map(([name, value]) =>\n  `--demo-${name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase())}: ${value};`).join(' ');\nconst demoStyles = `\n .composer-demo { ${demoVariables} color: var(--demo-ink); background: var(--demo-paper); font: var(--demo-font)/var(--demo-line-height) var(--demo-font-family); max-width: var(--demo-max-width); padding: var(--demo-page-space); margin: auto; }\n .composer-demo fieldset { padding: var(--demo-space); margin: var(--demo-space) 0; }\n .composer-demo button, .composer-demo textarea { font: inherit; }\n .composer-demo textarea { display: block; width: 100%; box-sizing: border-box; margin: var(--demo-input-gap) 0 var(--demo-space); }\n .composer-demo [aria-pressed=\"true\"] { outline: var(--demo-outline-width) solid var(--demo-accent); outline-offset: var(--demo-outline-offset); }`;\nconst demoMarkup = `\n  <h1>Composer 页面附加测试</h1>\n  <p id=\"connection\" role=\"status\">正在检查连接…</p>\n  <button id=\"check\" type=\"button\">检查 Composer 连接</button>\n  <form>\n    <fieldset>\n      <legend>选择目标元素</legend>\n      <button id=\"save-settings\" type=\"button\" aria-pressed=\"false\">保存设置</button>\n      <button id=\"reset-settings\" type=\"button\" aria-pressed=\"false\">重置设置</button>\n    </fieldset>\n    <label for=\"comment\">评论</label>\n    <textarea id=\"comment\" required maxlength=\"2000\" rows=\"3\"></textarea>\n    <p><label><input id=\"include-image\" type=\"checkbox\" disabled> 同时附上示例图片</label></p>\n    <button type=\"submit\" disabled>加入 Composer</button>\n  </form>\n  <p id=\"result\" role=\"status\"></p>\n`;\n\nfunction mountDemo(root, composer) {\n  root.classList.add(\"composer-demo\");\n  root.innerHTML = `<style>${demoStyles}</style>${demoMarkup}`;\n\n\n  const form = root.querySelector('form');\n  const targets = [...form.querySelectorAll('fieldset button')];\n  const comment = root.querySelector('#comment');\n  const image = root.querySelector('#include-image');\n  const submit = form.querySelector('[type=submit]');\n  const result = root.querySelector('#result');\n  const connection = root.querySelector('#connection');\n  const check = root.querySelector('#check');\n  const messages = {\n    not_paired: '页面尚未配对。请在目标 OpenCode 会话中运行「Composer：打开已配对网页」。',\n    expired: '配对链接已过期。请在目标会话重新打开页面。',\n    session_changed: '配对的会话已离开。请在目标会话重新配对。',\n    composer_unavailable: '目标 Composer 暂不可用。请回到可编辑的普通会话。',\n    unreachable: '无法连接桌面接收端。请检查 OpenCode 插件或浏览器的本机网络权限。',\n    busy: '上一条请求还在处理。',\n    unconfirmed: '未确认全部内容已加入；请先检查左侧草稿，避免重复添加。',\n    image_unsupported: '当前 Composer 不支持这个图片附件。',\n    invalid_payload: '评论或图片格式不符合要求。',\n  };\n  let selected;\n  let available = false;\n  let busy = false;\n\n  function updateButton() {\n    submit.disabled = !available || busy || !selected || !comment.value.trim();\n  }\n\n  async function refresh() {\n    check.disabled = true;\n    const status = await composer.probe();\n    available = status.available;\n    image.disabled = !status.available || !status.capabilities.image;\n    if (image.disabled) image.checked = false;\n    connection.textContent = available ? '已连接：' + status.target.label : messages[status.reason] || 'Composer 不可用。';\n    check.disabled = false;\n    updateButton();\n  }\n\n  for (const button of targets) {\n    button.addEventListener('click', () => {\n      selected = button;\n      for (const target of targets) target.setAttribute('aria-pressed', String(target === selected));\n      updateButton();\n    });\n  }\n  comment.addEventListener('input', updateButton);\n  check.addEventListener('click', refresh);\n\n  function sampleImage(text) {\n    const canvas = document.createElement('canvas');\n    canvas.width = 360;\n    canvas.height = 120;\n    const ctx = canvas.getContext('2d');\n    ctx.fillStyle = '#e7efff';\n    ctx.fillRect(0, 0, 360, 120);\n    ctx.fillStyle = '#153570';\n    ctx.fillRect(24, 25, 312, 70);\n    ctx.fillStyle = '#fff';\n    ctx.font = 'bold 22px system-ui';\n    ctx.textAlign = 'center';\n    ctx.textBaseline = 'middle';\n    ctx.fillText(text, 180, 60);\n    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));\n  }\n\n  form.addEventListener('submit', async (event) => {\n    event.preventDefault();\n    if (submit.disabled) return;\n    busy = true;\n    updateButton();\n    const value = comment.value;\n    const label = selected.textContent.trim();\n    const source = { label, selector: '#' + selected.id, text: label, url: location.href };\n    result.textContent = '正在加入…';\n    try {\n      const receipt = await composer.attach({ comment: value, source, images: image.checked ? [await sampleImage(label)] : [] });\n      if (comment.value === value) comment.value = '';\n      result.textContent = receipt.images ? '已加入评论和图片，尚未发送。' : '已加入 Composer 草稿，尚未发送。';\n    } catch (error) {\n      result.textContent = messages[error.code] || '未能确认提交结果。';\n      await refresh();\n    } finally {\n      busy = false;\n      updateButton();\n    }\n  });\n\n  void refresh();\n\n}\n\nmountDemo(document.querySelector('#demo'), composer);\n</script>\n</html>\n"
const maxImageBytes = 512 * 1024
const ImageCapability = { mime: "image/png", maxBytes: maxImageBytes, maxCount: 1 }
const PngHeader = "89504e470d0a1a0a0000000d49484452"
const composerSelector = '[data-component="composer"]'
const attachmentSelector = '[data-component="composer-attachments"]'

const Source = Schema.Struct({
  url: Schema.optional(Schema.String),
  label: Schema.optional(Schema.String),
  selector: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
})
const Note = Schema.Struct({
  comment: Schema.String,
  source: Schema.optional(Source),
  image: Schema.optional(Schema.String),
})
const decodeNote = Schema.decodeUnknownSync(Note)
const Request = { token: Schema.String, requestID: Schema.String }
const Bridge = Ipc.define({
  id: "opencode-composer-bridge.sdk-v1-window",
  methods: {
    pair: { input: Schema.Struct({ preview: Schema.String, label: Schema.String }), output: Schema.Struct({ token: Schema.String, url: Schema.String }) },
    acknowledge: { input: Schema.Struct({ ...Request, code: Schema.String, image: Schema.Boolean }) },
  },
  events: {
    probe: Schema.Struct(Request),
    attach: Schema.Struct({ ...Request, note: Note }),
  },
})

function previewURL(value) {
  const url = new URL(value)
  if (url.username || url.password || (url.protocol !== "https:" &&
    !(url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)))) {
    throw new Error("Use an HTTPS URL or an HTTP loopback preview.")
  }
  return url
}

function validNote(note) {
  const source = note.source ?? {}
  if (!note.comment.trim() || note.comment.length > 2000 || (source.label?.length ?? 0) > 100 ||
    (source.selector?.length ?? 0) > 500 || (source.text?.length ?? 0) > 2000 || (source.url?.length ?? 0) > 2048) return false
  if (source.url) {
    const url = URL.canParse(source.url) && new URL(source.url)
    if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) return false
  }
  if (note.image === undefined) return true
  const bytes = Buffer.from(note.image, "base64")
  if (bytes.length < 33 || bytes.length > maxImageBytes || bytes.toString("base64") !== note.image ||
    bytes.subarray(0, 16).toString("hex") !== PngHeader) return false
  const width = bytes.readUInt32BE(16)
  const height = bytes.readUInt32BE(20)
  return width > 0 && width <= 4096 && height > 0 && height <= 4096 && width * height <= 8000000
}

function findComposer() {
  const editors = [...document.querySelectorAll(`${composerSelector} [data-component="composer-editor"][contenteditable="true"]`)]
    .filter((editor) => editor.dir === "auto" && editor.checkVisibility({ contentVisibilityAuto: true }) && !editor.closest("[data-history-preview]"))
  if (editors.length !== 1) return
  const editor = editors[0]
  return { editor, form: editor.closest(composerSelector) }
}

function waitForDraft(form, find) {
  return new Promise((resolve) => {
    const finish = (value) => {
      observer.disconnect()
      clearTimeout(timeout)
      resolve(value)
    }
    const check = () => { if (find()) finish(true) }
    const observer = new MutationObserver(check)
    const timeout = setTimeout(() => finish(false), 4500)
    observer.observe(form, { subtree: true, childList: true, attributes: true, characterData: true })
    check()
  })
}

function noteTitles(form) {
  return [...form.querySelectorAll(`${attachmentSelector} [data-clickable="true"] [data-slot="attachment-card-title"]`)]
}

function imageFile(encoded, requestID) {
  const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
  return new File([bytes], `composer-${requestID}.png`, { type: "image/png" })
}

function pasteImage(editor, file) {
  const data = new DataTransfer()
  data.items.add(file)
  return !editor.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }))
}

module.exports.default = Plugin.define({
  setup(ctx) {
    const bridge = ctx.main(Bridge)
    const browser = ctx.use(Browser)
    let target
    let opening = false

    const current = (token) => {
      const session = ctx.sessions.current()
      if (target?.token !== token || session?.visit !== target.visit || session.key !== target.key) {
        return { code: "session_changed" }
      }
      const screen = ctx.screen.current()
      const dom = findComposer()
      if (!screen || !dom) return { code: "composer_unavailable" }
      return { code: "ok", screen, ...dom, images: ctx.app.version === "2.4.5" }
    }

    const acknowledge = (request, code, image = false) => bridge.acknowledge({
      token: request.token, requestID: request.requestID, code, image,
    }).catch((error) => console.error("Composer bridge acknowledgement failed", error))

    bridge.on("probe", (request) => {
      const state = current(request.token)
      void acknowledge(request, state.code, state.images)
    })

    bridge.on("attach", async (request) => {
      const { token, requestID, note } = request
      try {
        let state = current(token)
        if (state.code !== "ok") return void acknowledge(request, state.code)
        let file
        if (note.image) {
          if (!state.images) return void acknowledge(request, "image_unsupported")
          file = imageFile(note.image, requestID)
          try {
            const bitmap = await createImageBitmap(file)
            bitmap.close()
          } catch {
            return void acknowledge(request, "invalid_payload")
          }
          state = current(token)
          if (state.code !== "ok") return void acknowledge(request, state.code)
        }

        const { form, editor, screen } = state
        if (file) {
          if (!pasteImage(editor, file)) return void acknowledge(request, "image_unsupported")
          const visibleImage = () => [...form.querySelectorAll(`${attachmentSelector} img`)].some((img) => img.alt === file.name)
          if (!await waitForDraft(form, visibleImage)) return void acknowledge(request, "unconfirmed")
          const afterImage = current(token)
          if (afterImage.code !== "ok" || afterImage.form !== form) return void acknowledge(request, "unconfirmed")
        }

        const previous = new Set(noteTitles(form))
        const { label, selector, text, url } = note.source ?? {}
        const comment = note.comment.trim()
        const subject = [
          url && `page ${JSON.stringify(url)}`,
          selector && `element ${JSON.stringify(selector)}`,
          text && `selected text ${JSON.stringify(text)}`,
        ].filter(Boolean).join("; ") || "feedback from a web page"
        screen.composer.attach({
          type: "note", origin: ctx.id, commentID: requestID,
          label: label?.trim() || selector || "网页评论", icon: "globe", subject, comment,
        })
        const visibleNote = () => noteTitles(form).some((title) => !previous.has(title) && title.textContent === comment)
        const visible = await waitForDraft(form, visibleNote)
        void acknowledge(request, visible && current(token).form === form ? "ok" : "unconfirmed", !!file)
      } catch (error) {
        console.error("Composer bridge draft write failed", error)
        void acknowledge(request, "unconfirmed")
      }
    })

    function command(id, title, slash, external) {
      ctx.add(Command, {
        id, title, slash: { name: slash, arguments: true },
        async run(input) {
          if (opening) return
          const session = ctx.sessions.current()
          const live = browser()
          if (!session || !ctx.screen.current() || !findComposer() || (!external && live.status !== "active")) {
            ctx.toast.show({ variant: "error", title: "请先打开一个可编辑的 OpenCode 会话" })
            return
          }
          opening = true
          try {
            const address = input?.trim() || ctx.options?.previewURL || ""
            const preview = address && previewURL(address).href
            const details = await session.server.client.session.get({ sessionID: session.id }, { signal: AbortSignal.timeout(2000) }).catch(() => undefined)
            if (details?.parentID) throw new Error("请在普通会话中配对")
            if (ctx.sessions.current()?.visit !== session.visit) throw new Error("会话已切换，请重新配对")
            const paired = await bridge.pair({ preview, label: details?.title || "配对时选定的 OpenCode 会话" })
            if (ctx.sessions.current()?.visit !== session.visit) throw new Error("会话已切换，请重新配对")
            if (!external && !live.value.canOpen(session, paired.url)) throw new Error("当前会话不能打开此页面")
            target = { token: paired.token, visit: session.visit, key: session.key }
            if (external) ctx.system.openExternal(paired.url)
            else live.value.open(session, paired.url)
          } catch (error) {
            ctx.toast.show({ variant: "error", title: "无法打开配对页面", description: String(error) })
          } finally {
            opening = false
          }
        },
      })
    }

    command("open", "Composer：打开已配对网页", "composer-open", false)
    command("external", "Composer：在系统浏览器打开已配对网页", "composer-external", true)
  },

  async main(ctx) {
    const pairings = new Map()
    const byWindow = new Map()
    const statusByCode = {
      session_changed: 409, composer_unavailable: 409, image_unsupported: 422,
      invalid_payload: 400, unconfirmed: 504,
    }

    function expire(token) {
      const entry = pairings.get(token)
      if (!entry) return
      clearTimeout(entry.expiry)
      pairings.delete(token)
      byWindow.delete(entry.window)
      for (const pending of entry.pending.values()) pending.finish(410, { code: "expired" })
    }

    const server = http.createServer(async (request, response) => {
      const origin = request.headers.origin
      const bridgeOrigin = `http://127.0.0.1:${server.address().port}`
      const path = request.url
      const reply = (status, body, type = "application/json; charset=utf-8") => {
        if (response.destroyed || response.writableEnded) return
        response.writeHead(status, { "content-type": type, "cache-control": "no-store", "referrer-policy": "no-referrer",
          "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'" })
        response.end(type.startsWith("application/json") ? JSON.stringify(body) : body)
      }
      if (request.headers.host !== new URL(bridgeOrigin).host) return reply(403, { code: "wrong_origin" })
      if (request.method === "GET" && path === "/demo") return reply(200, demoHtml, "text/html; charset=utf-8")
      if (request.method === "GET" && path === "/browser.mjs") return reply(200, browserSource, "text/javascript; charset=utf-8")

      const action = /^\/v1\/composer\/(probe|attach)$/.exec(path)?.[1]
      if (!action) return reply(404, { code: "unreachable" })
      if (!origin || (origin !== bridgeOrigin && ![...pairings.values()].some((entry) => entry.origin === origin))) {
        return reply(403, { code: "wrong_origin" })
      }
      response.setHeader("Access-Control-Allow-Origin", origin)
      response.setHeader("Vary", "Origin")
      if (request.method === "OPTIONS") {
        response.setHeader("Access-Control-Allow-Methods", "POST")
        response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type")
        if (request.headers["access-control-request-private-network"] === "true") response.setHeader("Access-Control-Allow-Private-Network", "true")
        response.writeHead(204).end()
        return
      }
      if (request.method !== "POST" || request.headers["content-type"] !== "application/json") return reply(400, { code: "invalid_payload" })
      const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.authorization)?.[1]
      const entry = pairings.get(token)
      if (!entry) return reply(410, { code: "expired" })
      if (entry.origin !== origin) return reply(403, { code: "wrong_origin" })
      if (entry.pending.size >= 2 || [...entry.pending.values()].some((pending) => pending.action === action)) {
        return reply(409, { code: "busy" })
      }

      let note
      try {
        const chunks = []
        let length = 0
        for await (const chunk of request) {
          length += chunk.length
          if (length > (action === "attach" ? 720000 : 64)) return reply(413, { code: "invalid_payload" })
          chunks.push(chunk)
        }
        if (action === "attach") {
          note = decodeNote(JSON.parse(Buffer.concat(chunks).toString("utf8")))
          if (!validNote(note)) return reply(400, { code: "invalid_payload" })
        }
      } catch {
        return reply(400, { code: "invalid_payload" })
      }
      if (pairings.get(token) !== entry) return reply(410, { code: "expired" })
      if ([...entry.pending.values()].some((pending) => pending.action === action)) return reply(409, { code: "busy" })
      const requestID = randomUUID()
      const finish = (status, body) => {
        clearTimeout(timeout)
        entry.pending.delete(requestID)
        reply(status, body)
      }
      const timeout = setTimeout(() => finish(504, { code: action === "probe" ? "unreachable" : "unconfirmed" }), action === "probe" ? 2500 : 14000)
      entry.pending.set(requestID, { action, finish })
      try {
        if (action === "attach") provider.emit("attach", { token, requestID, note }, entry.window)
        else provider.emit("probe", { token, requestID }, entry.window)
      } catch {
        finish(503, { code: action === "probe" ? "unreachable" : "unconfirmed" })
      }
    })
    server.requestTimeout = 10000
    await new Promise((resolve, reject) => {
      server.once("error", reject)
      server.listen(0, "127.0.0.1", resolve)
    })

    const provider = ctx.provide(Bridge, {
      pair({ preview, label }, caller) {
        const port = server.address().port
        const url = previewURL(preview || `http://127.0.0.1:${port}/demo`)
        const token = randomBytes(32).toString("hex")
        expire(byWindow.get(caller.window))
        byWindow.set(caller.window, token)
        pairings.set(token, { window: caller.window, origin: url.origin, label, pending: new Map(), expiry: setTimeout(() => expire(token), 30 * 60 * 1000) })
        url.hash += `&__oc_composer=${port}.${token}`
        return { token, url: url.href }
      },
      acknowledge({ token, requestID, code, image }, caller) {
        const entry = pairings.get(token)
        const pending = entry?.pending.get(requestID)
        if (!pending || entry.window !== caller.window) return
        if (pending.action === "probe") {
          if (code !== "ok") return pending.finish(200, { available: false, reason: code })
          return pending.finish(200, { available: true, target: { label: entry.label }, capabilities: { note: true, image: image ? ImageCapability : null } })
        }
        if (code === "ok") pending.finish(200, { id: requestID, images: image ? 1 : 0 })
        else pending.finish(statusByCode[code] ?? 500, { code })
      },
    })

    ctx.log.write("info", "OpenCode Composer Bridge listening")
    return () => {
      for (const token of pairings.keys()) expire(token)
      server.close()
      server.closeAllConnections()
    }
  },
})
