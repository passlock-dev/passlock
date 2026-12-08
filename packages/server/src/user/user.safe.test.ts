import { inspect } from "node:util"
import { afterEach, describe, expect, it, vi } from "vitest"
import type * as Public from "../index.js"

const config = {
  tenancyId: "tenant/segment",
  apiKey: "API_KEY_SENTINEL",
  endpoint: "https://custom.example",
}
const userId = "User_00042"
const cursor = "CURSOR_SENTINEL +/?%2B"
const profile = { userId, aliases: ["ALIAS_SENTINEL"], lastActivityAt: 123 }
const summary = {
  ...profile,
  userId: "legacy/id with a space",
  counts: { passkey: 1, totpAuthenticator: 2, mailboxChallenge: 0 },
}
const event = {
  id: "activity-id",
  kind: "FutureEventKind",
  resourceKind: "user",
  resourceId: userId,
  message: "EVENT_SENTINEL",
  occurredAt: 123,
  grouped: true,
  source: "future-source",
}
const commonFailures = [
  [400, "@error/BadRequest"],
  [401, "@error/Unauthorized"],
  [403, "@error/Forbidden"],
  [503, "@error/UserUnavailable"],
] as const
const userFailures = [...commonFailures, [404, "@error/NotFound"]] as const
const accountFailures = [...userFailures, [409, "@error/UserConflict"]] as const
const operations = [
  {
    name: "listUsers",
    options: { cursor },
    method: "GET",
    suffix: "",
    response: { _tag: "FindAllUsers", records: [summary], cursor: null },
    guard: "isFindAllUsers",
    failures: commonFailures,
  },
  {
    name: "getUser",
    options: { userId },
    method: "GET",
    suffix: `/${userId}`,
    response: { _tag: "User", ...profile, suspended: false },
    guard: "isUser",
    failures: userFailures,
  },
  {
    name: "listUserEvents",
    options: { userId, cursor },
    method: "GET",
    suffix: `/${userId}/events`,
    response: { _tag: "FindAllUserEvents", records: [event], cursor },
    guard: "isFindAllUserEvents",
    failures: accountFailures,
  },
  {
    name: "suspendUser",
    options: { userId },
    method: "POST",
    suffix: `/${userId}/suspend`,
    response: { _tag: "UserSuspended", userId, suspended: true },
    guard: "isUserSuspended",
    failures: accountFailures,
  },
] as const

