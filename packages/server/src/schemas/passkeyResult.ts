import { Schema } from "effect"
import type { satisfy } from "./satisfy.js"

/* PasskeyVerificationResult */

/**
 * Schema for the passkey verification payload produced after verifying an `id_token`.
 *
 * @category Passkey verification
 */
export const PasskeyVerificationResultSchema = Schema.TaggedStruct("PasskeyVerificationResult", {
  id: Schema.String,
  authenticatorId: Schema.String,
  authenticatorType: Schema.Literal("passkey"),
  createdAt: Schema.Number,
  expiresAt: Schema.Number,
  passkey: Schema.optional(
    Schema.Struct({
      userVerified: Schema.Boolean,
      verified: Schema.Boolean,
    })
  ),
  userId: Schema.String,
})

/**
 * PasskeyVerificationResult payload describing a completed authentication or registration
 * operation.
 *
 * @category Passkey verification
 */
export type PasskeyVerificationResult = {
  readonly _tag: "PasskeyVerificationResult"
  readonly id: string
  readonly userId: string
  readonly createdAt: number
  readonly authenticatorId: string
  readonly authenticatorType: "passkey"
  readonly passkey?:
    | {
        readonly userVerified: boolean
        readonly verified: boolean
      }
    | undefined
  readonly expiresAt: number
}

/**
 * Type guard for {@link PasskeyVerificationResult}.
 *
 * @category Passkey verification
 */
export const isPasskeyVerificationResult = (
  payload: unknown
): payload is PasskeyVerificationResult => Schema.is(PasskeyVerificationResultSchema)(payload)

type _PasskeyVerificationResult = satisfy<
  typeof PasskeyVerificationResultSchema.Type,
  PasskeyVerificationResult
>

/**
 * Schema for the richer passkey verification payload returned by `exchangeCode`.
 *
 * @category Passkey verification
 */
export const PasskeyCodeExchangeResultSchema = Schema.TaggedStruct("PasskeyCodeExchangeResult", {
  id: Schema.String,
  authenticatorId: Schema.String,
  authenticatorType: Schema.Literal("passkey"),
  createdAt: Schema.Number,
  expiresAt: Schema.Number,
  passkey: Schema.optional(
    Schema.Struct({
      platformName: Schema.optional(Schema.String),
      userVerified: Schema.Boolean,
      verified: Schema.Boolean,
    })
  ),
  userId: Schema.String,
  metadata: Schema.Struct({
    ipAddress: Schema.optional(Schema.String),
    userAgent: Schema.optional(Schema.String),
  }),
})

/**
 * Code exchange payload returned by `exchangeCode`.
 *
 * In addition to the verification fields it includes request metadata such as
 * IP address and user agent when available.
 *
 * @category Passkey verification
 */
export type PasskeyCodeExchangeResult = {
  readonly _tag: "PasskeyCodeExchangeResult"
  readonly id: string
  readonly authenticatorId: string
  readonly authenticatorType: "passkey"
  readonly passkey?:
    | {
        readonly userVerified: boolean
        readonly verified: boolean
        readonly platformName?: string | undefined
      }
    | undefined
  readonly createdAt: number
  readonly expiresAt: number
  readonly userId: string
  readonly metadata: {
    readonly ipAddress?: string | undefined
    readonly userAgent?: string | undefined
  }
}

/**
 * Type guard for {@link PasskeyCodeExchangeResult}.
 *
 * @category Passkey verification
 */
export const isPasskeyCodeExchangeResult = (
  payload: unknown
): payload is PasskeyCodeExchangeResult => Schema.is(PasskeyCodeExchangeResultSchema)(payload)

type _PasskeyCodeExchangeResult = satisfy<
  typeof PasskeyCodeExchangeResultSchema.Type,
  PasskeyCodeExchangeResult
>

/**
 * Schema for the Passlock JWT claims used by {@link PasskeyVerificationResultSchema}.
 *
 * @category Passkey verification
 */
export const IdTokenSchema = Schema.TaggedStruct("IdToken", {
  "a:id": Schema.String,
  "a:typ": Schema.String,
  aud: Schema.String,
  exp: Schema.Number,
  iat: Schema.Number,
  iss: Schema.Literal("passlock.dev"),
  jti: Schema.String,
  "pk:uv": Schema.Boolean,
  sub: Schema.String,
})

/**
 * Decoded Passlock JWT claims used internally when verifying `id_token`
 * payloads.
 *
 * @category Passkey verification
 */
export type IdToken = {
  readonly "a:id": string
  readonly "a:typ": string
  readonly aud: string
  readonly exp: number
  readonly iat: number
  readonly iss: "passlock.dev"
  readonly jti: string
  readonly "pk:uv": boolean
  readonly sub: string
  readonly _tag: "IdToken"
}

/**
 * Type guard for {@link IdToken}.
 *
 * @category Passkey verification
 */
export const isIdToken = (payload: unknown): payload is IdToken => Schema.is(IdTokenSchema)(payload)

type _IdToken = satisfy<typeof IdTokenSchema.Type, IdToken>
