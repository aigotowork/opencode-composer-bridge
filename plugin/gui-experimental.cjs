const { randomUUID } = require("node:crypto")
const http = require("node:http")
const { Schema } = require("effect")
const { Ipc, Plugin } = require("@opencode/plugin/gui")

const BridgeContract = Object.freeze({
  name: "opencode-composer-bridge",
  version: 1,
  ports: Object.freeze([47391, 58137, 61943]),
  path: "/v1/composer",
  maxImageBytes: 512 * 1024,
  image: Object.freeze({ mime: "image/png", maxBytes: 512 * 1024, maxCount: 1 }),
})

class ComposerError extends Error {
  constructor(code) {
    super(`OpenCode Composer: ${code}`)
    this.name = "ComposerError"
    this.code = code
  }
}

class AttachmentPayload {
  static validateImage(image) {
    if (!image || typeof image !== "object") throw new ComposerError("invalid_payload")
    if (image.type === "base64") {
      this.validateBase64(image.data)
      return
    }
    if (image.type !== "url" || typeof image.url !== "string" || image.url.length > 8192) throw new ComposerError("invalid_payload")
    const url = URL.canParse(image.url) && new URL(image.url)
    if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new ComposerError("invalid_payload")
  }

  static validate(input = {}) {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new ComposerError("invalid_payload")
    const { comment, source } = input
    if (typeof comment !== "string" || !comment.trim() || comment.length > 2000) {
      throw new ComposerError("invalid_payload")
    }
    if (source === undefined) return
    if (!source || typeof source !== "object" || Array.isArray(source)) throw new ComposerError("invalid_payload")
    for (const [key, limit] of Object.entries({ url: 2048, label: 100, selector: 500, text: 2000 })) {
      if (source[key] !== undefined && (typeof source[key] !== "string" || source[key].length > limit)) {
        throw new ComposerError("invalid_payload")
      }
    }
    if (source.url) {
      const url = URL.canParse(source.url) && new URL(source.url)
      if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
        throw new ComposerError("invalid_payload")
      }
    }
  }

  static validateBase64(value) {
    if (typeof value !== "string" || !value.length || value.length > Math.ceil(BridgeContract.maxImageBytes / 3) * 4 ||
      value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
      throw new ComposerError("invalid_payload")
    }
    const binary = atob(value)
    if (binary.length > BridgeContract.maxImageBytes || btoa(binary) !== value) throw new ComposerError("invalid_payload")
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
    const header = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]
    if (bytes.length < 33 || !header.every((byte, index) => bytes[index] === byte)) throw new ComposerError("invalid_payload")
    const view = new DataView(bytes.buffer)
    const width = view.getUint32(16)
    const height = view.getUint32(20)
    if (!width || !height || width > 4096 || height > 4096 || width * height > 8000000) throw new ComposerError("invalid_payload")
    return value
  }
}


