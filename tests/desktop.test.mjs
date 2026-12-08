import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import http from "node:http"
import { readFile } from "node:fs/promises"
import vm from "node:vm"
import test from "node:test"
import { randomUUID } from "node:crypto"
import { BridgeContract } from "../contract.mjs"

const bundle = await readFile(new URL("../plugin/gui-experimental.cjs", import.meta.url), "utf8")
const schema = new Proxy({}, { get: (_, key) => key === "decodeUnknownSync" ? () => (value) => value : () => ({}) })

class FixtureWindow extends EventEmitter {
  constructor(id) { super(); this.id = id }
  isDestroyed() { return false }
}

class DesktopFixture {
  constructor() {
    this.windows = [new FixtureWindow(1), new FixtureWindow(2)]
    this.events = new EventEmitter()
    this.focused = this.windows[0]
    this.sent = []
    this.hold = false
    this.definition = {}
    const sandbox = {
      module: { exports: {} }, console, Buffer, URL, atob, btoa, Uint8Array, DataView,
      setTimeout, clearTimeout, AbortSignal, AbortController, fetch,
      require: (name) => {
        if (name === "node:crypto") return { randomUUID }
        if (name === "node:http") return http
        if (name === "effect") return { Schema: schema }
        if (name === "@opencode/plugin/gui") return { Ipc: { define: (value) => value }, Plugin: { define: (value) => value } }
        throw new Error(`Unexpected module ${name}`)
      },
    }
    vm.runInNewContext(bundle, sandbox)
    this.definition = sandbox.module.exports.default
    this.ctx = {
      windows: {
        list: () => this.windows, focused: () => this.focused,
        get: (id) => this.windows.find((window) => window.id === id),
        on: (event, handler) => { this.events.on(event, handler); return () => this.events.off(event, handler) },
      },
      provide: (_, implementation) => {
        this.implementation = implementation
        return { emit: (action, payload, window) => {
          this.sent.push({ action, payload, window })
          if (!this.hold) implementation.acknowledge({ requestID: payload.requestID, code: "ok", label: `Window ${window}`, image: action === "probe" || !!payload.note?.image }, { window })
        } }
      },
      log: { write: (_, message) => { this.port = Number(message.split(":").at(-1)) } },
    }
  }

