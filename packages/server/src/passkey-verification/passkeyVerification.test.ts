import { describe, it, vi } from "@effect/vitest"
import { Effect, Layer, pipe } from "effect"
import * as jose from "jose"
import { expect } from "vitest"
import { getHeaderValue } from "../../test/utils.js"
import {
  isPasskeyVerificationResult,
  Passlock,
  verifyIdToken as verifyIdTokenSafe,
} from "../index.js"
import { NetworkFetch } from "../network.js"
import { exchangeCode, verifyIdToken } from "./passkeyVerification.js"

const code = "dummyCode"
const tenancyId = "dummyTenancyId"
const apiKey = "dummyApiKey"

const exchangeResponse = {
  _tag: "PasskeyCodeExchangeResult",
  id: "dummyAuthenticatorId",
  authenticatorId: "dummyAuthenticatorId",
  authenticatorType: "passkey",
  createdAt: Date.now(),
  expiresAt: Date.now() + 1000,
  passkey: {
    userVerified: true,
    verified: true,
  },
  userId: "dummyUserId",
  metadata: {
    ipAddress: "127.0.0.1",
    userAgent: "Safari",
  },
}

describe(exchangeCode.name, () => {
  describe("when the code is valid", () => {
    it.effect("should return the code exchange result", () =>
      Effect.gen(function* () {
        let invokedUrl: string | undefined
        let method: string | undefined

        const testFetch = vi.fn<typeof fetch>((url, init) => {
          invokedUrl = String(url)
          method = init?.method
          return Promise.resolve(
            new Response(JSON.stringify(exchangeResponse), {
              status: 200,
            })
          )
        })

        const exchangeResult = yield* exchangeCode(
          { code },
          { apiKey, tenancyId },
          Layer.succeed(NetworkFetch, testFetch)
        )

        expect(exchangeResult._tag).toEqual("PasskeyCodeExchangeResult")
        expect(exchangeResult.metadata.ipAddress).toEqual("127.0.0.1")
        expect(exchangeResult.metadata.userAgent).toEqual("Safari")

        expect(invokedUrl).toEqual(`https://api.passlock.dev/v2/${tenancyId}/code/${code}`)

        expect(method).toEqual("GET")
      })
    )
  })

  describe("when the code is invalid", () => {
    it.effect("should return an error", () =>
      Effect.gen(function* () {
        const errorResponse = {
          _tag: "@error/InvalidCode",
          message: "Code expired",
        }

        const testFetch = vi.fn<typeof fetch>(() =>
          Promise.resolve(new Response(JSON.stringify(errorResponse), { status: 404 }))
        )

        const error = yield* pipe(
          exchangeCode({ code }, { apiKey, tenancyId }, Layer.succeed(NetworkFetch, testFetch)),
          Effect.flip
        )

        expect(error._tag).toEqual("@error/InvalidCode")
      })
    )
  })

  it.effect("should include the tenancyId in the path", () =>
    Effect.gen(function* () {
      let invokedUrl: string | null = null

      const testFetch = vi.fn<typeof fetch>((url) => {
        invokedUrl = String(url)
        return Promise.resolve(
          new Response(JSON.stringify(exchangeResponse), {
            status: 200,
          })
        )
      })

      yield* exchangeCode({ code }, { apiKey, tenancyId }, Layer.succeed(NetworkFetch, testFetch))

      expect(invokedUrl).toEqual(`https://api.passlock.dev/v2/${tenancyId}/code/${code}`)
    })
  )

  it.effect("should supply the API Key as a header", () =>
    Effect.gen(function* () {
      let authorizationHeader: string | null = null

      const testFetch = vi.fn<typeof fetch>((_, init) => {
        if (init?.headers) {
          authorizationHeader = getHeaderValue(init.headers, "authorization")
        }

        return Promise.resolve(
          new Response(JSON.stringify(exchangeResponse), {
            status: 200,
          })
        )
      })

      yield* exchangeCode({ code }, { apiKey, tenancyId }, Layer.succeed(NetworkFetch, testFetch))

      expect(authorizationHeader).toEqual("Bearer dummyApiKey")
    })
  )

  it.effect("should return forbidden if the API key is invalid", () =>
    Effect.gen(function* () {
      const forbiddenResponse = {
        _tag: "@error/Forbidden",
        message: "Go away",
      }

      const testFetch = vi.fn<typeof fetch>(() =>
        Promise.resolve(new Response(JSON.stringify(forbiddenResponse), { status: 403 }))
      )

      const error = yield* pipe(
        exchangeCode({ code }, { apiKey, tenancyId }, Layer.succeed(NetworkFetch, testFetch)),
        Effect.flip
      )

      expect(error._tag).toEqual("@error/Forbidden")
    })
  )
})