const browserSource = "import { AttachmentPayload, BridgeContract, ComposerError } from \"./contract.mjs\"\n\nexport { ComposerError } from \"./contract.mjs\"\n\nclass ImageAttachment {\n  static async encode(input) {\n    if (typeof input === \"string\") {\n      if (/^https?:\\/\\//i.test(input)) {\n        const image = { type: \"url\", url: input }\n        AttachmentPayload.validateImage(image)\n        return image\n      }\n      return { type: \"base64\", data: AttachmentPayload.validateBase64(input.replace(/^data:image\\/png;base64,/, \"\")) }\n    }\n    if (!(input instanceof Blob) || input.type !== \"image/png\" || !input.size || input.size > BridgeContract.maxImageBytes) {\n      throw new ComposerError(\"invalid_payload\")\n    }\n    return this.fromBytes(new Uint8Array(await input.arrayBuffer()))\n  }\n\n  static fromBytes(bytes) {\n    let binary = \"\"\n    for (const byte of bytes) binary += String.fromCharCode(byte)\n    return { type: \"base64\", data: AttachmentPayload.validateBase64(btoa(binary)) }\n  }\n}\n\nexport class ComposerClient {\n  async #discover() {\n    for (const port of BridgeContract.ports) {\n      const endpoint = `http://127.0.0.1:${port}${BridgeContract.path}`\n      try {\n        const response = await fetch(`${endpoint}/probe`, {\n          method: \"POST\", credentials: \"omit\", redirect: \"error\", cache: \"no-store\",\n          referrerPolicy: \"no-referrer\", signal: AbortSignal.timeout(1500),\n        })\n        const result = await response.json()\n        if (response.ok && result.bridge === BridgeContract.name && result.version === BridgeContract.version &&\n          typeof result.available === \"boolean\") return { endpoint, result }\n      } catch {\n        // Try only the next declared port; there is no general port scan.\n      }\n    }\n    throw new ComposerError(\"unreachable\")\n  }\n\n  async probe() {\n    try {\n      const { result } = await this.#discover()\n      const { bridge, version, ...state } = result\n      return state\n    } catch {\n      return { available: false, reason: \"unreachable\" }\n    }\n  }\n\n  async attach(input = {}) {\n    AttachmentPayload.validate(input)\n    const { comment, source, images = [] } = input\n    if (!Array.isArray(images) || images.length > 1) throw new ComposerError(\"invalid_payload\")\n    const image = images.length ? await ImageAttachment.encode(images[0]) : undefined\n    const { endpoint, result: state } = await this.#discover()\n    if (!state.available) throw new ComposerError(state.reason)\n    if (image && !state.capabilities.image) throw new ComposerError(\"image_unsupported\")\n    let response, result\n    try {\n      response = await fetch(`${endpoint}/attach`, {\n        method: \"POST\", headers: { \"content-type\": \"application/json\" },\n        body: JSON.stringify({ comment, source, image }), credentials: \"omit\", redirect: \"error\",\n        cache: \"no-store\", referrerPolicy: \"no-referrer\", signal: AbortSignal.timeout(26000),\n      })\n      result = await response.json()\n    } catch {\n      throw new ComposerError(\"unconfirmed\")\n    }\n    if (!response.ok) throw new ComposerError(result?.code ?? \"unconfirmed\")\n    if (typeof result?.id !== \"string\" || !Number.isInteger(result.images)) throw new ComposerError(\"unconfirmed\")\n    return result\n  }\n}\n\nexport const composer = new ComposerClient()\n"
const contractSource = "export const BridgeContract = Object.freeze({\n  name: \"opencode-composer-bridge\",\n  version: 1,\n  ports: Object.freeze([47391, 58137, 61943]),\n  path: \"/v1/composer\",\n  maxImageBytes: 512 * 1024,\n  image: Object.freeze({ mime: \"image/png\", maxBytes: 512 * 1024, maxCount: 1 }),\n})\n\nexport class ComposerError extends Error {\n  constructor(code) {\n    super(`OpenCode Composer: ${code}`)\n    this.name = \"ComposerError\"\n    this.code = code\n  }\n}\n\nexport class AttachmentPayload {\n  static validateImage(image) {\n    if (!image || typeof image !== \"object\") throw new ComposerError(\"invalid_payload\")\n    if (image.type === \"base64\") {\n      this.validateBase64(image.data)\n      return\n    }\n    if (image.type !== \"url\" || typeof image.url !== \"string\" || image.url.length > 8192) throw new ComposerError(\"invalid_payload\")\n    const url = URL.canParse(image.url) && new URL(image.url)\n    if (!url || ![\"http:\", \"https:\"].includes(url.protocol) || url.username || url.password) throw new ComposerError(\"invalid_payload\")\n  }\n\n  static validate(input = {}) {\n    if (!input || typeof input !== \"object\" || Array.isArray(input)) throw new ComposerError(\"invalid_payload\")\n    const { comment, source } = input\n    if (typeof comment !== \"string\" || !comment.trim() || comment.length > 2000) {\n      throw new ComposerError(\"invalid_payload\")\n    }\n    if (source === undefined) return\n    if (!source || typeof source !== \"object\" || Array.isArray(source)) throw new ComposerError(\"invalid_payload\")\n    for (const [key, limit] of Object.entries({ url: 2048, label: 100, selector: 500, text: 2000 })) {\n      if (source[key] !== undefined && (typeof source[key] !== \"string\" || source[key].length > limit)) {\n        throw new ComposerError(\"invalid_payload\")\n      }\n    }\n    if (source.url) {\n      const url = URL.canParse(source.url) && new URL(source.url)\n      if (!url || ![\"http:\", \"https:\"].includes(url.protocol) || url.username || url.password) {\n        throw new ComposerError(\"invalid_payload\")\n      }\n    }\n  }\n\n  static validateBase64(value) {\n    if (typeof value !== \"string\" || !value.length || value.length > Math.ceil(BridgeContract.maxImageBytes / 3) * 4 ||\n      value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {\n      throw new ComposerError(\"invalid_payload\")\n    }\n    const binary = atob(value)\n    if (binary.length > BridgeContract.maxImageBytes || btoa(binary) !== value) throw new ComposerError(\"invalid_payload\")\n    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))\n    const header = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]\n    if (bytes.length < 33 || !header.every((byte, index) => bytes[index] === byte)) throw new ComposerError(\"invalid_payload\")\n    const view = new DataView(bytes.buffer)\n    const width = view.getUint32(16)\n    const height = view.getUint32(20)\n    if (!width || !height || width > 4096 || height > 4096 || width * height > 8000000) throw new ComposerError(\"invalid_payload\")\n    return value\n  }\n}\n"
const demoHtml = "<!doctype html>\n<html lang=\"zh-CN\">\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>Composer 页面附加测试</title>\n<main id=\"demo\"></main>\n<script type=\"module\">\nimport { composer } from './browser.mjs';\nconst demoTokens = {\n  accent: '#1961c4', space: '16px', font: '16px', ink: '#17212b', paper: '#fff',\n  lineHeight: '1.55', maxWidth: '34rem', pageSpace: '1.5rem', inputGap: '.25rem',\n  outlineWidth: '2px', outlineOffset: '3px', fontFamily: 'system-ui, sans-serif',\n};\nconst demoVariables = Object.entries(demoTokens).map(([name, value]) =>\n  `--demo-${name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase())}: ${value};`).join(' ');\nconst demoStyles = `\n .composer-demo { ${demoVariables} color: var(--demo-ink); background: var(--demo-paper); font: var(--demo-font)/var(--demo-line-height) var(--demo-font-family); max-width: var(--demo-max-width); padding: var(--demo-page-space); margin: auto; }\n .composer-demo fieldset { padding: var(--demo-space); margin: var(--demo-space) 0; }\n .composer-demo button, .composer-demo textarea { font: inherit; }\n .composer-demo textarea { display: block; width: 100%; box-sizing: border-box; margin: var(--demo-input-gap) 0 var(--demo-space); }\n .composer-demo [aria-pressed=\"true\"] { outline: var(--demo-outline-width) solid var(--demo-accent); outline-offset: var(--demo-outline-offset); }`;\nconst demoMarkup = `\n  <h1>Composer 页面附加测试</h1>\n  <p id=\"connection\" role=\"status\">正在检查连接…</p>\n  <button id=\"check\" type=\"button\">检查 Composer 连接</button>\n  <form>\n    <fieldset>\n      <legend>选择目标元素</legend>\n      <button id=\"save-settings\" type=\"button\" aria-pressed=\"false\">保存设置</button>\n      <button id=\"reset-settings\" type=\"button\" aria-pressed=\"false\">重置设置</button>\n    </fieldset>\n    <label for=\"comment\">评论</label>\n    <textarea id=\"comment\" required maxlength=\"2000\" rows=\"3\"></textarea>\n    <p><label><input id=\"include-image\" type=\"checkbox\" disabled> 同时附上示例图片</label></p>\n    <button type=\"submit\" disabled>加入 Composer</button>\n  </form>\n  <p id=\"result\" role=\"status\"></p>\n`;\n\nfunction mountDemo(root, composer) {\n  root.classList.add(\"composer-demo\");\n  root.innerHTML = `<style>${demoStyles}</style>${demoMarkup}`;\n\n\n  const form = root.querySelector('form');\n  const targets = [...form.querySelectorAll('fieldset button')];\n  const comment = root.querySelector('#comment');\n  const image = root.querySelector('#include-image');\n  const submit = form.querySelector('[type=submit]');\n  const result = root.querySelector('#result');\n  const connection = root.querySelector('#connection');\n  const check = root.querySelector('#check');\n  const messages = {\n    session_changed: '写入期间会话发生变化。请检查当前会话后再试。',\n    composer_unavailable: '目标 Composer 暂不可用。请回到可编辑的普通会话。',\n    unreachable: '无法连接桌面接收端。请检查 OpenCode 插件或浏览器的本机网络权限。',\n    busy: '上一条请求还在处理。',\n    unconfirmed: '未确认全部内容已加入；请先检查左侧草稿，避免重复添加。',\n    image_unsupported: '当前 Composer 不支持这个图片附件。',\n    image_unreachable: '无法读取图片 URL，请检查图片地址和跨源访问权限。',\n    invalid_payload: '评论或图片格式不符合要求。',\n  };\n  let selected;\n  let available = false;\n  let busy = false;\n\n  function updateButton() {\n    submit.disabled = !available || busy || !selected || !comment.value.trim();\n  }\n\n  async function refresh() {\n    check.disabled = true;\n    const status = await composer.probe();\n    available = status.available;\n    image.disabled = !status.available || !status.capabilities.image;\n    if (image.disabled) image.checked = false;\n    connection.textContent = available ? '已连接：' + status.target.label : messages[status.reason] || 'Composer 不可用。';\n    check.disabled = false;\n    updateButton();\n  }\n\n  for (const button of targets) {\n    button.addEventListener('click', () => {\n      selected = button;\n      for (const target of targets) target.setAttribute('aria-pressed', String(target === selected));\n      updateButton();\n    });\n  }\n  comment.addEventListener('input', updateButton);\n  check.addEventListener('click', refresh);\n\n  function sampleImage(text) {\n    const canvas = document.createElement('canvas');\n    canvas.width = 360;\n    canvas.height = 120;\n    const ctx = canvas.getContext('2d');\n    ctx.fillStyle = '#e7efff';\n    ctx.fillRect(0, 0, 360, 120);\n    ctx.fillStyle = '#153570';\n    ctx.fillRect(24, 25, 312, 70);\n    ctx.fillStyle = '#fff';\n    ctx.font = 'bold 22px system-ui';\n    ctx.textAlign = 'center';\n    ctx.textBaseline = 'middle';\n    ctx.fillText(text, 180, 60);\n    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));\n  }\n\n  form.addEventListener('submit', async (event) => {\n    event.preventDefault();\n    if (submit.disabled) return;\n    busy = true;\n    updateButton();\n    const value = comment.value;\n    const label = selected.textContent.trim();\n    const source = { label, selector: '#' + selected.id, text: label, url: location.href };\n    result.textContent = '正在加入…';\n    try {\n      const receipt = await composer.attach({ comment: value, source, images: image.checked ? [await sampleImage(label)] : [] });\n      if (comment.value === value) comment.value = '';\n      result.textContent = receipt.images ? '已加入评论和图片，尚未发送。' : '已加入 Composer 草稿，尚未发送。';\n    } catch (error) {\n      result.textContent = messages[error.code] || '未能确认提交结果。';\n      await refresh();\n    } finally {\n      busy = false;\n      updateButton();\n    }\n  });\n\n  void refresh();\n\n}\n\nmountDemo(document.querySelector('#demo'), composer);\n</script>\n</html>\n"
const Source = Schema.Struct({
  url: Schema.optional(Schema.String), label: Schema.optional(Schema.String),
  selector: Schema.optional(Schema.String), text: Schema.optional(Schema.String),
})
const Note = Schema.Struct({ comment: Schema.String, source: Schema.optional(Source), image: Schema.optional(Schema.String) })
const Image = Schema.Union([
  Schema.Struct({ type: Schema.Literal("base64"), data: Schema.String }),
  Schema.Struct({ type: Schema.Literal("url"), url: Schema.String }),
])
const decodeAttachment = Schema.decodeUnknownSync(Schema.Struct({ comment: Schema.String, source: Schema.optional(Source), image: Schema.optional(Image) }))
const Bridge = Ipc.define({
  id: "opencode-composer-bridge-desktop.composer",
  methods: {
    acknowledge: { input: Schema.Struct({ requestID: Schema.String, code: Schema.String, label: Schema.String, image: Schema.Boolean }) },
  },
  events: {
    probe: Schema.Struct({ requestID: Schema.String }),
    attach: Schema.Struct({ requestID: Schema.String, note: Note }),
  },
})

