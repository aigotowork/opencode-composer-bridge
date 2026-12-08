export interface Source {
  url?: string
  label?: string
  selector?: string
  text?: string
}

/** PNG Blob/File, raw base64, PNG data URL, or absolute HTTP(S) image URL. */
export type ImageInput = Blob | string

export interface Attachment {
  comment: string
  source?: Source
  images?: readonly ImageInput[]
}

export interface Receipt {
  id: string
  images: number
}

export type Failure = "unreachable" | "composer_unavailable" | "session_changed" | "busy" |
  "invalid_payload" | "image_unsupported" | "image_unreachable" | "unconfirmed"

export type Probe =
  | { available: true; target: { label: string }; capabilities: { note: true; image: null | { mime: "image/png"; maxBytes: number; maxCount: 1 } } }
  | { available: false; reason: Failure }

/** Consumer-owned port, also implemented by isolated UI fixtures. */
export interface ComposerPort {
  probe(): Promise<Probe>
  attach(input: Attachment): Promise<Receipt>
}

export class ComposerError extends Error {
  readonly code: Failure
  constructor(code: Failure)
}

export class ComposerClient implements ComposerPort {
  probe(): Promise<Probe>
  attach(input: Attachment): Promise<Receipt>
}

export const composer: ComposerClient
