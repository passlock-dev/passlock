import { Effect, Schema } from "effect"
import type * as Errors from "../errors.js"
import { fetchNetwork, NetworkFetchLive, type NetworkMethod } from "../network.js"
import { BadRequestError } from "../schemas/errors.js"
import { ApplicationUserId, type AuthenticatedOptions, UnexpectedError } from "../shared.js"

/** Options for listing application users in a tenancy.
 * @category Users
 */
export type ListUsersOptions = {
  /** Omit on the first page. On later pages, pass the opaque cursor unchanged. */
  cursor?: string
}

/** Options for reading one application user.
 * @category Users
 */
export type GetUserOptions = {
  /** Exact, case-sensitive [application user ID](https://passlock.dev/rest-api/#application-user-ids).
   * Use 1–256 ASCII letters, digits, underscores, or hyphens.
   */
  userId: string
}

/** Options for reading a user's retained events. Use a cursor from the same
 * tenancy and account. If the ID is reused for a new account, start a new listing.
 * @category Users
 */
export type ListUserEventsOptions = GetUserOptions & ListUsersOptions

/** Options for suspending the current account for an application user ID.
 * @category Users
 */
export type SuspendUserOptions = GetUserOptions

/** A directory entry with projected activity and retained resource counts.
 * @category Users
 */
export type UserSummary = {
  readonly userId: string
  /** Distinct usernames and email addresses observed in user-linked activity. */
  readonly aliases: readonly string[]
  /** Projected activity time in Unix milliseconds. */
  readonly lastActivityAt: number
  /** Counts of retained resources, including records that may no longer be usable. */
  readonly counts: {
    readonly passkey: number
    readonly totpAuthenticator: number
    readonly mailboxChallenge: number
  }
}

/** A retained activity event. Event kinds and sources may expand over time.
 * @category Users
 */
export type UserEvent = {
  readonly id: string
  readonly kind: string
  readonly resourceKind: string
  readonly resourceId: string
  readonly message: string
  /** Event time in Unix milliseconds. */
  readonly occurredAt: number
  /** Whether the event aggregates activity into a time bucket. */
  readonly grouped: boolean
  readonly source?: string | undefined
}

/** One page of up to 25 application users in descending projected activity order.
 * @category Users
 */
export type FindAllUsers = {
  readonly _tag: "FindAllUsers"
  readonly records: readonly UserSummary[]
  /** Continue when a cursor is present, including after an empty page. */
  readonly cursor: string | null
}

/** Current user details, including suspension status.
 * @category Users
 */
export type User = {
  readonly _tag: "User"
  readonly userId: string
  readonly aliases: readonly string[]
  /** Latest known activity, including administrative actions, in Unix milliseconds. */
  readonly lastActivityAt: number
  readonly suspended: boolean
}

/** One page of up to 25 retained events in descending occurrence order.
 * @category Users
 */
export type FindAllUserEvents = {
  readonly _tag: "FindAllUserEvents"
  readonly records: readonly UserEvent[]
  /** Continue when a cursor is present, including after an empty page. */
  readonly cursor: string | null
}

/** The user's account is suspended.
 * @category Users
 */
export type UserSuspended = {
  readonly _tag: "UserSuspended"
  readonly userId: string
  readonly suspended: true
}

/** Expected errors when listing the directory.
 * @category Users
 */
export type ListUsersError =
  | Errors.BadRequestError
  | Errors.UnauthorizedError
  | Errors.ForbiddenError
  | Errors.UserUnavailableError

/** Expected errors when reading user details.
 * @category Users
 */
export type GetUserError = ListUsersError | Errors.NotFoundError

/** Expected errors when reading a user's events.
 * @category Users
 */
export type ListUserEventsError = GetUserError | Errors.UserConflictError

/** Expected errors when suspending a user.
 * @category Users
 */
export type SuspendUserError = GetUserError | Errors.UserConflictError

const ListOptions = Schema.Struct({ cursor: Schema.optional(Schema.NonEmptyString) })
const UserOptions = Schema.Struct({ userId: ApplicationUserId })
const EventOptions = Schema.Struct({ ...UserOptions.fields, ...ListOptions.fields })

const Timestamp = Schema.Int
const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const Cursor = Schema.NullOr(Schema.NonEmptyString)
const identity = {
  userId: Schema.String,
  aliases: Schema.Array(Schema.String),
  lastActivityAt: Timestamp,
}
const UserSummaryPayload = Schema.Struct({
  ...identity,
  counts: Schema.Struct({
    passkey: Count,
    totpAuthenticator: Count,
    mailboxChallenge: Count,
  }),
})
const UserEventPayload = Schema.Struct({
  id: Schema.String,
  kind: Schema.String,
  resourceKind: Schema.String,
  resourceId: Schema.String,
  message: Schema.String,
  occurredAt: Timestamp,
  grouped: Schema.Boolean,
  source: Schema.optional(Schema.String),
})
const FindAllUsersPayload = Schema.TaggedStruct("FindAllUsers", {
  records: Schema.Array(UserSummaryPayload),
  cursor: Cursor,
})
const UserPayload = Schema.TaggedStruct("User", { ...identity, suspended: Schema.Boolean })
const FindAllUserEventsPayload = Schema.TaggedStruct("FindAllUserEvents", {
  records: Schema.Array(UserEventPayload),
  cursor: Cursor,
})
const UserSuspendedPayload = Schema.TaggedStruct("UserSuspended", {
  userId: Schema.String,
  suspended: Schema.Literal(true),
})