class DraftComposer {
  constructor(ctx) { this.ctx = ctx }

  current() {
    const session = this.ctx.sessions.current()
    const screen = this.ctx.screen.current()
    const editors = [...document.querySelectorAll('[data-component="composer"] [data-component="composer-editor"][contenteditable="true"]')]
      .filter((editor) => editor.dir === "auto" && editor.checkVisibility({ contentVisibilityAuto: true }) && !editor.closest("[data-history-preview]"))
    if (!session || !screen || editors.length !== 1) throw new ComposerError("composer_unavailable")
    const editor = editors[0]
    return { session, screen, editor, form: editor.closest('[data-component="composer"]') }
  }

  unchanged(snapshot) {
    const current = this.current()
    if (current.session.key !== snapshot.session.key || current.session.visit !== snapshot.session.visit || current.form !== snapshot.form) {
      throw new ComposerError("session_changed")
    }
    return current
  }

  async label(snapshot) {
    const details = await snapshot.session.server.client.session.get(
      { sessionID: snapshot.session.id }, { signal: AbortSignal.timeout(500) },
    ).catch(() => undefined)
    this.unchanged(snapshot)
    return details?.title || "当前 OpenCode 会话"
  }

  waitFor(form, find) {
    return new Promise((resolve) => {
      const finish = (value) => { observer.disconnect(); clearTimeout(timeout); resolve(value) }
      const check = () => { if (find()) finish(true) }
      const observer = new MutationObserver(check)
      const timeout = setTimeout(() => finish(false), 4500)
      observer.observe(form, { subtree: true, childList: true, attributes: true, characterData: true })
      check()
    })
  }

