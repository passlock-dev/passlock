import { Effect, Layer, Result } from "effect"
import { describe, expect, it, vi } from "vitest"
import { NetworkFetch } from "../network.js"
import { deleteUser } from "./passkey.js"

const config = { tenancyId: "Tenant /", apiKey: "test-key", endpoint: "https://custom.example" }
const userId = "User_42-west"

const passkeyDeletionSignals = [
  { rpId: "login.example", credentialId: "YQ" },
  { rpId: "accounts.example", credentialId: "Yg" },
]
const deleted = { _tag: "UserCredentialsDeleted", passkeyDeletionSignals }

describe("user credential deletion", () => {
  it.each(["0", "00042", "12345", userId, userId.toLowerCase(), "credentials", "X".repeat(256)])(
    "preserves the exact ID %j and sends one authenticated deletion request",
    async (userId) => {
      const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(deleted))
      const value = await Effect.runPromise(
        deleteUser({ userId }, config, Layer.succeed(NetworkFetch, fetch))
      )
      expect(value).toEqual(deleted)
      expect(fetch).toHaveBeenCalledTimes(1)
      const call = fetch.mock.calls[0]
      if (!call) throw new Error("Expected a deletion request")
      const [target, init] = call
      const url = new URL(String(target))
      expect(url.pathname).toBe(`/v2/Tenant%20%2F/users/${userId}`)
      expect(url.search).toBe("")
      expect(init?.method?.toLowerCase()).toBe("delete")
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-key")
      expect(init?.redirect).toBe("error")
    }
  )

  it("accepts success responses from servers predating device signals", async () => {
    const fetch = vi.fn(async () => Response.json({ _tag: "UserCredentialsDeleted" }))
    const value = await Effect.runPromise(
      deleteUser({ userId }, config, Layer.succeed(NetworkFetch, fetch))
    )
    expect(value.passkeyDeletionSignals).toEqual([])
  })

  for (const status of [409, 503]) {
    it(`returns a typed failure for ${status} without retrying`, async () => {
      const fetch = vi.fn<typeof globalThis.fetch>(async () =>
        Response.json(
          { _tag: "@error/UserCredentialsDeletion", message: "Retry later" },
          { status }
        )
      )
      const result = await Effect.runPromise(
        deleteUser({ userId }, config, Layer.succeed(NetworkFetch, fetch)).pipe(Effect.result)
      )
      expect(Result.isFailure(result)).toBe(true)
      expect(fetch).toHaveBeenCalledTimes(1)
    })
  }

  it.each([
    12345,
    null,
    "",
    "x".repeat(257),
    " User",
    "User ",
    ".",
    "..",
    "a/b",
    "%2F",
    "private@example.com",
    "é",
    "User\n",
    "User\r",
    "User\u2028",
    "User\u2029",
  ])("rejects an invalid ID %j before sending a request", async (userId) => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    const result = await Effect.runPromise(
      deleteUser({ userId: userId as string }, config, Layer.succeed(NetworkFetch, fetch)).pipe(
        Effect.result
      )
    )
    expect(Result.isFailure(result) && result.failure).toMatchObject({
      _tag: "@error/BadRequest",
      message: "userId must be a string of 1–256 characters using A-Z, a-z, 0-9, _ or -",
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it("exposes result envelopes through class and standalone APIs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(deleted))
    )
    vi.resetModules()
    try {
      const {
        Passlock,
        deleteUser: deleteSafe,
        deleteUserCredentials,
      } = await import("../index.js")
      const passlock = new Passlock(config)
      for (const result of [
        await deleteSafe({ userId }, config),
        await passlock.deleteUser({ userId }),
        await deleteUserCredentials({ userId }, config),
        await passlock.deleteUserCredentials({ userId }),
      ]) {
        expect(result.success).toBe(true)
        if (result.success) expect(result.value).toEqual(deleted)
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
