/**
 * These methods and functions are **_safe_**; they return wrappers over
 * success and error payloads. Use `result.success` or `result.failure`
 * to branch between success and error outcomes.
 *
 * Choose the Passlock client if you prefer a class-based API. Alternatively,
 * import standalone tree-shakeable functions.
 *
 * **Note:** unexpected runtime failures may still throw.
 *
 * ### Application user IDs
 *
 * Supply `userId` as a string of 1–256 ASCII characters from `[A-Za-z0-9_-]`.
 * Passlock matches IDs exactly within a tenancy,
 * preserving case and leading zeroes. For example, `"00042"` and
 * `"User_42-west"` are valid. Invalid IDs return `@error/BadRequest`.
 * See the [REST API reference](https://passlock.dev/rest-api/#application-user-ids).
 *
 * @example
 * ```ts
 * // Using the Passlock class
 * import { Passlock } from "@passlock/server";
 *
 * // pass the config to the constructor
 * const passlock = new Passlock({ apiKey, tenancyId });
 *
 * const result = await passlock.exchangeCode({ code });
 *
 * if (result.success) {
 *   console.log(result.value.id);
 * }
 *
 * if (result.failure) {
 *   console.log(result.error.message);
 * }
 * ```
 *
 * @example
 * ```ts
 * // Using the standalone tree-shakeable functions
 * import { exchangeCode } from "@passlock/server";
 *
 * // pass the config as the second argument
 * const result = await exchangeCode({ code }, { apiKey, tenancyId });
 *
 * if (result.success) {
 *   console.log(result.value.id);
 * }
 *
 * if (result.failure) {
 *   console.log(result.error.message);
 * }
 * ```
 * @categoryDescription Clients
 * Class based API. Pass the Passlock config to the constructor.
 *
 * @categoryDescription Common
 * Cross-cutting payloads shared across multiple feature areas.
 *
 * @categoryDescription Configuration
 * Shared Passlock configuration for tenancy scope and API endpoints.
 *
 * @categoryDescription Passkeys
 * Functions and related types for managing passkeys.
 *
 * @categoryDescription Users
 * Manage Passlock users from your server with a tenancy API key. Passlock
 * discovers users from activity tied to an application user ID, such as passkey
 * registration, TOTP enrollment, or creation of a user-bound mailbox challenge.
 * New users become visible once Passlock processes that activity. List users,
 * read their details and events, suspend them, or delete them.
 * Expected failures resolve with `result.failure` and `result.error`.
 * Unexpected request or response failures reject the promise.
 *
 * @categoryDescription Mailbox
 * Functions and related types for managing mailbox one-time-code challenges.
 *
 * @categoryDescription TOTP
 * Enroll an authenticator with {@link createTotpAuthenticator}, then activate it
 * with {@link confirmTotpAuthenticator}. Use {@link verifyTotp} to check a code
 * during sign-in. These operations use your application's user ID and a
 * server-held Passlock API key.
 *
 * Expected failures are available in `result.error` when `result.failure` is
 * `true`. Unexpected transport or service failures reject the promise.
 * The SDK sends each request once.
 *
 * @categoryDescription Passkey verification
 * Functions and related types for exchanging browser codes and verifying
 * Passlock tokens.
 *
 * @categoryDescription Validation
 * Error payloads describing invalid request input.
 *
 * @showCategories
 *
 * @module index
 */

import { Effect, pipe } from "effect"
import type {
  BadRequestError,
  ChallengeAttemptsExceededError,
  ChallengeExpiredError,
  ChallengeRateLimitedError,
  ForbiddenError,
  InvalidChallengeCodeError,
  InvalidChallengeError,
  InvalidCodeError,
  NotFoundError,
  VerificationError,
} from "./errors.js"
import type {
  CreateMailboxChallengeOptions,
  DeleteMailboxChallengeOptions,
  GetMailboxChallengeOptions,
  MailboxChallengeCreated,
  MailboxChallengeDeleted,
  MailboxChallengeDetails,
  MailboxChallengeVerified,
  VerifyMailboxChallengeOptions,
} from "./mailbox/mailbox.js"
import {
  createMailboxChallenge as createMailboxChallengeE,
  deleteMailboxChallenge as deleteMailboxChallengeE,
  getMailboxChallenge as getMailboxChallengeE,
  verifyMailboxChallenge as verifyMailboxChallengeE,
} from "./mailbox/mailbox.js"
import type {
  AuthorizedPasskeyAuthentication,
  AuthorizedPasskeyRegistration,
  AuthorizePasskeyAuthenticationOptions,
  AuthorizePasskeyRegistrationOptions,
  DeletePasskeysOptions,
  FindAllPasskeys,
  GetPasskeyOptions,
  ListPasskeyOptions,
  Passkey,
  PreparedPasskeyDeletion,
  PreparedPasskeyPruning,
  PreparedPasskeyUpdate,
  PrunePasskeysOptions,
  UpdatePasskeysOptions,
} from "./passkey/passkey.js"
import {
  authorizePasskeyAuthentication as authorizePasskeyAuthenticationE,
  authorizePasskeyRegistration as authorizePasskeyRegistrationE,
  deletePasskeys as deletePasskeysE,
  deleteUser as deleteUserE,
  getPasskey as getPasskeyE,
  listPasskeys as listPasskeysE,
  prunePasskeys as prunePasskeysE,
  updatePasskeys as updatePasskeysE,
} from "./passkey/passkey.js"
import type {
  ExchangeCodeOptions,
  VerifyIdTokenOptions,
} from "./passkey-verification/passkeyVerification.js"
import {
  exchangeCode as exchangeCodeE,
  verifyIdToken as verifyIdTokenE,
} from "./passkey-verification/passkeyVerification.js"
import { type Result, toErrResult, toOkResult } from "./safe-result.js"
import type {
  PasskeyCodeExchangeResult,
  PasskeyVerificationResult,
} from "./schemas/passkeyResult.js"
import type { AuthenticatedOptions, PasslockOptions } from "./shared.js"

import * as Totp from "./totp/totp.js"
import * as Users from "./user/user.js"

