const marker = "&__oc_composer="
const pairingPattern = /^([1-9]\d{0,4})\.([a-f0-9]{64})$/
const maxImageBytes = 512 * 1024

export class ComposerError extends Error {
  constructor(code) {
    super(`OpenCode Composer: ${code}`)
    this.name = "ComposerError"
    this.code = code
  }
}

function readPairing() {
  if (typeof window === "undefined") return
  const url = new URL(window.location.href)
  const index = url.hash.lastIndexOf(marker)
  let value
  if (index >= 0) {
    value = url.hash.slice(index + marker.length)
    const originalHash = url.hash.slice(0, index)
    url.hash = originalHash === "#" ? "" : originalHash
    window.history.replaceState(window.history.state, "", url)
  }
  const key = `oc-composer:v1:${url.pathname}${url.search}`
  try {
    if (index < 0) value = window.sessionStorage.getItem(key)
    else if (pairingPattern.test(value)) window.sessionStorage.setItem(key, value)
    else window.sessionStorage.removeItem(key)
  } catch {
    // Restricted storage still permits the active document to pair.
  }
  const match = pairingPattern.exec(value ?? "")
  if (!match || Number(match[1]) > 65535) return
  return { endpoint: `http://127.0.0.1:${match[1]}/v1/composer`, token: match[2] }
}

export class ComposerClient {
  #pairing

  #connection() {
    if (this.#pairing === undefined && typeof window !== "undefined") {
      this.#pairing = readPairing() ?? null
    }
    return this.#pairing
  }

  async #request(action, body) {
    const host = typeof window === "undefined" ? undefined : window.opencodeComposer
    if (host?.version === 1 && typeof host.request === "function") {
      let result
      try {
        result = await host.request(action, body)
      } catch {
        throw new ComposerError(action === "probe" ? "unreachable" : "unconfirmed")
      }
      if (!result || typeof result !== "object") throw new ComposerError("unconfirmed")
      if (typeof result.code === "string") throw new ComposerError(result.code)
      return result
    }

    const target = this.#connection()
    if (!target) throw new ComposerError("not_paired")
    let response, result
    try {
      response = await fetch(`${target.endpoint}/${action}`, {
        method: "POST",
        headers: { authorization: `Bearer ${target.token}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(action === "probe" ? 4000 : 16000),
      })
      result = await response.json()
    } catch {
      throw new ComposerError(action === "probe" ? "unreachable" : "unconfirmed")
    }
    if (!response.ok) throw new ComposerError(typeof result?.code === "string" ? result.code : "unconfirmed")
    return result
  }

  async probe() {
    try {
      return await this.#request("probe", {})
    } catch (error) {
      return { available: false, reason: error instanceof ComposerError ? error.code : "unreachable" }
    }
  }

  async attach({ comment, source, images = [] } = {}) {
    if (typeof comment !== "string" || !comment.trim() || comment.length > 2000 || !Array.isArray(images) || images.length > 1) {
      throw new ComposerError("invalid_payload")
    }
    const image = images.length ? await encodeImage(images[0]) : undefined
    return this.#request("attach", { comment, source, image })
  }
}

export const composer = new ComposerClient()

async function encodeImage(image) {
  if (!(image instanceof Blob) || image.type !== "image/png" || image.size > maxImageBytes || !image.size) {
    throw new ComposerError("invalid_payload")
  }
  const bytes = new Uint8Array(await image.arrayBuffer())
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}
