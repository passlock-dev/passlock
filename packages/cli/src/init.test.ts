import { describe, expect, it } from "@effect/vitest"
import { Effect, Result } from "effect"
import { completeSignup, resendSignup, startSignup } from "./init.js"
import { NetworkFetch } from "./network.js"

describe("verified CLI signup requests", () => {
  it.effect(
    "starts, resends and completes without sending an API key request before verification",
    () => {
      const paths: string[] = []
      const fetchMock: typeof fetch = async (input, init) => {
        paths.push(new URL(String(input)).pathname)
        const body = JSON.parse(String(init?.body)) as Record<string, string>
        if (paths.length === 1) {
          expect(body).toEqual({ email: "ada@example.com", firstName: "Ada", lastName: "Lovelace" })
          return Response.json(
            { attemptId: "attempt", challengeId: "first", secret: "secret1", expiresAt: 123 },
            { status: 202 }
          )
        }
        if (paths.length === 2) {
          expect(body).toEqual({ attemptId: "attempt", challengeId: "first", secret: "secret1" })
          return Response.json(
            { attemptId: "attempt", challengeId: "second", secret: "secret2", expiresAt: 456 },
            { status: 202 }
          )
        }
        expect(body).toEqual({
          attemptId: "attempt",
          challengeId: "second",
          secret: "secret2",
          code: "123456",
        })
        return Response.json({ _tag: "TenancyData", tenancyId: "dev", apiKey: "key" })
      }
      return Effect.gen(function* () {
        const first = yield* startSignup(
          { email: "ada@example.com", firstName: "Ada", lastName: "Lovelace" },
          "https://api.example.test"
        )
        const second = yield* resendSignup(first, "https://api.example.test")
        const completed = yield* completeSignup(second, "123456", "https://api.example.test")
        expect(completed).toMatchObject({ tenancyId: "dev", apiKey: "key" })
        expect(paths).toEqual([
          "/v2/signup/challenges",
          "/v2/signup/challenges/resend",
          "/v2/signup/complete",
        ])
      }).pipe(Effect.provideService(NetworkFetch, fetchMock))
    }
  )

  it.effect("preserves rate limits and already-completed outcomes", () => {
    let count = 0
    const fetchMock: typeof fetch = async () => {
      count++
      return count === 1
        ? Response.json(
            { _tag: "@error/ChallengeRateLimited", message: "Wait", retryAfterSeconds: 42 },
            { status: 429 }
          )
        : Response.json(
            { _tag: "@error/SignupFlow", reason: "alreadyCompleted", message: "Completed" },
            { status: 409 }
          )
    }
    return Effect.gen(function* () {
      const input = {
        attemptId: "attempt",
        challengeId: "challenge",
        secret: "secret",
        expiresAt: 123,
      }
      const limited = yield* Effect.result(resendSignup(input, "https://api.example.test"))
      expect(Result.isFailure(limited) && limited.failure._tag).toBe("@error/ChallengeRateLimited")
      const completed = yield* Effect.result(
        completeSignup(input, "123456", "https://api.example.test")
      )
      expect(Result.isFailure(completed) && completed.failure._tag).toBe("@error/SignupFlow")
      if (Result.isFailure(completed) && completed.failure._tag === "@error/SignupFlow")
        expect(completed.failure.reason).toBe("alreadyCompleted")
    }).pipe(Effect.provideService(NetworkFetch, fetchMock))
  })
})
