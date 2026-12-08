import { AttachmentPayload, BridgeContract, ComposerError } from "./contract.mjs"

export { ComposerError } from "./contract.mjs"

class ImageAttachment {
  static async encode(input) {
    if (typeof input === "string") {
      if (/^https?:\/\//i.test(input)) {
        const image = { type: "url", url: input }
        AttachmentPayload.validateImage(image)
        return image
      }
      return { type: "base64", data: AttachmentPayload.validateBase64(input.replace(/^data:image\/png;base64,/, "")) }
    }
    if (!(input instanceof Blob) || input.type !== "image/png" || !input.size || input.size > BridgeContract.maxImageBytes) {
      throw new ComposerError("invalid_payload")
    }
    return this.fromBytes(new Uint8Array(await input.arrayBuffer()))
  }

  static fromBytes(bytes) {
    let binary = ""
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return { type: "base64", data: AttachmentPayload.validateBase64(btoa(binary)) }
  }
}

export class ComposerClient {
  async #discover() {
    for (const port of BridgeContract.ports) {
      const endpoint = `http://127.0.0.1:${port}${BridgeContract.path}`
      try {
        const response = await fetch(`${endpoint}/probe`, {
          method: "POST", credentials: "omit", redirect: "error", cache: "no-store",
          referrerPolicy: "no-referrer", signal: AbortSignal.timeout(1500),
        })
        const result = await response.json()
        if (response.ok && result.bridge === BridgeContract.name && result.version === BridgeContract.version &&
          typeof result.available === "boolean") return { endpoint, result }
      } catch {
        // Try only the next declared port; there is no general port scan.
      }
    }
    throw new ComposerError("unreachable")
  }

  async probe() {
    try {
      const { result } = await this.#discover()
      const { bridge, version, ...state } = result
      return state
    } catch {
      return { available: false, reason: "unreachable" }
    }
  }

  async attach(input = {}) {
    AttachmentPayload.validate(input)
    const { comment, source, images = [] } = input
    if (!Array.isArray(images) || images.length > 1) throw new ComposerError("invalid_payload")
    const image = images.length ? await ImageAttachment.encode(images[0]) : undefined
    const { endpoint, result: state } = await this.#discover()
    if (!state.available) throw new ComposerError(state.reason)
    if (image && !state.capabilities.image) throw new ComposerError("image_unsupported")
    let response, result
    try {
      response = await fetch(`${endpoint}/attach`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ comment, source, image }), credentials: "omit", redirect: "error",
        cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(26000),
      })
      result = await response.json()
    } catch {
      throw new ComposerError("unconfirmed")
    }
    if (!response.ok) throw new ComposerError(result?.code ?? "unconfirmed")
    if (typeof result?.id !== "string" || !Number.isInteger(result.images)) throw new ComposerError("unconfirmed")
    return result
  }
}

export const composer = new ComposerClient()
