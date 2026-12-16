import { Cache, Data, Effect, type Layer, Match, pipe, Schema } from "effect"

import * as jose from "jose"
import {
  fetchNetwork,
  matchStatus,
  type NetworkFetch,
  NetworkFetchLive,
  type NetworkPayloadError,
  type NetworkRequestError,
  type NetworkResponseError,
} from "../network.js"
import { ForbiddenError, InvalidCodeError } from "../schemas/errors.js"
import {
  IdTokenSchema,
  type PasskeyCodeExchangeResult,
  PasskeyCodeExchangeResultSchema,
  type PasskeyVerificationResult,
} from "../schemas/passkeyResult.js"

import type { AuthenticatedOptions, PasslockOptions } from "../shared.js"

/**
 * Options for exchanging a short-lived Passlock code for an
 * {@link PasskeyCodeExchangeResult}.
 *
 * @category Passkey verification
 */
export interface ExchangeCodeOptions {
  /**
   * Short-lived code emitted by `@passlock/browser`.
   */
  code: string
}

/**
 * Exchange a short-lived Passlock code for details about the completed
 * registration or authentication operation using `GET /v2/{tenancyId}/code/{code}`.
 *
 * @param options Code exchange request options.
 * @param config Shared Passlock configuration for the request.
 * @param fetchLayer Optional fetch service override for testing or custom runtimes.
 * @returns An Effect that succeeds with the resolved {@link PasskeyCodeExchangeResult}.
 *
 * @category Passkey verification
 */
export const exchangeCode = (
  options: ExchangeCodeOptions,
  config: AuthenticatedOptions,
  fetchLayer: Layer.Layer<NetworkFetch> = NetworkFetchLive
): Effect.Effect<PasskeyCodeExchangeResult, InvalidCodeError | ForbiddenError> =>
  pipe(
    Effect.gen(function* () {
      const baseUrl = config.endpoint ?? "https://api.passlock.dev"
      const { tenancyId } = config
      const { code } = options
      const url = new URL(`/v2/${tenancyId}/code/${code}`, baseUrl)

      const headers = {
        authorization: `Bearer ${config.apiKey}`,
      } as const

      const response = yield* fetchNetwork(url, "get", undefined, { headers })

      const encoded: PasskeyCodeExchangeResult | InvalidCodeError | ForbiddenError =
        yield* matchStatus(response, {
          "2xx": ({ json }) =>
            pipe(json, Effect.flatMap(Schema.decodeUnknownEffect(PasskeyCodeExchangeResultSchema))),
          orElse: ({ json }) =>
            pipe(
              json,
              Effect.flatMap(
                Schema.decodeUnknownEffect(Schema.Union([InvalidCodeError, ForbiddenError]))
              )
            ),
        })

      return yield* pipe(
        Match.value(encoded),
        Match.tag("PasskeyCodeExchangeResult", (verificationResult) =>
          Effect.succeed(verificationResult)
        ),
        Match.tag("@error/InvalidCode", (err) => Effect.fail(err)),
        Match.tag("@error/Forbidden", (err) => Effect.fail(err)),
        Match.exhaustive
      )
    }),
    Effect.catchTags({
      "@error/NetworkPayload": (err: NetworkPayloadError) => Effect.die(err),
      "@error/NetworkRequest": (err: NetworkRequestError) => Effect.die(err),
      "@error/NetworkResponse": (err: NetworkResponseError) => Effect.die(err),
      SchemaError: (err) => Effect.die(err),
    }),
    Effect.provide(fetchLayer)
  )

/**
 * Error returned when `verifyIdToken` cannot decode or validate the supplied
 * token.
 *
 * @category Passkey verification
 */
export class VerificationError extends Data.TaggedError("@error/Verification")<{
  message: string
}> {}

/**
 * Options for locally verifying a Passlock `id_token`.
 *
 * @category Passkey verification
 */
export interface VerifyIdTokenOptions {
  /**
   * JWT to decode and verify.
   */
  token: string
}

/**
 * Decode and verify a Passlock `id_token` using the Passlock JWKS endpoint.
 *
 * The JWKS endpoint is derived from `endpoint` and cached between calls in the
 * current process.
 *
 * @param options Code exchange request options.
 * @param config Shared Passlock configuration for token verification.
 * @returns An Effect that succeeds with a decoded {@link PasskeyVerificationResult}.
 *
 * @category Passkey verification
 */
export const verifyIdToken = (
  options: VerifyIdTokenOptions,
  config: PasslockOptions
): Effect.Effect<PasskeyVerificationResult, VerificationError> =>
  pipe(
    Effect.gen(function* () {
      const JWKS = yield* Cache.get(remoteJwksCache, config.endpoint)

      const { payload } = yield* Effect.tryPromise({
        catch: (err) => {
          return err instanceof Error
            ? new VerificationError({ message: err.message })
            : new VerificationError({ message: String(err) })
        },
        try: () =>
          jose.jwtVerify(options.token, JWKS, {
            audience: config.tenancyId,
            issuer: "passlock.dev",
          }),
      })

      const idToken = yield* Schema.decodeUnknownEffect(IdTokenSchema)({
        ...payload,
        _tag: "IdToken",
      })

      const verificationResult: PasskeyVerificationResult = {
        _tag: "PasskeyVerificationResult",
        id: idToken["jti"],
        authenticatorId: idToken["a:id"],
        authenticatorType: "passkey",
        createdAt: idToken.iat * 1000,
        expiresAt: idToken.exp * 1000,
        passkey: {
          userVerified: idToken["pk:uv"],
          verified: true,
        },
        userId: idToken.sub,
      }

      return verificationResult
    }),
    Effect.catchTag("SchemaError", (err) => Effect.die(err))
  )

const createJwks = (endpoint?: string) =>
  Effect.sync(() => {
    const baseUrl = endpoint ?? "https://api.passlock.dev"

    return jose.createRemoteJWKSet(new URL("/v2/.well-known/jwks.json", baseUrl))
  })

const remoteJwksCache = pipe(
  Cache.make({ lookup: createJwks, capacity: Number.POSITIVE_INFINITY }),
  Effect.runSync
)
