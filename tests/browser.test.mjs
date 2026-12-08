import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { ComposerClient, ComposerError } from "opencode-composer-bridge"

test("the renamed public package exposes the SDK without a browser host", async () => {
  assert.deepEqual(await new ComposerClient().probe(), { available: false, reason: "not_paired" })
})

test("invalid comments and images fail before transport", async () => {
  const client = new ComposerClient()
  const invalidInputs = [
    {}, { comment: " " }, { comment: "x".repeat(2001) },
    { comment: "feedback", images: [new Blob(["x"], { type: "image/jpeg" })] },
    { comment: "feedback", images: [new Blob([], { type: "image/png" })] },
    { comment: "feedback", images: [new Blob([new Uint8Array(524289)], { type: "image/png" })] },
    { comment: "feedback", images: [new Blob(), new Blob()] },
  ]
  for (const input of invalidInputs) {
    await assert.rejects(client.attach(input), (error) => error instanceof ComposerError && error.code === "invalid_payload")
  }
})

test("host adapter receives encoded image and returns its receipt", async (context) => {
  const calls = []
  const state = { available: true, target: { label: "Fixture" }, capabilities: { note: true, image: null } }
  context.mock.method(globalThis, "fetch", () => { throw new Error("host path must not fetch") })
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window")
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    opencodeComposer: { version: 1, async request(action, body) {
      calls.push({ action, body })
      return action === "probe" ? state : { id: "fixture-receipt", images: 1 }
    } },
  } })
  context.after(() => {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow)
    else delete globalThis.window
  })
  const client = new ComposerClient()
  assert.deepEqual(await client.probe(), state)
  assert.deepEqual(await client.attach({ comment: "feedback", images: [new Blob(["png-fixture"], { type: "image/png" })] }), { id: "fixture-receipt", images: 1 })
  assert.deepEqual(calls[1], { action: "attach", body: { comment: "feedback", source: undefined, image: Buffer.from("png-fixture").toString("base64") } })
})

test("generated Desktop bundle contains current SDK and no build placeholders", async () => {
  const bundle = await readFile(new URL("../plugin/gui-experimental.cjs", import.meta.url), "utf8")
  const browser = await readFile(new URL("../browser.mjs", import.meta.url), "utf8")
  assert.ok(bundle.includes(JSON.stringify(browser)))
  assert.ok(bundle.includes('id: "opencode-composer-bridge.sdk-v1-window"'))
  assert.ok(!bundle.includes('"__BROWSER_SOURCE__"'))
  assert.ok(!bundle.includes('"__DEMO_HTML__"'))
})
