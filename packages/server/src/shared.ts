import { Effect, Schema } from "effect"
import { BadRequestError } from "./schemas/errors.js"

const applicationUserIdMessage =
  "userId must be a string of 1–256 characters using A-Z, a-z, 0-9, _ or -"

export const ApplicationUserId = Schema.String.check(
  Schema.makeFilter(
    (value) =>
      (value.length >= 1 && value.length <= 256 && !/[^A-Za-z0-9_-]/.test(value)) ||
      applicationUserIdMessage
  )
)

export const applicationUserIdBadRequest = () =>
  new BadRequestError({ message: applicationUserIdMessage })

export const validateApplicationUserId = (value: unknown) =>
  Schema.is(ApplicationUserId)(value) ? Effect.void : Effect.fail(applicationUserIdBadRequest())

/**
 * Shared Passlock configuration accepted as the second argument by most
 * `@passlock/server` operations.
 *
 * @category Configuration
 */
export type PasslockOptions = {
  /**
   * Identifier of the Passlock tenancy the request is scoped to.
   */
  tenancyId: string

  /**
   * Override the default Passlock API base URL.
   *
   * @default https://api.passlock.dev
   */
  endpoint?: string
}

/**
 * Shared Passlock configuration for operations that call authenticated
 * Passlock REST APIs.
 *
 * @category Configuration
 */
export interface AuthenticatedOptions extends PasslockOptions {
  /**
   * Secret API key used to authenticate the request.
   */
  apiKey: string
}

export class UnexpectedError extends Error {
  readonly _tag: string

  constructor(data: { _tag: string; message: string }) {
    super(data.message)
    this._tag = data._tag
  }

  override readonly toString = (): string => `${this.message} (_tag: ${this._tag})`
}
