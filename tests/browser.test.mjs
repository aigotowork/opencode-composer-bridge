import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { ComposerClient, ComposerError } from "opencode-composer-bridge"
import { BridgeContract } from "../contract.mjs"

const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII="
const state = { bridge: BridgeContract.name, version: 1, available: true, target: { label: "Fixture" }, capabilities: { note: true, image: BridgeContract.image } }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status })

test("discovery tries exactly three declared ports and skips unrelated services", async (context) => {
  const urls = []
  context.mock.method(globalThis, "fetch", async (url, options) => {
    urls.push(url)
    assert.equal(options.headers, undefined)
    if (urls.length === 1) throw new Error("occupied")
    if (urls.length === 2) return json({ available: true })
    return json(state)
  })
  const result = await new ComposerClient().probe()
  assert.equal(result.available, true)
  assert.deepEqual(urls, BridgeContract.ports.map((port) => `http://127.0.0.1:${port}/v1/composer/probe`))
})

test("missing bridge yields unreachable without browser globals or storage", async (context) => {
  let requests = 0
  context.mock.method(globalThis, "fetch", async () => { requests++; throw new Error("offline") })
  assert.deepEqual(await new ComposerClient().probe(), { available: false, reason: "unreachable" })
  assert.equal(requests, 3)
})

test("an available bridge with no current draft does not fall through to another instance", async (context) => {
  let requests = 0
  context.mock.method(globalThis, "fetch", async () => {
    requests++
    return json({ bridge: BridgeContract.name, version: 1, available: false, reason: "composer_unavailable" })
  })
  await assert.rejects(new ComposerClient().attach({ comment: "feedback" }), { code: "composer_unavailable" })
  assert.equal(requests, 1)
})

test("Blob, raw base64, data URL and HTTP URL share one image payload", async (context) => {
  const payloads = []
  context.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url) === "https://example.com/image.png") {
      assert.equal(options.credentials, "omit")
      return new Response(Buffer.from(png, "base64"))
    }
    if (url.endsWith("/probe")) return json(state)
    assert.deepEqual(options.headers, { "content-type": "application/json" })
    payloads.push(JSON.parse(options.body))
    return json({ id: "receipt", images: 1 })
  })
  const client = new ComposerClient()
  for (const image of [new Blob([Buffer.from(png, "base64")], { type: "image/png" }), png, `data:image/png;base64,${png}`, "https://example.com/image.png"]) {
    assert.deepEqual(await client.attach({ comment: "feedback", images: [image] }), { id: "receipt", images: 1 })
  }
  assert.deepEqual(payloads, Array.from({ length: 4 }, () => ({ comment: "feedback", image: png })))
})

test("invalid input fails before discovery", async (context) => {
  context.mock.method(globalThis, "fetch", () => { throw new Error("must not fetch") })
  const invalid = [
    null, {}, { comment: " " }, { comment: "x".repeat(2001) }, { comment: "ok", source: { url: "file:///x" } },
    { comment: "ok", source: { text: 1 } }, { comment: "ok", images: [png, png] },
    { comment: "ok", images: ["invalid"] }, { comment: "ok", images: ["data:image/jpeg;base64,AAAA"] },
    { comment: "ok", images: [new Blob(["x"], { type: "image/jpeg" })] },
    { comment: "ok", images: [new Blob([], { type: "image/png" })] },
    { comment: "ok", images: [new Blob([new Uint8Array(524289)], { type: "image/png" })] },
  ]
  const client = new ComposerClient()
  for (const input of invalid) await assert.rejects(client.attach(input), (error) => error instanceof ComposerError && error.code === "invalid_payload")
})

test("URL errors and oversized streamed images are explicit", async (context) => {
  context.mock.method(globalThis, "fetch", async () => { throw new Error("CORS") })
  const client = new ComposerClient()
  await assert.rejects(client.attach({ comment: "ok", images: ["https://example.com/image.png"] }), { code: "image_unreachable" })
  context.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array(524289)))
  await assert.rejects(client.attach({ comment: "ok", images: ["https://example.com/image.png"] }), { code: "invalid_payload" })
})

test("each attach discovers afresh and never replays an uncertain write", async (context) => {
  let probes = 0
  let writes = 0
  context.mock.method(globalThis, "fetch", async (url) => {
    if (url.endsWith("/probe")) { probes++; return json(state) }
    writes++
    throw new Error("response lost")
  })
  const client = new ComposerClient()
  for (let index = 0; index < 2; index++) await assert.rejects(client.attach({ comment: "ok" }), { code: "unconfirmed" })
  assert.equal(probes, 2)
  assert.equal(writes, 2)
})

test("build includes shared contract and current SDK without placeholders", async () => {
  const bundle = await readFile(new URL("../plugin/gui-experimental.cjs", import.meta.url), "utf8")
  const browser = await readFile(new URL("../browser.mjs", import.meta.url), "utf8")
  assert.ok(bundle.includes(JSON.stringify(browser)))
  assert.ok(bundle.includes('id: "opencode-composer-bridge-desktop.composer"'))
  assert.ok(!/__CONTRACT__|__CONTRACT_SOURCE__|__BROWSER_SOURCE__|__DEMO_HTML__/.test(bundle))
})