  noteTitles(form) {
    return [...form.querySelectorAll('[data-component="composer-attachments"] [data-clickable="true"] [data-slot="attachment-card-title"]')]
  }

  async attach(note, requestID) {
    const snapshot = this.current()
    if (note.image) {
      if (this.ctx.app.version !== "2.4.5") throw new ComposerError("image_unsupported")
      const bytes = Uint8Array.from(atob(note.image), (character) => character.charCodeAt(0))
      const file = new File([bytes], `composer-${requestID}.png`, { type: "image/png" })
      try {
        const bitmap = await createImageBitmap(file)
        bitmap.close()
      } catch { throw new ComposerError("invalid_payload") }
      this.unchanged(snapshot)
      const data = new DataTransfer()
      data.items.add(file)
      const accepted = !snapshot.editor.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }))
      if (!accepted) throw new ComposerError("image_unsupported")
      const visible = await this.waitFor(snapshot.form, () => [...snapshot.form.querySelectorAll('[data-component="composer-attachments"] img')].some((img) => img.alt === file.name))
      if (!visible) throw new ComposerError("unconfirmed")
      try { this.unchanged(snapshot) } catch { throw new ComposerError("unconfirmed") }
    }
    this.unchanged(snapshot)
    const previous = new Set(this.noteTitles(snapshot.form))
    const { label, selector, text, url } = note.source ?? {}
    const comment = note.comment.trim()
    const subject = [
      url && `page ${JSON.stringify(url)}`, selector && `element ${JSON.stringify(selector)}`,
      text && `selected text ${JSON.stringify(text)}`,
    ].filter(Boolean).join("; ") || "feedback from a web page"
    snapshot.screen.composer.attach({
      type: "note", origin: this.ctx.id, commentID: requestID,
      label: label?.trim() || selector || "网页评论", icon: "globe", subject, comment,
    })
    const visible = await this.waitFor(snapshot.form, () => this.noteTitles(snapshot.form).some((title) => !previous.has(title) && title.textContent === comment))
    if (!visible) throw new ComposerError("unconfirmed")
    try { this.unchanged(snapshot) } catch { throw new ComposerError("unconfirmed") }
  }
}

