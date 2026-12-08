export const BridgeContract = Object.freeze({
  name: "opencode-composer-bridge",
  version: 1,
  ports: Object.freeze([47391, 58137, 61943]),
  path: "/v1/composer",
  maxImageBytes: 512 * 1024,
  image: Object.freeze({ mime: "image/png", maxBytes: 512 * 1024, maxCount: 1 }),
})

export class ComposerError extends Error {
  constructor(code) {
    super(`OpenCode Composer: ${code}`)
    this.name = "ComposerError"
    this.code = code
  }
}

export class AttachmentPayload {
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