const load = async () => {
  const fetchImpl = vi.fn<typeof fetch>()
  vi.stubGlobal("fetch", fetchImpl)
  const sdk = await import("../index.js")
  const { UnexpectedError } = await import("../shared.js")
  return { sdk, fetchImpl, client: new sdk.Passlock(config), UnexpectedError }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe("public user management SDK", () => {
  for (const operation of operations) {
    it(`${operation.name} returns the same allowlisted result from the class and standalone API`, async () => {
      const { sdk, client, fetchImpl } = await load()
      fetchImpl.mockImplementation(async () =>
        Response.json({
          ...operation.response,
          account: "private",
          ...("records" in operation.response && {
            records: operation.response.records.map((record) => ({
              ...record,
              actorId: "private",
            })),
          }),
        })
      )
      const fn = sdk[operation.name] as (
        options: typeof operation.options,
        config: Public.AuthenticatedOptions
      ) => Promise<Public.Result<{ _tag: string }, { _tag: string }>>
      const method = client[operation.name].bind(client) as (
        options: typeof operation.options
      ) => ReturnType<typeof fn>
      for (const result of [await fn(operation.options, config), await method(operation.options)]) {
        expect(result.success).toBe(true)
        expect(result._tag).toBe(operation.response._tag)
        if (result.success) expect(result.value).toBe(result)
        expect(sdk[operation.guard](result)).toBe(true)
        expect(JSON.parse(JSON.stringify(result))).toEqual(operation.response)
      }
      expect(fetchImpl).toHaveBeenCalledTimes(2)
      expect(fetchImpl.mock.calls[0]).toEqual(fetchImpl.mock.calls[1])
      const [input, init] = fetchImpl.mock.calls[0] ?? []
      const url = new URL(String(input))
      expect(url.origin + url.pathname).toBe(
        `https://custom.example/v2/tenant%2Fsegment/users${operation.suffix}`
      )
      expect(url.searchParams.getAll("cursor")).toEqual(
        "cursor" in operation.options ? [cursor] : []
      )
      expect(init).toMatchObject({ method: operation.method, redirect: "error" })
      expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${config.apiKey}`)
      expect(init).not.toHaveProperty("body")
    })

    it(`${operation.name} accepts only documented status and tag pairs`, async () => {
      const { sdk, client, fetchImpl } = await load()
      const method = client[operation.name].bind(client) as (
        options: typeof operation.options
      ) => Promise<Public.Result<{ _tag: string }, { _tag: string; message: string }>>
      for (const [status, tag] of operation.failures) {
        const body = { _tag: tag, message: "Safe message" }
        fetchImpl.mockResolvedValueOnce(Response.json({ ...body, extra: "private" }, { status }))
        const result = await method(operation.options)
        expect(result.failure).toBe(true)
        if (result.failure) {
          expect(result.error).toBe(result)
          expect(result.error.message).toBe(body.message)
        }
        expect(JSON.parse(JSON.stringify(result))).toEqual(body)
        if (status === 503) expect(sdk.isUserUnavailableError(result)).toBe(true)
        if (status === 409) expect(sdk.isUserConflictError(result)).toBe(true)
      }
      expect(fetchImpl).toHaveBeenCalledTimes(operation.failures.length)
    })
  }

  it("requests a first page without a cursor and traverses an empty continuation to terminal null", async () => {
    const { client, fetchImpl } = await load()
    fetchImpl
      .mockResolvedValueOnce(Response.json({ _tag: "FindAllUsers", records: [], cursor }))
      .mockResolvedValueOnce(
        Response.json({ _tag: "FindAllUsers", records: [summary], cursor: null })
      )
      .mockResolvedValueOnce(Response.json({ _tag: "FindAllUserEvents", records: [event], cursor }))
      .mockResolvedValueOnce(
        Response.json({ _tag: "FindAllUserEvents", records: [], cursor: null })
      )
    const users = await client.listUsers({})
    if (!users.success || users.value.cursor === null)
      throw new Error("Expected a directory cursor")
    expect(users.value.records).toEqual([])
    expect((await client.listUsers({ cursor: users.value.cursor }))._tag).toBe("FindAllUsers")
    const foundEvents = await client.listUserEvents({ userId })
    if (!foundEvents.success || foundEvents.value.cursor === null)
      throw new Error("Expected an event cursor")
    const last = await client.listUserEvents({ userId, cursor: foundEvents.value.cursor })
    if (!last.success) throw new Error("Expected a terminal event page")
    expect(last.value.cursor).toBeNull()
    expect(last.value.records).toEqual([])
    expect(
      fetchImpl.mock.calls.map(([input]) => new URL(String(input)).searchParams.get("cursor"))
    ).toEqual([null, cursor, null, cursor])
  })

  it("rejects invalid IDs and empty or non-string cursors before fetch", async () => {
    const { client, fetchImpl, sdk } = await load()
    for (const userId of ["", "a/b", " padded ", "%2F", "a".repeat(257), 7] as const) {
      const options = { userId } as Public.GetUserOptions
      for (const result of [
        await client.getUser(options),
        await client.listUserEvents(options),
        await client.suspendUser(options),
      ]) {
        expect(result.failure && sdk.isBadRequestError(result.error)).toBe(true)
      }
    }
    for (const cursor of ["", 1, null] as const) {
      const options = { cursor } as Public.ListUsersOptions
      expect((await client.listUsers(options))._tag).toBe("@error/BadRequest")
      expect((await client.listUserEvents({ ...options, userId }))._tag).toBe("@error/BadRequest")
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("rejects missing and dot-segment tenancy IDs before building the URL", async () => {
    const { sdk, fetchImpl } = await load()
    for (const tenancyId of ["", ".", ".."]) {
      const result = await sdk.listUsers({}, { ...config, tenancyId })
      expect(result._tag).toBe("@error/BadRequest")
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("rejects transport, redirect and malformed or mismatched suspension responses without replay or sensitive diagnostics", async () => {
    const { client, fetchImpl, UnexpectedError } = await load()
    const badResponses = [
      () => Promise.reject(new Error(`${userId} ${config.apiKey} ${cursor}`)),
      () => Promise.resolve(new Response(null, { status: 307 })),
      () => Promise.resolve(new Response(event.message)),
      () => Promise.resolve(Response.json({ _tag: "UserSuspended", userId, suspended: false })),
      () => Promise.resolve(Response.json(profile)),
      () => Promise.resolve(Response.json({ _tag: "@error/UserUnavailable" }, { status: 503 })),
      () =>
        Promise.resolve(
          Response.json({ _tag: "@error/UserUnavailable", message: event.message }, { status: 409 })
        ),
      () =>
        Promise.resolve(
          Response.json({ _tag: "@error/UserConflict", message: event.message }, { status: 500 })
        ),
    ]
    for (const respond of badResponses) {
      fetchImpl.mockClear()
      fetchImpl.mockImplementationOnce(respond)
      const failure = await client.suspendUser({ userId }).catch((error: unknown) => error)
      expect(failure).toBeInstanceOf(UnexpectedError)
      expect(failure).toMatchObject({
        _tag: "@error/Unexpected",
        message: "User management request failed",
      })
      for (const value of [userId, config.apiKey, cursor, ...profile.aliases, event.message]) {
        expect(inspect(failure)).not.toContain(value)
      }
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    }
    fetchImpl.mockResolvedValueOnce(
      Response.json({ _tag: "@error/UserConflict", message: "Account changed" }, { status: 409 })
    )
    await expect(client.getUser({ userId })).rejects.toBeInstanceOf(UnexpectedError)
    fetchImpl.mockResolvedValueOnce(
      Response.json({ _tag: "@error/NotFound", message: "User not found" }, { status: 404 })
    )
    await expect(client.listUsers({})).rejects.toBeInstanceOf(UnexpectedError)
  })
})