class DesktopTarget {
  constructor(windows) {
    this.windows = windows
    this.listeners = new Map()
    this.last = windows.focused()?.id ?? windows.list()[0]?.id
    for (const window of windows.list()) this.track(window)
    this.offOpen = windows.on("open", (window) => this.track(window))
    this.offClose = windows.on("close", (window) => this.untrack(window))
  }

  track(window) {
    const focus = () => { this.last = window.id }
    window.on("focus", focus)
    this.listeners.set(window, focus)
    if (this.last === undefined) this.last = window.id
  }

  untrack(window) {
    window.removeListener("focus", this.listeners.get(window))
    this.listeners.delete(window)
    if (this.last === window.id) this.last = this.windows.list().find((item) => item.id !== window.id)?.id
  }

  current() {
    const window = this.windows.focused() ?? this.windows.get(this.last)
    if (!window || window.isDestroyed()) throw new ComposerError("composer_unavailable")
    return window.id
  }

  dispose() {
    this.offOpen()
    this.offClose()
    for (const window of [...this.listeners.keys()]) this.untrack(window)
  }
}

class DesktopImage {
  async resolve(image, signal) {
    if (image === undefined) return
    if (image.type === "base64") return image.data
    let reader
    try {
      const response = await fetch(image.url, { credentials: "omit", signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) })
      if (!response.ok || !response.body) throw new ComposerError("image_unreachable")
      if (Number(response.headers.get("content-length")) > BridgeContract.maxImageBytes) throw new ComposerError("invalid_payload")
      reader = response.body.getReader()
      const chunks = []
      let length = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        length += value.length
        if (length > BridgeContract.maxImageBytes) throw new ComposerError("invalid_payload")
        chunks.push(value)
      }
      return AttachmentPayload.validateBase64(Buffer.concat(chunks).toString("base64"))
    } catch (error) {
      if (error instanceof ComposerError) throw error
      throw new ComposerError("image_unreachable")
    } finally {
      await reader?.cancel().catch(() => {})
    }
  }
}