  async start() { this.cleanup = await this.definition.main(this.ctx) }
  stop() { this.cleanup?.() }
  async request(action, body) {
    return fetch(`http://127.0.0.1:${this.port}/v1/composer/${action}`, {
      method: "POST", headers: { origin: "https://any-page.example", "content-type": "application/json", connection: "close" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }
}

test("HTTP bridge uses fixed-port fallback, no credentials and the last Desktop window", async (context) => {
  const occupied = http.createServer((_, response) => response.end("unrelated"))
  await new Promise((resolve, reject) => occupied.listen(BridgeContract.ports[0], "127.0.0.1", resolve).once("error", reject))
  context.after(() => occupied.close())
  const fixture = new DesktopFixture()
  await fixture.start()
  context.after(() => fixture.stop())
  assert.equal(fixture.port, BridgeContract.ports[1])
  const response = await fixture.request("probe")
  assert.equal(response.headers.get("access-control-allow-origin"), "*")
  assert.equal((await response.json()).target.label, "Window 1")
  fixture.windows[1].emit("focus")
  fixture.focused = undefined
  const receipt = await fixture.request("attach", { comment: "feedback" })
  assert.equal(receipt.status, 200)
  assert.equal((await receipt.json()).images, 0)
  assert.equal(fixture.sent.at(-1).window, 2)
  assert.equal(fixture.sent.at(-1).payload.note.comment, "feedback")
  assert.equal((await fixture.request("attach", { comment: " " })).status, 400)
  const preflight = await fetch(`http://127.0.0.1:${fixture.port}/v1/composer/attach`, { method: "OPTIONS" })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get("access-control-allow-private-network"), "true")
  for (const asset of ["demo", "browser.mjs", "contract.mjs"]) {
    const assetResponse = await fetch(`http://127.0.0.1:${fixture.port}/${asset}`)
    assert.equal(assetResponse.status, 200)
  }
  fixture.stop()
  assert.equal(fixture.windows[1].listenerCount("focus"), 0)
  assert.equal(fixture.events.listenerCount("open"), 0)
})

test("same-window writes are serialized and only the targeted window can acknowledge", async (context) => {
  const fixture = new DesktopFixture()
  await fixture.start()
  context.after(() => fixture.stop())
  fixture.hold = true
  const first = fixture.request("attach", { comment: "first" })
  await new Promise((resolve) => {
    const check = () => {
      if (fixture.sent.some((item) => item.action === "attach")) resolve()
      else setImmediate(check)
    }
    check()
  })
  assert.equal((await fixture.request("attach", { comment: "second" })).status, 409)
  const pending = fixture.sent.find((item) => item.action === "attach")
  fixture.implementation.acknowledge({ requestID: pending.payload.requestID, code: "ok", label: "", image: false }, { window: 2 })
  assert.equal((await fixture.request("attach", { comment: "third" })).status, 409)
  fixture.implementation.acknowledge({ requestID: pending.payload.requestID, code: "ok", label: "", image: false }, { window: 1 })
  assert.equal((await first).status, 200)
})

test("closed targets are replaced and an empty window set is unavailable", async (context) => {
  const fixture = new DesktopFixture()
  await fixture.start()
  context.after(() => fixture.stop())
  const closed = fixture.windows.shift()
  fixture.events.emit("close", closed)
  fixture.focused = undefined
  assert.equal((await (await fixture.request("probe")).json()).target.label, "Window 2")
  assert.equal(closed.listenerCount("focus"), 0)
  const remaining = fixture.windows.shift()
  fixture.events.emit("close", remaining)
  assert.equal((await (await fixture.request("probe")).json()).reason, "composer_unavailable")
})

test("all three occupied ports fail cleanly without a fourth port", async (context) => {
  const servers = []
  context.after(() => servers.forEach((server) => server.close()))
  for (const port of BridgeContract.ports) {
    const server = http.createServer()
    await new Promise((resolve, reject) => server.listen(port, "127.0.0.1", resolve).once("error", reject))
    servers.push(server)
  }
  const fixture = new DesktopFixture()
  await assert.rejects(fixture.start(), /ports are unavailable/)
  assert.equal(fixture.events.listenerCount("open"), 0)
  assert.equal(fixture.windows[0].listenerCount("focus"), 0)
})

test("Desktop downloads URL images without CORS and rejects failures before IPC", async (context) => {
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII="
  let downloads = 0
  const images = http.createServer((request, response) => {
    downloads++
    if (request.url === "/missing") { response.writeHead(404).end(); return }
    if (request.url === "/large") { response.end(Buffer.alloc(524289)); return }
    if (request.url === "/invalid") { response.end("not PNG"); return }
    if (request.url === "/redirect") { response.writeHead(302, { location: "/image" }).end(); return }
    // Deliberately no Access-Control-Allow-Origin: the download runs in Desktop.
    response.end(Buffer.from(png, "base64"))
  })
  await new Promise((resolve) => images.listen(0, "127.0.0.1", resolve))
  context.after(() => { images.closeAllConnections(); images.close() })
  const fixture = new DesktopFixture()
  await fixture.start()
  context.after(() => fixture.stop())
  const origin = `http://127.0.0.1:${images.address().port}`
  for (const path of ["/image", "/redirect"]) {
    const response = await fixture.request("attach", { comment: "cloud image", image: { type: "url", url: origin + path } })
    assert.equal(response.status, 200)
    assert.equal(fixture.sent.at(-1).payload.note.image, png)
  }
  const sent = fixture.sent.length
  for (const [path, code] of [["/missing", "image_unreachable"], ["/large", "invalid_payload"], ["/invalid", "invalid_payload"]]) {
    const response = await fixture.request("attach", { comment: "cloud image", image: { type: "url", url: origin + path } })
    assert.equal((await response.json()).code, code)
  }
  assert.equal(fixture.sent.length, sent)
  const local = await fixture.request("attach", { comment: "local image", image: { type: "base64", data: png } })
  assert.equal(local.status, 200)
  assert.equal(downloads, 6)
})

test("GUI adapter uses the native note contract without sending a message", async () => {
  let definition
  const handlers = {}
  const acknowledgements = []
  const titles = []
  let attached
  const form = { querySelectorAll: () => titles }
  const editor = { dir: "auto", checkVisibility: () => true, closest: (selector) => selector === "[data-history-preview]" ? null : form }
  const session = { key: "fixture-key", visit: "fixture-visit", id: "fixture-session", server: { client: { session: { get: async () => ({ title: "Native fixture" }) } } } }
  const screen = { composer: { attach: (note) => { attached = note; titles.push({ textContent: note.comment }) } } }
  class FixtureObserver { observe() {} disconnect() {} }
  const sandbox = {
    module: { exports: {} }, console, URL, atob, btoa, Uint8Array, DataView, AbortSignal, setTimeout, clearTimeout,
    document: { querySelectorAll: () => [editor] }, MutationObserver: FixtureObserver,
    require: (name) => {
      if (name === "effect") return { Schema: schema }
      if (name === "@opencode/plugin/gui") return { Ipc: { define: (value) => value }, Plugin: { define: (value) => { definition = value; return value } } }
      return {}
    },
  }
  vm.runInNewContext(bundle, sandbox)
  definition.setup({
    id: "opencode-composer-bridge-desktop", app: { version: "2.4.5" },
    sessions: { current: () => session }, screen: { current: () => screen },
    main: () => ({ on: (action, handler) => { handlers[action] = handler }, acknowledge: async (value) => { acknowledgements.push(value) } }),
  })
  await handlers.probe({ requestID: "probe" })
  assert.equal(acknowledgements[0].label, "Native fixture")
  await handlers.attach({ requestID: "note", note: { comment: " feedback ", source: { label: "Save", selector: "#save" } } })
  assert.equal(attached.type, "note")
  assert.equal(attached.comment, "feedback")
  assert.equal(attached.label, "Save")
  assert.equal(attached.subject, 'element "#save"')
  assert.equal(acknowledgements.at(-1).code, "ok")
  assert.deepEqual(Object.keys(screen.composer), ["attach"])
})