/** Type guard for {@link FindAllUsers}.
 * @category Users
 */
export const isFindAllUsers = (payload: unknown): payload is FindAllUsers =>
  Schema.is(FindAllUsersPayload)(payload)

/** Type guard for {@link User}.
 * @category Users
 */
export const isUser = (payload: unknown): payload is User => Schema.is(UserPayload)(payload)

/** Type guard for {@link FindAllUserEvents}.
 * @category Users
 */
export const isFindAllUserEvents = (payload: unknown): payload is FindAllUserEvents =>
  Schema.is(FindAllUserEventsPayload)(payload)

/** Type guard for {@link UserSuspended}.
 * @category Users
 */
export const isUserSuspended = (payload: unknown): payload is UserSuspended =>
  Schema.is(UserSuspendedPayload)(payload)

const error = <const Tag extends string>(tag: Tag) =>
  Schema.TaggedStruct(tag, { message: Schema.String })

const directoryErrors = [
  error("@error/BadRequest"),
  error("@error/Unauthorized"),
  error("@error/Forbidden"),
  error("@error/UserUnavailable"),
] as const
const detailErrors = [...directoryErrors, error("@error/NotFound")] as const
const mutationErrors = [...detailErrors, error("@error/UserConflict")] as const
const ListErrors = Schema.Union(directoryErrors)
const DetailErrors = Schema.Union(detailErrors)
const AccountErrors = Schema.Union(mutationErrors)
const statusByTag = {
  "@error/BadRequest": 400,
  "@error/Unauthorized": 401,
  "@error/Forbidden": 403,
  "@error/NotFound": 404,
  "@error/UserConflict": 409,
  "@error/UserUnavailable": 503,
} as const

const unexpected = () =>
  new UnexpectedError({ _tag: "@error/Unexpected", message: "User management request failed" })

const request = <
  Input extends Schema.ConstraintDecoder<{
    readonly cursor?: string | undefined
    readonly userId?: string
  }>,
  Success extends Schema.ConstraintDecoder<object>,
  Failure extends Schema.ConstraintDecoder<{ _tag: keyof typeof statusByTag; message: string }>,
>(
  options: unknown,
  config: AuthenticatedOptions,
  operation: {
    input: Input
    path: (input: Input["Type"]) => string
    success: Success
    failure: Failure
    method?: NetworkMethod
  }
) =>
  Effect.gen(function* () {
    const input = yield* Schema.decodeUnknownEffect(operation.input)(options).pipe(
      Effect.mapError(() => new BadRequestError({ message: "Invalid user management options" }))
    )
    if (!config.tenancyId || config.tenancyId === "." || config.tenancyId === "..")
      return yield* new BadRequestError({ message: "Invalid tenancy ID" })

    const url = new URL(
      `/v2/${encodeURIComponent(config.tenancyId)}/users${operation.path(input)}`,
      config.endpoint ?? "https://api.passlock.dev"
    )
    if (input.cursor !== undefined) url.searchParams.set("cursor", input.cursor)

    const response = yield* fetchNetwork(url, operation.method ?? "get", undefined, {
      headers: { Authorization: `Bearer ${config.apiKey}` },
      redirect: "error",
    }).pipe(Effect.orDie)

    if (
      response.status !== 200 &&
      !Object.values(statusByTag).some((status) => status === response.status)
    )
      return yield* Effect.die(unexpected())

    const body = yield* response.json.pipe(Effect.orDie)
    if (response.status === 200)
      return yield* Schema.decodeUnknownEffect(operation.success)(body).pipe(Effect.orDie)

    const failure = yield* Schema.decodeUnknownEffect(operation.failure)(body).pipe(Effect.orDie)
    if (statusByTag[failure._tag] !== response.status) return yield* Effect.die(unexpected())
    return yield* Effect.fail(failure)
  }).pipe(
    // Replace network, URL and schema diagnostics before they can expose request or response data.
    Effect.catchDefect(() => Effect.die(unexpected())),
    Effect.provide(NetworkFetchLive)
  )

const userPath = ({ userId }: GetUserOptions) => `/${encodeURIComponent(userId)}`

/** @internal */
export const listUsers = (
  options: ListUsersOptions,
  config: AuthenticatedOptions
): Effect.Effect<FindAllUsers, ListUsersError> =>
  request(options, config, {
    input: ListOptions,
    path: () => "",
    success: FindAllUsersPayload,
    failure: ListErrors,
  })

/** @internal */
export const getUser = (
  options: GetUserOptions,
  config: AuthenticatedOptions
): Effect.Effect<User, GetUserError> =>
  request(options, config, {
    input: UserOptions,
    path: userPath,
    success: UserPayload,
    failure: DetailErrors,
  })

/** @internal */
export const listUserEvents = (
  options: ListUserEventsOptions,
  config: AuthenticatedOptions
): Effect.Effect<FindAllUserEvents, ListUserEventsError> =>
  request(options, config, {
    input: EventOptions,
    path: (input) => `${userPath(input)}/events`,
    success: FindAllUserEventsPayload,
    failure: AccountErrors,
  })

/** @internal */
export const suspendUser = (
  options: SuspendUserOptions,
  config: AuthenticatedOptions
): Effect.Effect<UserSuspended, SuspendUserError> =>
  request(options, config, {
    input: UserOptions,
    path: (input) => `${userPath(input)}/suspend`,
    success: UserSuspendedPayload,
    failure: AccountErrors,
    method: "post",
  })