class ComposerBridgeServer {
  constructor(ctx) {
    this.ctx = ctx
    this.target = new DesktopTarget(ctx.windows)
    this.pending = new Map()
    this.images = new DesktopImage()
    this.provider = ctx.provide(Bridge, { acknowledge: (result, caller) => this.acknowledge(result, caller) })
    this.server = http.createServer((request, response) => {
      void this.handle(request, response).catch((error) => this.reply(response, 500, { code: error.code ?? "unconfirmed" }))
    })
    this.server.requestTimeout = 10000
  }

  reply(response, status, body, type = "application/json; charset=utf-8") {
    if (response.destroyed || response.writableEnded) return
    response.writeHead(status, {
      "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    })
    response.end(type.startsWith("application/json") ? JSON.stringify(body) : body)
  }

  async handle(request, response) {
    response.setHeader("Access-Control-Allow-Origin", "*")
    response.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
    response.setHeader("Access-Control-Allow-Headers", "Content-Type")
    response.setHeader("Access-Control-Allow-Private-Network", "true")
    if (request.method === "OPTIONS") { response.writeHead(204).end(); return }
    const assets = { "/demo": [demoHtml, "text/html; charset=utf-8"], "/browser.mjs": [browserSource, "text/javascript; charset=utf-8"], "/contract.mjs": [contractSource, "text/javascript; charset=utf-8"] }
    if (request.method === "GET" && assets[request.url]) {
      const [body, type] = assets[request.url]
      return this.reply(response, 200, body, type)
    }
    const action = new RegExp(`^${BridgeContract.path}/(probe|attach)$`).exec(request.url)?.[1]
    if (!action) return this.reply(response, 404, { code: "unreachable" })
    if (request.method !== "POST") return this.reply(response, 405, { code: "invalid_payload" })
    let note
    if (action === "attach") {
      try {
        const chunks = []
        let length = 0
        for await (const chunk of request) {
          length += chunk.length
          if (length > 720000) throw new ComposerError("invalid_payload")
          chunks.push(chunk)
        }
        note = decodeAttachment(JSON.parse(Buffer.concat(chunks).toString("utf8")))
        AttachmentPayload.validate(note)
        if (note.image !== undefined) AttachmentPayload.validateImage(note.image)
      } catch { return this.reply(response, 400, { code: "invalid_payload" }) }
    }
    let window
    try { window = this.target.current() } catch {
      return this.reply(response, action === "probe" ? 200 : 409, action === "probe" ? this.probeResult({ available: false, reason: "composer_unavailable" }) : { code: "composer_unavailable" })
    }
    if ([...this.pending.values()].some((pending) => pending.window === window && pending.action === action)) {
      return this.reply(response, 409, { code: "busy" })
    }
    const requestID = randomUUID()
    const controller = new AbortController()
    const finish = (status, body) => {
      controller.abort()
      clearTimeout(timeout)
      this.pending.delete(requestID)
      this.reply(response, status, body)
    }
    const timeout = setTimeout(() => finish(504, { code: action === "probe" ? "unreachable" : "unconfirmed" }), action === "probe" ? 1000 : 24000)
    this.pending.set(requestID, { action, window, finish })
    try {
      if (note) note = { ...note, image: await this.images.resolve(note.image, controller.signal) }
    } catch (error) {
      if (this.pending.has(requestID)) finish(error.code === "invalid_payload" ? 400 : 422, { code: error.code ?? "image_unreachable" })
      return
    }
    if (!this.pending.has(requestID)) return
    try { this.provider.emit(action, { requestID, ...(note && { note }) }, window) } catch {
      finish(503, { code: action === "probe" ? "unreachable" : "unconfirmed" })
    }
  }

  probeResult(state) { return { bridge: BridgeContract.name, version: BridgeContract.version, ...state } }

  acknowledge({ requestID, code, label, image }, caller) {
    const pending = this.pending.get(requestID)
    if (!pending || pending.window !== caller.window) return
    if (pending.action === "probe") {
      const state = code === "ok"
        ? { available: true, target: { label }, capabilities: { note: true, image: image ? BridgeContract.image : null } }
        : { available: false, reason: code }
      return pending.finish(200, this.probeResult(state))
    }
    if (code === "ok") return pending.finish(200, { id: requestID, images: image ? 1 : 0 })
    const status = { busy: 409, session_changed: 409, composer_unavailable: 409, invalid_payload: 400, image_unsupported: 422, unconfirmed: 504 }
    pending.finish(status[code] ?? 500, { code })
  }

  async start() {
    try {
      for (const port of BridgeContract.ports) {
        try {
          await new Promise((resolve, reject) => {
            const error = (cause) => { this.server.removeListener("listening", listening); reject(cause) }
            const listening = () => { this.server.removeListener("error", error); resolve() }
            this.server.once("error", error)
            this.server.once("listening", listening)
            this.server.listen(port, "127.0.0.1")
          })
          this.ctx.log.write("info", `Composer bridge listening on 127.0.0.1:${port}`)
          return
        } catch (error) { if (error.code !== "EADDRINUSE") throw error }
      }
      throw new Error("Composer bridge ports are unavailable")
    } catch (error) { this.dispose(); throw error }
  }

  dispose() {
    for (const pending of this.pending.values()) pending.finish(503, { code: "unconfirmed" })
    this.target.dispose()
    this.server.close()
    this.server.closeAllConnections()
  }
}

module.exports.default = Plugin.define({
  setup(ctx) {
    const bridge = ctx.main(Bridge)
    const draft = new DraftComposer(ctx)
    let attaching = false
    const acknowledge = (requestID, code, label = "", image = false) => bridge.acknowledge({ requestID, code, label, image })
      .catch((error) => console.error("Composer bridge acknowledgement failed", error))
    bridge.on("probe", async ({ requestID }) => {
      try {
        const snapshot = draft.current()
        const label = await draft.label(snapshot)
        void acknowledge(requestID, "ok", label, ctx.app.version === "2.4.5")
      } catch (error) { void acknowledge(requestID, error.code ?? "composer_unavailable") }
    })
    bridge.on("attach", async ({ requestID, note }) => {
      if (attaching) return void acknowledge(requestID, "busy")
      attaching = true
      try {
        await draft.attach(note, requestID)
        void acknowledge(requestID, "ok", "", !!note.image)
      } catch (error) { void acknowledge(requestID, error.code ?? "unconfirmed") }
      finally { attaching = false }
    })
  },
  async main(ctx) {
    const server = new ComposerBridgeServer(ctx)
    await server.start()
    return () => server.dispose()
  },
})