describe(verifyIdToken.name, () => {
  it.effect("should return the verificationResult for a valid token", () =>
    Effect.gen(function* () {
      const { privateKey, publicKey } = yield* Effect.tryPromise(() =>
        jose.generateKeyPair("RS256")
      )

      const publicJwk = yield* Effect.tryPromise(() => jose.exportJWK(publicKey))
      publicJwk.kid = "test-kid"
      publicJwk.alg = "RS256"
      const jwks = { keys: [publicJwk] }

      const issuedAt = Math.floor(Date.now() / 1000)
      const expiresAt = issuedAt + 60

      const token = yield* Effect.tryPromise(() =>
        new jose.SignJWT({
          "a:id": "dummyAuthenticatorId",
          "a:typ": "passkey",
          aud: tenancyId,
          iss: "passlock.dev",
          jti: "dummyJti",
          "pk:uv": true,
          sub: "dummyUserId",
        })
          .setProtectedHeader({
            alg: "RS256",
            ...(publicJwk.kid ? { kid: publicJwk.kid } : {}),
          })
          .setIssuedAt(issuedAt)
          .setExpirationTime(expiresAt)
          .sign(privateKey)
      )

      const mockGlobalFetch = Effect.sync(() => {
        const originalFetch = globalThis.fetch

        globalThis.fetch = vi.fn<typeof fetch>(() =>
          Promise.resolve(
            new Response(JSON.stringify(jwks), {
              headers: { "Content-Type": "application/json" },
              status: 200,
            })
          )
        )

        return originalFetch
      })

      const restoreGlobalFetch = (originalFetch: typeof fetch) =>
        Effect.sync(() => {
          globalThis.fetch = originalFetch
        })

      const verificationResult = yield* Effect.acquireUseRelease(
        mockGlobalFetch,
        () =>
          Effect.gen(function* () {
            const verificationResult = yield* verifyIdToken({ token }, { tenancyId })
            const repeated = yield* verifyIdToken({ token }, { tenancyId })
            expect(repeated).toEqual(verificationResult)
            const standalone = yield* Effect.promise(() =>
              verifyIdTokenSafe({ token }, { tenancyId })
            )
            const client = new Passlock({ tenancyId, apiKey })
            const classResult = yield* Effect.promise(() => client.verifyIdToken({ token }))
            expect(standalone.success).toBe(true)
            expect(classResult.success).toBe(true)
            expect(isPasskeyVerificationResult(standalone)).toBe(true)
            expect(isPasskeyVerificationResult(classResult)).toBe(true)
            expect(standalone).toEqual(verificationResult)
            expect(classResult).toEqual(verificationResult)
            expect(globalThis.fetch).toHaveBeenCalledOnce()
            return verificationResult
          }),
        restoreGlobalFetch
      )

      expect(verificationResult._tag).toEqual("PasskeyVerificationResult")
      expect(verificationResult.userId).toEqual("dummyUserId")
      expect(verificationResult.authenticatorId).toEqual("dummyAuthenticatorId")
      expect(verificationResult.passkey?.verified).toBe(true)
      expect(verificationResult.passkey?.userVerified).toBe(true)
    })
  )
})