const runSafe = <A extends object, E extends object>(
  effect: Effect.Effect<A, E>
): Promise<Result<A, E>> =>
  pipe(
    effect,
    Effect.match({
      onFailure: (error): Result<A, E> => toErrResult(error) as Result<A, E>,
      onSuccess: (value): Result<A, E> => toOkResult(value) as Result<A, E>,
    }),
    Effect.runPromise
  )

/**
 * Safe Passlock server client.
 *
 * Methods return result envelopes over the original success and error payloads.
 * Use `result.success` or `result.failure` to branch between outcomes.
 *
 * See the [application user ID format](https://passlock.dev/rest-api/#application-user-ids)
 * for methods that take a `userId`.
 *
 * @example
 * ```ts
 * import { Passlock } from "@passlock/server";
 *
 * const passlock = new Passlock({ apiKey, tenancyId });
 *
 * const result = await passlock.exchangeCode({ code });
 *
 * if (result.success) {
 *   console.log(result.value.id);
 * }
 *
 * if (result.failure) {
 *   console.log(result.error.message);
 * }
 * ```
 *
 * @category Clients
 */
export class Passlock {
  readonly #config: AuthenticatedOptions

  constructor(config: AuthenticatedOptions) {
    this.#config = { ...config }
  }

  /** List up to 25 directory entries. See {@link listUsers} for pagination.
   * @example
   * ```ts
   * let cursor: string | null = null;
   * do {
   *   const result = await passlock.listUsers(cursor === null ? {} : { cursor });
   *   if (result.failure) throw new Error(result.error.message);
   *   for (const user of result.value.records) await processUser(user);
   *   cursor = result.value.cursor;
   * } while (cursor !== null);
   * ```
   * @category Users
   */
  listUsers(options: Users.ListUsersOptions): ReturnType<typeof listUsers> {
    return listUsers(options, this.#config)
  }

  /** Read the latest known details and current suspension state. See {@link getUser}.
   * @example
   * ```ts
   * const result = await passlock.getUser({ userId: "User_42-west" });
   * if (result.success) console.log(result.value.suspended);
   * else handleUserError(result.error);
   * ```
   * @category Users
   */
  getUser(options: Users.GetUserOptions): ReturnType<typeof getUser> {
    return getUser(options, this.#config)
  }

  /** Read one page of retained activity. See {@link listUserEvents}.
   * @example
   * ```ts
   * const userId = "User_42-west";
   * let cursor: string | null = null;
   * do {
   *   const result = await passlock.listUserEvents(cursor === null ? { userId } : { userId, cursor });
   *   if (result.failure) throw new Error(result.error.message);
   *   await processEvents(result.value.records);
   *   cursor = result.value.cursor;
   * } while (cursor !== null);
   * ```
   * @category Users
   */
  listUserEvents(options: Users.ListUserEventsOptions): ReturnType<typeof listUserEvents> {
    return listUserEvents(options, this.#config)
  }

  /** Suspend the current account. See {@link suspendUser} for effects and retry guidance.
   * @example
   * ```ts
   * import { isUserConflictError } from "@passlock/server";
   *
   * const userId = "User_42-west";
   * const result = await passlock.suspendUser({ userId }).catch(() => undefined);
   * if (result === undefined || (result.failure && isUserConflictError(result.error))) {
   *   // The account may have changed. Confirm the intended account before retrying.
   *   await confirmIntendedAccount(userId);
   * } else if (result.success) {
   *   await revokeApplicationSessions(result.value.userId);
   * } else {
   *   handleUserError(result.error);
   * }
   * ```
   * @category Users
   */
  suspendUser(options: Users.SuspendUserOptions): ReturnType<typeof suspendUser> {
    return suspendUser(options, this.#config)
  }

  /** Start enrollment and return the pending authenticator and setup material.
   * See {@link createTotpAuthenticator} for the enrollment flow.
   * @category TOTP
   */
  createTotpAuthenticator(
    options: Totp.CreateTotpAuthenticatorOptions
  ): ReturnType<typeof createTotpAuthenticator> {
    return createTotpAuthenticator(options, this.#config)
  }

  /** Activate a pending authenticator and consume the confirmation code.
   * See {@link confirmTotpAuthenticator} for the code requirements.
   * @category TOTP
   */
  confirmTotpAuthenticator(
    options: Totp.ConfirmTotpAuthenticatorOptions
  ): ReturnType<typeof confirmTotpAuthenticator> {
    return confirmTotpAuthenticator(options, this.#config)
  }

  /** Verify and consume a code for an active authenticator.
   * See {@link verifyTotp} for how to use the result during sign-in.
   * @category TOTP
   */
  verifyTotp(options: Totp.VerifyTotpOptions): ReturnType<typeof verifyTotp> {
    return verifyTotp(options, this.#config)
  }

  /** Fetch an active authenticator or a pending enrollment before its deadline.
   * See {@link getTotpAuthenticator} for lookup behavior.
   * @category TOTP
   */
  getTotpAuthenticator(
    options: Totp.GetTotpAuthenticatorOptions
  ): ReturnType<typeof getTotpAuthenticator> {
    return getTotpAuthenticator(options, this.#config)
  }

  /** List a user's active authenticators and unexpired pending enrollments.
   * See {@link listTotpAuthenticators} for pagination.
   * @category TOTP
   */
  listTotpAuthenticators(
    options: Totp.ListTotpAuthenticatorsOptions
  ): ReturnType<typeof listTotpAuthenticators> {
    return listTotpAuthenticators(options, this.#config)
  }

  /** Permanently delete an authenticator owned by the specified application user.
   * See {@link deleteTotpAuthenticator} for deletion behavior.
   * @category TOTP
   */
  deleteTotpAuthenticator(
    options: Totp.DeleteTotpAuthenticatorOptions
  ): ReturnType<typeof deleteTotpAuthenticator> {
    return deleteTotpAuthenticator(options, this.#config)
  }

  /**
   * Create a mailbox one-time-code challenge.
   *
   * `metadata` is stored as opaque application state. When `invalidateOthers` is
   * `true`, Passlock invalidates other pending challenges for the same purpose,
   * scoped by `userId` when present, otherwise by `email`.
   *
   * The success payload includes the generated `challengeId`, `secret`, and
   * one-time `code`, plus rendered email content in `message.html` and
   * `message.text`.
   *
   * Persist `challengeId` and `secret` so you can call
   * {@link verifyMailboxChallenge} later. Passlock sends the email by default.
   * Set `sendEmail: false` to deliver the returned `code` or `message` yourself.
   * Invalid request bodies, including invalid recipient display names, are
   * returned as bad request errors.
   *
   * @param options Mailbox challenge-specific request options.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * the created mailbox challenge payload and whose error branch contains an API error.
   *
   * @category Mailbox
   */
  createMailboxChallenge(
    options: Parameters<typeof createMailboxChallenge>[0]
  ): ReturnType<typeof createMailboxChallenge> {
    return createMailboxChallenge(options, this.#config)
  }

  /**
   * Fetch a mailbox one-time-code challenge.
   *
   * The returned readable challenge is tagged as `"Challenge"` and excludes the
   * secret and one-time code.
   *
   * @param options Mailbox challenge-specific request options.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * the readable challenge and whose error branch contains an API error.
   *
   * @category Mailbox
   */
  getMailboxChallenge(
    options: Parameters<typeof getMailboxChallenge>[0]
  ): ReturnType<typeof getMailboxChallenge> {
    return getMailboxChallenge(options, this.#config)
  }

  /**
   * Verify a mailbox one-time-code challenge.
   *
   * Pass the `challengeId` and `secret` returned by
   * {@link createMailboxChallenge}, together with the one-time code supplied by
   * the end user.
   *
   * @param options Mailbox challenge-specific request options including the
   * challenge identifier, secret, and code.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * the verification payload, including the readable challenge, and whose error
   * branch contains an API error. The verified challenge excludes the secret and
   * code.
   *
   * @category Mailbox
   */
  verifyMailboxChallenge(
    options: Parameters<typeof verifyMailboxChallenge>[0]
  ): ReturnType<typeof verifyMailboxChallenge> {
    return verifyMailboxChallenge(options, this.#config)
  }

  /**
   * Delete a mailbox one-time-code challenge.
   *
   * @param options Mailbox challenge-specific request options.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * the tagged delete payload `{ _tag: "ChallengeDeleted" }` and whose error
   * branch contains an API error.
   *
   * @category Mailbox
   */
  deleteMailboxChallenge(
    options: Parameters<typeof deleteMailboxChallenge>[0]
  ): ReturnType<typeof deleteMailboxChallenge> {
    return deleteMailboxChallenge(options, this.#config)
  }

  /**
   * Authorize a passkey registration.
   *
   * Call this from your backend after deciding the user is allowed to create a
   * passkey and which relying party ID and name the WebAuthn ceremony should
   * use. Return the resulting `registrationToken` to the browser, then call
   * `registerPasskey` from `@passlock/browser`.
   *
   * The `rpId` and `rpName` supplied by your backend are used for the authorized
   * ceremony. Choose the RP ID at the call site; Passlock does not read it from
   * tenancy passkey settings. If the browser origin differs from the RP ID, the
   * RP ID domain's `/.well-known/webauthn` file must allow the ceremony.
   *
   * @param options Authorization options, including the relying party ID and name,
   * application user ID, username, and optional WebAuthn ceremony settings. Do
   * not include the browser origin; Passlock records the origin when the browser
   * redeems the authorized token.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * a one-time authorized registration token and whose error branch contains an API error.
   *
   * @category Passkeys
   */
  authorizePasskeyRegistration(
    options: Parameters<typeof authorizePasskeyRegistration>[0]
  ): ReturnType<typeof authorizePasskeyRegistration> {
    return authorizePasskeyRegistration(options, this.#config)
  }

  /**
   * Authorize a passkey authentication.
   *
   * Call this from your backend after deciding the authentication policy. For
   * known-user or re-authentication flows, provide `userId`, `allowCredentials`,
   * or both. For discoverable login, set `discoverable: true`; for autofill,
   * also set `mediation: "conditional"`.
   *
   * The `rpId` supplied by your backend is the RP ID for the authorized ceremony.
   * Choose it at the call site; Passlock does not read it from tenancy passkey
   * settings. If the browser origin differs from the RP ID, the RP ID domain's
   * `/.well-known/webauthn` file must allow the ceremony.
   *
   * Return the resulting `authenticationToken` to the browser, then call
   * `authenticatePasskey` from `@passlock/browser`.
   *
   * @param options Authorization options, including the relying party ID
   * and either account-scoped fields or explicit discoverable authentication. Do
   * not include the browser origin; Passlock records the origin when the browser
   * redeems the authorized token.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * a one-time authorized authentication token and whose error branch contains an API error.
   *
   * @category Passkeys
   */
  authorizePasskeyAuthentication(
    options: Parameters<typeof authorizePasskeyAuthentication>[0]
  ): ReturnType<typeof authorizePasskeyAuthentication> {
    return authorizePasskeyAuthentication(options, this.#config)
  }

  /**
   * Prepare passkey username and display-name update instructions for a user.
   *
   * This updates the stored username on the user's Passlock passkeys and returns
   * a short-lived token for browser user-detail signalling. The optional display
   * name is snapshotted into the token but is not stored as durable Passlock
   * passkey metadata.
   *
   * Return the resulting `updatePasskeysToken` to the browser, then call
   * `updatePasskeys` from `@passlock/browser`.
   *
   * @param request User-specific update request options.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * a prepared passkey update token and whose error branch contains an API error.
   *
   * @category Passkeys
   */
  updatePasskeys(request: Parameters<typeof updatePasskeys>[0]): ReturnType<typeof updatePasskeys> {
    return updatePasskeys(request, this.#config)
  }

  /** Delete an application user and their live Passlock credentials atomically.
   * See {@link deleteUser} for cleanup, retries, and browser passkey signalling.
   *
   * @example
   * ```ts
   * const result = await passlock.deleteUser({ userId: "User_42-west" });
   * if (result.failure) throw new Error(result.error.message);
   * await removeApplicationAccount();
   * // This payload can be returned to the affected user's browser.
   * const deletionSignals = result.value;
   * ```
   *
   * @category Users
   */
  deleteUser(request: { userId: string }): ReturnType<typeof deleteUser> {
    return deleteUser(request, this.#config)
  }

  /** @deprecated Use {@link Passlock.deleteUser} instead.
   *
   * @category Users
   */
  deleteUserCredentials(request: { userId: string }): ReturnType<typeof deleteUser> {
    return this.deleteUser(request)
  }

  /**
   * Prepare passkey deletion instructions by passkey IDs or by user ID.
   *
   * Pass exactly one selector: `passkeyIds` or `userId`. Passlock snapshots the
   * browser signal data before deleting found vault records. Missing passkey IDs
   * and user-scoped no-op deletes are reported as non-fatal warnings.
   *
   * Return the resulting `deletePasskeysToken` to the browser, then call
   * `deletePasskeys` from `@passlock/browser`.
   *
   * @param request Passkey deletion selector options.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * a prepared passkey deletion token and whose error branch contains an API error.
   *
   * @category Passkeys
   */
  deletePasskeys(request: Parameters<typeof deletePasskeys>[0]): ReturnType<typeof deletePasskeys> {
    return deletePasskeys(request, this.#config)
  }

  /**
   * Prepare passkey pruning instructions for a user.
   *
   * This snapshots the user's currently accepted credentials into a short-lived
   * token for browser accepted-credentials signalling. It does not delete
   * Passlock vault records.
   *
   * Return the resulting `prunePasskeysToken` to the browser, then call
   * `prunePasskeys` from `@passlock/browser`.
   *
   * @param request User-specific prune request options.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * a prepared passkey pruning token and whose error branch contains an API error.
   *
   * @category Passkeys
   */
  prunePasskeys(request: Parameters<typeof prunePasskeys>[0]): ReturnType<typeof prunePasskeys> {
    return prunePasskeys(request, this.#config)
  }

  /**
   * Fetch details about a passkey.
   *
   * **Important:** Not to be confused with the {@link exchangeCode}
   * or {@link verifyIdToken} functions, which return details about
   * specific authentication or registration operations.
   * Use this function for passkey management, not authentication.
   *
   * @param options Passkey-specific request options.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * passkey details and whose error branch contains an API error.
   *
   * @category Passkeys
   */
  getPasskey(options: Parameters<typeof getPasskey>[0]): ReturnType<typeof getPasskey> {
    return getPasskey(options, this.#config)
  }

  /**
   * List passkeys for the given tenancy. Note: This could return a cursor.
   * If so, call again, passing the cursor back in.
   *
   * @param options List-specific request options, including an optional pagination cursor.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * a page of passkey summaries and whose error branch contains an API error.
   *
   * @category Passkeys
   */
  listPasskeys(options: Parameters<typeof listPasskeys>[0]): ReturnType<typeof listPasskeys> {
    return listPasskeys(options, this.#config)
  }

  /**
   * The `@passlock/browser` library generates codes, which you will send to
   * your backend for verification.
   *
   * Call `GET /v2/{tenancyId}/code/{code}` to exchange the code for details about
   * the registration or authentication operation.
   *
   * **Note:** a code is valid for 5 minutes.
   *
   * @see {@link PasskeyCodeExchangeResult}
   *
   * @param options Code exchange request options.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * a {@link PasskeyCodeExchangeResult} and whose error branch contains an API error.
   *
   * @category Passkey verification
   */
  exchangeCode(options: Parameters<typeof exchangeCode>[0]): ReturnType<typeof exchangeCode> {
    return exchangeCode(options, this.#config)
  }

  /**
   * Decode and verify an id_token (JWT) locally.
   *
   * **Note:** This will make a network call to
   * `https://api.passlock.dev/v2/.well-known/jwks.json` (or your configured `endpoint`)
   * to fetch the relevant public key. The response will be cached, however
   * bear in mind that for environments such as AWS Lambda it will make the call
   * on each cold start, so it might be slower than {@link exchangeCode}.
   *
   * @see {@link PasskeyVerificationResult}
   *
   * @param options ID token verification request options.
   * @returns A promise resolving to a {@link Result} whose success branch contains
   * a passkey verification result and whose error branch contains a verification error.
   *
   * @category Passkey verification
   */
  verifyIdToken(options: Parameters<typeof verifyIdToken>[0]): ReturnType<typeof verifyIdToken> {
    return verifyIdToken(options, this.#config)
  }
}

/**
 * Create a mailbox one-time-code challenge.
 *
 * `metadata` is stored as opaque application state. When `invalidateOthers` is
 * `true`, Passlock invalidates other pending challenges for the same purpose,
 * scoped by `userId` when present, otherwise by `email`.
 *
 * The success payload includes the generated `challengeId`, `secret`, and
 * one-time `code`, plus rendered email content in `message.html` and
 * `message.text`.
 *
 * Persist `challengeId` and `secret` so you can call
 * {@link verifyMailboxChallenge} later. Passlock sends the email by default.
 * Set `sendEmail: false` to deliver the returned `code` or `message` yourself.
 * Invalid request bodies, including invalid recipient display names, are
 * returned as bad request errors.
 *
 * @param options Mailbox challenge-specific request options.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * the created mailbox challenge payload and whose error branch contains an API error.
 *
 * @category Mailbox
 */
export const createMailboxChallenge = (
  options: CreateMailboxChallengeOptions,
  config: AuthenticatedOptions
): Promise<
  Result<MailboxChallengeCreated, ForbiddenError | ChallengeRateLimitedError | BadRequestError>
> => runSafe(createMailboxChallengeE(options, config))

/**
 * Fetch a mailbox one-time-code challenge.
 *
 * The returned readable challenge is tagged as `"Challenge"` and excludes the
 * secret and one-time code.
 *
 * @param options Mailbox challenge-specific request options.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * the readable challenge and whose error branch contains an API error.
 *
 * @category Mailbox
 */
export const getMailboxChallenge = (
  options: GetMailboxChallengeOptions,
  config: AuthenticatedOptions
): Promise<Result<MailboxChallengeDetails, ForbiddenError | NotFoundError>> =>
  runSafe(getMailboxChallengeE(options, config))

/**
 * Verify a mailbox one-time-code challenge.
 *
 * Pass the `challengeId` and `secret` returned by
 * {@link createMailboxChallenge}, together with the one-time code supplied by
 * the end user.
 *
 * @param options Mailbox challenge-specific request options including the
 * challenge identifier, secret, and code.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * the verification payload, including the readable challenge, and whose error
 * branch contains an API error. The verified challenge excludes the secret and
 * code.
 *
 * @category Mailbox
 */
export const verifyMailboxChallenge = (
  options: VerifyMailboxChallengeOptions,
  config: AuthenticatedOptions
): Promise<
  Result<
    MailboxChallengeVerified,
    | ForbiddenError
    | InvalidChallengeError
    | InvalidChallengeCodeError
    | ChallengeExpiredError
    | ChallengeAttemptsExceededError
  >
> => runSafe(verifyMailboxChallengeE(options, config))

/**
 * Delete a mailbox one-time-code challenge.
 *
 * @param options Mailbox challenge-specific request options.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * the tagged delete payload `{ _tag: "ChallengeDeleted" }` and whose error
 * branch contains an API error.
 *
 * @category Mailbox
 */
export const deleteMailboxChallenge = (
  options: DeleteMailboxChallengeOptions,
  config: AuthenticatedOptions
): Promise<Result<MailboxChallengeDeleted, ForbiddenError>> =>
  runSafe(deleteMailboxChallengeE(options, config))

/**
 * Authorize a passkey registration.
 *
 * Call this from your backend after deciding the user is allowed to create a
 * passkey and which relying party ID and name the WebAuthn ceremony should
 * use. Return the resulting `registrationToken` to the browser, then call
 * `registerPasskey` from `@passlock/browser`.
 *
 * The `rpId` and `rpName` supplied by your backend are used for the authorized
 * ceremony. Choose the RP ID at the call site; Passlock does not read it from
 * tenancy passkey settings. If the browser origin differs from the RP ID, the
 * RP ID domain's `/.well-known/webauthn` file must allow the ceremony.
 *
 * @param options Authorization options, including the relying party ID and name,
 * application user ID, username, and optional WebAuthn ceremony settings. Do
 * not include the browser origin; Passlock records the origin when the browser
 * redeems the authorized token.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * a one-time authorized registration token and whose error branch contains an API error.
 *
 * @category Passkeys
 */
export const authorizePasskeyRegistration = (
  options: AuthorizePasskeyRegistrationOptions,
  config: AuthenticatedOptions
): Promise<Result<AuthorizedPasskeyRegistration, BadRequestError | ForbiddenError>> =>
  runSafe(authorizePasskeyRegistrationE(options, config))

/**
 * Authorize a passkey authentication.
 *
 * Call this from your backend after deciding the authentication policy. For
 * known-user or re-authentication flows, provide `userId`, `allowCredentials`,
 * or both. For discoverable login, set `discoverable: true`; for autofill,
 * also set `mediation: "conditional"`.
 *
 * The `rpId` supplied by your backend is the RP ID for the authorized ceremony.
 * Choose it at the call site; Passlock does not read it from tenancy passkey
 * settings. If the browser origin differs from the RP ID, the RP ID domain's
 * `/.well-known/webauthn` file must allow the ceremony.
 *
 * Return the resulting `authenticationToken` to the browser, then call
 * `authenticatePasskey` from `@passlock/browser`.
 *
 * @param options Authorization options, including the relying party ID
 * and either account-scoped fields or explicit discoverable authentication. Do
 * not include the browser origin; Passlock records the origin when the browser
 * redeems the authorized token.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * a one-time authorized authentication token and whose error branch contains an API error.
 *
 * @category Passkeys
 */
export const authorizePasskeyAuthentication = (
  options: AuthorizePasskeyAuthenticationOptions,
  config: AuthenticatedOptions
): Promise<Result<AuthorizedPasskeyAuthentication, BadRequestError | ForbiddenError>> =>
  runSafe(authorizePasskeyAuthenticationE(options, config))

/**
 * Prepare passkey username and display-name update instructions for a user.
 *
 * This updates the stored username on the user's Passlock passkeys and returns
 * a short-lived token for browser user-detail signalling. The optional display
 * name is snapshotted into the token but is not stored as durable Passlock
 * passkey metadata.
 *
 * Return the resulting `updatePasskeysToken` to the browser, then call
 * `updatePasskeys` from `@passlock/browser`.
 *
 * @param request User-specific update request options.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * a prepared passkey update token and whose error branch contains an API error.
 *
 * @category Passkeys
 */
export const updatePasskeys = (
  request: UpdatePasskeysOptions,
  config: AuthenticatedOptions
): Promise<Result<PreparedPasskeyUpdate, BadRequestError | ForbiddenError>> =>
  runSafe(updatePasskeysE(request, config))

/**
 * Prepare passkey deletion instructions by passkey IDs or by user ID.
 *
 * Pass exactly one selector: `passkeyIds` or `userId`. Passlock snapshots the
 * browser signal data before deleting found vault records. Missing passkey IDs
 * and user-scoped no-op deletes are reported as non-fatal warnings.
 *
 * Return the resulting `deletePasskeysToken` to the browser, then call
 * `deletePasskeys` from `@passlock/browser`.
 *
 * @param request Passkey deletion selector options.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * a prepared passkey deletion token and whose error branch contains an API error.
 *
 * @category Passkeys
 */
export const deletePasskeys = (
  request: DeletePasskeysOptions,
  config: AuthenticatedOptions
): Promise<Result<PreparedPasskeyDeletion, BadRequestError | ForbiddenError>> =>
  runSafe(deletePasskeysE(request, config))

/**
 * Prepare passkey pruning instructions for a user.
 *
 * This snapshots the user's currently accepted credentials into a short-lived
 * token for browser accepted-credentials signalling. It does not delete
 * Passlock vault records.
 *
 * Return the resulting `prunePasskeysToken` to the browser, then call
 * `prunePasskeys` from `@passlock/browser`.
 *
 * @param request User-specific prune request options.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * a prepared passkey pruning token and whose error branch contains an API error.
 *
 * @category Passkeys
 */
export const prunePasskeys = (
  request: PrunePasskeysOptions,
  config: AuthenticatedOptions
): Promise<Result<PreparedPasskeyPruning, BadRequestError | ForbiddenError>> =>
  runSafe(prunePasskeysE(request, config))

/**
 * Fetch details about a passkey.
 *
 * **Important:** Not to be confused with the {@link exchangeCode}
 * or {@link verifyIdToken} functions, which return details about
 * specific authentication or registration operations.
 * Use this function for passkey management, not authentication.
 *
 * @param options Passkey-specific request options.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * passkey details and whose error branch contains an API error.
 *
 * @category Passkeys
 */
export const getPasskey = (
  options: GetPasskeyOptions,
  config: AuthenticatedOptions
): Promise<Result<Passkey, ForbiddenError | NotFoundError>> => runSafe(getPasskeyE(options, config))

/**
 * List passkeys for the given tenancy. Note: This could return a cursor.
 * If so, call again, passing the cursor back in.
 *
 * @param options List-specific request options, including an optional pagination cursor.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * a page of passkey summaries and whose error branch contains an API error.
 *
 * @category Passkeys
 */
export const listPasskeys = (
  options: ListPasskeyOptions,
  config: AuthenticatedOptions
): Promise<Result<FindAllPasskeys, ForbiddenError>> => runSafe(listPasskeysE(options, config))

/**
 * The `@passlock/browser` library generates codes, which you will send to
 * your backend for verification.
 *
 * Call `GET /v2/{tenancyId}/code/{code}` to exchange the code for details about
 * the registration or authentication operation.
 *
 * **Note:** a code is valid for 5 minutes.
 *
 * @see {@link PasskeyCodeExchangeResult}
 *
 * @param options Code exchange request options.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * a {@link PasskeyCodeExchangeResult} and whose error branch contains an API error.
 *
 * @category Passkey verification
 */
export const exchangeCode = (
  options: ExchangeCodeOptions,
  config: AuthenticatedOptions
): Promise<Result<PasskeyCodeExchangeResult, ForbiddenError | InvalidCodeError>> =>
  runSafe(exchangeCodeE(options, config))

/**
 * Decode and verify an id_token (JWT) locally.
 *
 * **Note:** This will make a network call to
 * `https://api.passlock.dev/v2/.well-known/jwks.json` (or your configured `endpoint`)
 * to fetch the relevant public key. The response will be cached, however
 * bear in mind that for environments such as AWS Lambda it will make the call
 * on each cold start, so it might be slower than {@link exchangeCode}.
 *
 * @see {@link PasskeyVerificationResult}
 *
 * @param options ID token verification request options.
 * @param config Shared Passlock configuration for the request.
 * @returns A promise resolving to a {@link Result} whose success branch contains
 * a passkey verification result and whose error branch contains a verification error.
 *
 * @category Passkey verification
 */
export const verifyIdToken = (
  options: VerifyIdTokenOptions,
  config: PasslockOptions
): Promise<Result<PasskeyVerificationResult, VerificationError>> =>
  runSafe(verifyIdTokenE(options, config))

/* Re-exports */

export type {
  BadRequestError,
  ChallengeAttemptsExceededError,
  ChallengeExpiredError,
  ChallengeRateLimitedError,
  DuplicateEmailError,
  ForbiddenError,
  InvalidChallengeCodeError,
  InvalidChallengeError,
  InvalidCodeError,
  InvalidEmailError,
  InvalidTenancyError,
  NotFoundError,
  PasskeyNotFoundError,
  UnauthorizedError,
  VerificationError,
} from "./errors.js"
export {
  isBadRequestError,
  isChallengeAttemptsExceededError,
  isChallengeExpiredError,
  isChallengeRateLimitedError,
  isDuplicateEmailError,
  isForbiddenError,
  isInvalidChallengeCodeError,
  isInvalidChallengeError,
  isInvalidCodeError,
  isInvalidEmailError,
  isInvalidTenancyError,
  isNotFoundError,
  isPasskeyNotFoundError,
  isUnauthorizedError,
  isVerificationError,
} from "./errors.js"
export type {
  CreateMailboxChallengeOptions,
  DeleteMailboxChallengeOptions,
  GetMailboxChallengeOptions,
  MailboxChallenge,
  MailboxChallengeCreated,
  MailboxChallengeDeleted,
  MailboxChallengeDetails,
  MailboxChallengeMetadata,
  MailboxChallengeMetadataValue,
  MailboxChallengeVerified,
  VerifyMailboxChallengeOptions,
} from "./mailbox/mailbox.js"
export {
  isMailboxChallenge,
  isMailboxChallengeCreated,
  isMailboxChallengeDeleted,
  isMailboxChallengeDetails,
  isMailboxChallengeVerified,
} from "./mailbox/mailbox.js"
export type {
  AuthorizedPasskeyAuthentication,
  AuthorizedPasskeyRegistration,
  AuthorizePasskeyAuthenticationOptions,
  AuthorizePasskeyRegistrationOptions,
  DeletePasskeysOptions,
  FindAllPasskeys,
  GetPasskeyOptions,
  ListPasskeyOptions,
  Passkey,
  PasskeyCredential,
  PasskeyManagementWarning,
  PasskeySummary,
  Platform,
  PreparedPasskeyDeletion,
  PreparedPasskeyPruning,
  PreparedPasskeyUpdate,
  PrunePasskeysOptions,
  UpdatePasskeysOptions,
} from "./passkey/passkey.js"
export {
  isAuthorizedPasskeyAuthentication,
  isAuthorizedPasskeyRegistration,
  isPasskey,
  isPasskeySummary,
  isPreparedPasskeyDeletion,
  isPreparedPasskeyPruning,
  isPreparedPasskeyUpdate,
} from "./passkey/passkey.js"
export type {
  ExchangeCodeOptions,
  VerifyIdTokenOptions,
} from "./passkey-verification/passkeyVerification.js"
export type { Err, Ok, Result } from "./safe-result.js"
export type {
  CredentialDeviceType,
  PasskeyAuthenticationMediation,
  PasskeyManagementWarningCode,
  Transports,
} from "./schemas/passkey.js"
export type {
  PasskeyCodeExchangeResult,
  PasskeyVerificationResult,
} from "./schemas/passkeyResult.js"
export {
  isPasskeyCodeExchangeResult,
  isPasskeyVerificationResult,
} from "./schemas/passkeyResult.js"
export type {
  AuthenticatedOptions,
  PasslockOptions,
} from "./shared.js"

/** Start enrollment and return a pending authenticator with its one-time {@link TotpSetup}.
 * Present the setup material to the enrolling user, then pass the returned
 * authenticator's `id` and the user's code to {@link confirmTotpAuthenticator}.
 * See {@link CreateTotpAuthenticatorOptions} for settings and defaults.
 * @param options Enrollment settings and the user ID from trusted application state.
 * @param config Passlock tenancy, API key and optional custom endpoint.
 * @returns A Result containing {@link TotpAuthenticatorCreated} or {@link CreateTotpAuthenticatorError}.
 * @category TOTP
 */
export const createTotpAuthenticator = (
  options: Totp.CreateTotpAuthenticatorOptions,
  config: AuthenticatedOptions
): Promise<Result<Totp.TotpAuthenticatorCreated, Totp.CreateTotpAuthenticatorError>> =>
  runSafe(Totp.createTotpAuthenticator(options, config))

/** Activate a pending authenticator before its enrollment deadline.
 * A successful confirmation consumes the matching time step. Ask for a fresh
 * code when subsequently calling {@link verifyTotp}.
 * @param options Authenticator identity and the user-entered code as a string.
 * @param config Passlock tenancy, API key and optional custom endpoint.
 * @returns A Result containing {@link TotpAuthenticatorConfirmed} or {@link ConfirmTotpAuthenticatorError}.
 * @category TOTP
 */
export const confirmTotpAuthenticator = (
  options: Totp.ConfirmTotpAuthenticatorOptions,
  config: AuthenticatedOptions
): Promise<Result<Totp.TotpAuthenticatorConfirmed, Totp.ConfirmTotpAuthenticatorError>> =>
  runSafe(Totp.confirmTotpAuthenticator(options, config))

/** Verify and consume a code for an active authenticator.
 * Resolve the user and authenticator IDs from trusted application state. Use
 * the verification result as part of your application's own sign-in flow.
 * @param options Authenticator identity and the user-entered code as a string.
 * @param config Passlock tenancy, API key and optional custom endpoint.
 * @returns A Result containing {@link TotpVerified} or {@link VerifyTotpError}.
 * @category TOTP
 */
export const verifyTotp = (
  options: Totp.VerifyTotpOptions,
  config: AuthenticatedOptions
): Promise<Result<Totp.TotpVerified, Totp.VerifyTotpError>> =>
  runSafe(Totp.verifyTotp(options, config))

/** Fetch an active authenticator or an unexpired pending enrollment by ID.
 * A missing authenticator, an expired enrollment, or an ID outside the supplied
 * tenancy and user scope yields {@link NotFoundError}.
 * @param options Authenticator identity scoped to the application user.
 * @param config Passlock tenancy, API key and optional custom endpoint.
 * @returns A Result containing {@link TotpAuthenticator} or {@link GetTotpAuthenticatorError}.
 * @category TOTP
 */
export const getTotpAuthenticator = (
  options: Totp.GetTotpAuthenticatorOptions,
  config: AuthenticatedOptions
): Promise<Result<Totp.TotpAuthenticator, Totp.GetTotpAuthenticatorError>> =>
  runSafe(Totp.getTotpAuthenticator(options, config))

/** List a user's active authenticators and unexpired pending enrollments.
 * A page can contain zero records and still have a continuation cursor. Pass
 * that cursor with the same user ID until the response cursor is `null`.
 * @param options Application user ID and optional continuation cursor.
 * @param config Passlock tenancy, API key and optional custom endpoint.
 * @returns A Result containing {@link FindAllTotpAuthenticators} or {@link ListTotpAuthenticatorsError}.
 * @category TOTP
 */
export const listTotpAuthenticators = (
  options: Totp.ListTotpAuthenticatorsOptions,
  config: AuthenticatedOptions
): Promise<Result<Totp.FindAllTotpAuthenticators, Totp.ListTotpAuthenticatorsError>> =>
  runSafe(Totp.listTotpAuthenticators(options, config))

/** Permanently delete an authenticator owned by the specified application user.
 * A subsequent delete for the same authenticator returns {@link NotFoundError}.
 * @param options Authenticator identity scoped to the application user.
 * @param config Passlock tenancy, API key and optional custom endpoint.
 * @returns A Result containing {@link TotpAuthenticatorDeleted} or {@link DeleteTotpAuthenticatorError}.
 * @category TOTP
 */
export const deleteTotpAuthenticator = (
  options: Totp.DeleteTotpAuthenticatorOptions,
  config: AuthenticatedOptions
): Promise<Result<Totp.TotpAuthenticatorDeleted, Totp.DeleteTotpAuthenticatorError>> =>
  runSafe(Totp.deleteTotpAuthenticator(options, config))

export type {
  InvalidTotpCodeError,
  TotpAuthenticatorAlreadyActiveError,
  TotpAuthenticatorLimitError,
  TotpAuthenticatorNotActiveError,
  TotpCodeAlreadyUsedError,
  TotpEnrollmentExpiredError,
  TotpRateLimitedError,
} from "./errors.js"
export {
  isInvalidTotpCodeError,
  isTotpAuthenticatorAlreadyActiveError,
  isTotpAuthenticatorLimitError,
  isTotpAuthenticatorNotActiveError,
  isTotpCodeAlreadyUsedError,
  isTotpEnrollmentExpiredError,
  isTotpRateLimitedError,
} from "./errors.js"
export type {
  ActiveTotpAuthenticator,
  ConfirmTotpAuthenticatorError,
  ConfirmTotpAuthenticatorOptions,
  CreateTotpAuthenticatorError,
  CreateTotpAuthenticatorOptions,
  DeleteTotpAuthenticatorError,
  DeleteTotpAuthenticatorOptions,
  FindAllTotpAuthenticators,
  GetTotpAuthenticatorError,
  GetTotpAuthenticatorOptions,
  ListTotpAuthenticatorsError,
  ListTotpAuthenticatorsOptions,
  PendingTotpAuthenticator,
  TotpAuthenticator,
  TotpAuthenticatorConfirmed,
  TotpAuthenticatorCreated,
  TotpAuthenticatorDeleted,
  TotpAuthenticatorDetails,
  TotpSetup,
  TotpVerified,
  VerifyTotpError,
  VerifyTotpOptions,
} from "./totp/totp.js"
export {
  isActiveTotpAuthenticator,
  isFindAllTotpAuthenticators,
  isPendingTotpAuthenticator,
  isTotpAuthenticator,
  isTotpAuthenticatorConfirmed,
  isTotpAuthenticatorCreated,
  isTotpAuthenticatorDeleted,
  isTotpAuthenticatorDetails,
  isTotpSetup,
  isTotpVerified,
} from "./totp/totp.js"

/** List one page of application users, including suspended users.
 * Start with an empty options object. Pass the opaque cursor back unchanged
 * for the same tenancy. Continue until it is `null`, even when a page contains
 * zero records. Recently created users and recent activity may take time to appear.
 * @category Users
 */
export const listUsers = (
  options: Users.ListUsersOptions,
  config: AuthenticatedOptions
): Promise<Result<Users.FindAllUsers, Users.ListUsersError>> =>
  runSafe(Users.listUsers(options, config))

/** Fetch aliases, last activity and the current suspension status for one application user.
 * Returns {@link NotFoundError} if the ID has no visible account in the tenancy,
 * including after deletion commits.
 * @category Users
 */
export const getUser = (
  options: Users.GetUserOptions,
  config: AuthenticatedOptions
): Promise<Result<Users.User, Users.GetUserError>> => runSafe(Users.getUser(options, config))

/** Read one page of retained activity for the current account.
 * Omit `cursor` for the first page. Pass the same user ID and returned cursor
 * for the next page. Continue until the cursor is `null`, even when a page
 * contains zero records. Start again if the account is deleted and recreated
 * under the same ID. Recent events may take time to appear.
 * @category Users
 */
export const listUserEvents = (
  options: Users.ListUserEventsOptions,
  config: AuthenticatedOptions
): Promise<Result<Users.FindAllUserEvents, Users.ListUserEventsError>> =>
  runSafe(Users.listUserEvents(options, config))

/** Suspend the current account for an application user ID.
 * Suspension blocks Passlock passkey and TOTP enrollment and authentication,
 * and the creation and verification of user-bound mailbox challenges. Revoke
 * any sessions issued by your application separately.
 *
 * A request to suspend an already suspended account succeeds. Read the
 * committed status with {@link getUser}. The activity event can appear later.
 *
 * The SDK sends one request. If your application reuses IDs, confirm that the
 * ID still identifies the intended account before retrying after a conflict or
 * ambiguous outcome.
 * @category Users
 */
export const suspendUser = (
  options: Users.SuspendUserOptions,
  config: AuthenticatedOptions
): Promise<Result<Users.UserSuspended, Users.SuspendUserError>> =>
  runSafe(Users.suspendUser(options, config))

export type { UserConflictError, UserUnavailableError } from "./errors.js"
export { isUserConflictError, isUserUnavailableError } from "./errors.js"
export type {
  FindAllUserEvents,
  FindAllUsers,
  GetUserError,
  GetUserOptions,
  ListUserEventsError,
  ListUserEventsOptions,
  ListUsersError,
  ListUsersOptions,
  SuspendUserError,
  SuspendUserOptions,
  User,
  UserEvent,
  UserSummary,
  UserSuspended,
} from "./user/user.js"
export { isFindAllUserEvents, isFindAllUsers, isUser, isUserSuspended } from "./user/user.js"

/**
 * Atomically delete a user's Passlock passkeys, TOTP authenticators, and unexpired
 * pending mailbox challenges explicitly linked to that user. At commit, the
 * user is hidden from the directory and their outstanding passkey ceremonies,
 * passkey verification codes, and prepared passkey management instructions become unusable.
 * Previously issued ID tokens can still pass offline verification until expiry.
 *
 * Passlock removes remaining historical records, including retained activity,
 * in the background. Wait for cleanup before reusing the exact ID. A missing-user
 * result from {@link getUser} can occur while cleanup is still running. A repeated
 * deletion before recreation succeeds with an empty signal list, so it cannot
 * recover signals from a lost response. Finish outstanding deletion retries
 * before recreation. A retry after recreation deletes the replacement account.
 *
 * A concurrent change or transaction size limit can cause the request to fail
 * before any records are deleted. Your application manages its account records
 * and sessions separately. Forward `result.value` from a successful response
 * to the affected user's browser and pass it to `deletePasskeys` from
 * `@passlock/browser` for best-effort removal from the user's password manager.
 * @param options The [application user ID](https://passlock.dev/rest-api/#application-user-ids) resolved from trusted server state.
 * @param config Passlock tenancy, API key and optional endpoint.
 * @returns A promise resolving to a {@link Result} with {@link UserCredentialsDeleted}
 * on success. Expected failures are {@link BadRequestError}, {@link ForbiddenError},
 * {@link UnauthorizedError}, and {@link UserCredentialsDeletionError}.
 * @category Users
 */
export const deleteUser = (options: { userId: string }, config: AuthenticatedOptions) =>
  runSafe(deleteUserE(options, config))

/**
 * @deprecated Use {@link deleteUser} instead.
 * @category Users
 */
export const deleteUserCredentials = deleteUser

export { type UserCredentialsDeleted, UserCredentialsDeletionError } from "./passkey/passkey.js"
