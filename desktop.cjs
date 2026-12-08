const { randomUUID } = require("node:crypto")
const http = require("node:http")
const { Schema } = require("effect")
const { Ipc, Plugin } = require("@opencode/plugin/gui")

/* __CONTRACT__ */

const browserSource = "__BROWSER_SOURCE__"
const contractSource = "__CONTRACT_SOURCE__"
const demoHtml = "__DEMO_HTML__"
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
