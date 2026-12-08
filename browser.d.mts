export interface Source {
  url?: string
  label?: string
  selector?: string
  text?: string
}

export type Failure = "not_paired" | "unreachable" | "expired" | "wrong_origin" | "session_changed" |
  "composer_unavailable" | "busy" | "invalid_payload" | "image_unsupported" | "unconfirmed"

export type Probe =
  | { available: true; target: { label: string }; capabilities: { note: true; image: null | { mime: "image/png"; maxBytes: number; maxCount: 1 } } }
  | { available: false; reason: Failure }

export class ComposerError extends Error {
  readonly code: Failure
  constructor(code: Failure)
}

export class ComposerClient {
  probe(): Promise<Probe>
  attach(input: { comment: string; source?: Source; images?: readonly Blob[] }): Promise<{ id: string; images: number }>
}

export const composer: ComposerClient
