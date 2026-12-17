import { confirm, intro, isCancel, log, outro, spinner, text } from "@clack/prompts"
import { Data, Effect, Option, Result, Schema } from "effect"
import kleur from "kleur"
import { fetchNetwork, type NetworkFetch } from "./network.js"

class CancelError extends Data.TaggedError("@error/Abort")<object> {}

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const SignupPayload = Schema.Struct({
  email: Schema.String,
  firstName: Schema.String,
  lastName: Schema.String,
})

type SignupPayload = typeof SignupPayload.Type

export class DuplicateEmail extends Schema.TaggedError<DuplicateEmail>("@error/DuplicateEmail")(
  "@error/DuplicateEmail",
  { message: Schema.String }
) {}

export const TenancyData = Schema.TaggedStruct("TenancyData", {
  apiKey: Schema.String,
  tenancyId: Schema.String,
})

export type TenancyData = typeof TenancyData.Type

const SignupChallenge = Schema.Struct({
  attemptId: Schema.String,
  challengeId: Schema.String,
  secret: Schema.String,
  expiresAt: Schema.Number,
})

type SignupChallenge = typeof SignupChallenge.Type

class SignupFlowError extends Schema.TaggedError<SignupFlowError>()("@error/SignupFlow", {
  reason: Schema.Literals([
    "invalid",
    "invalidCode",
    "attempts",
    "expired",
    "conflict",
    "alreadyCompleted",
    "unavailable",
  ]),
  message: Schema.String,
}) {}

class ChallengeRateLimited extends Schema.TaggedError<ChallengeRateLimited>()(
  "@error/ChallengeRateLimited",
  { message: Schema.String, retryAfterSeconds: Schema.Number }
) {}

class SignupRequestFailure extends Data.TaggedError("@error/SignupRequestFailure")<{
  message: string
}> {}

const ErrorResponse = Schema.Union([DuplicateEmail, SignupFlowError, ChallengeRateLimited])

const captureData: Effect.Effect<SignupPayload, CancelError> = Effect.gen(function* () {
  const email = yield* Effect.promise(() =>
    text({
      message: "Root account email? (we'll send a single use code to this address)",

      placeholder: "jdoe@gmail.com",

      validate(value) {
        if (!value || value.length === 0) return `Value is required!`
        if (!emailRegex.test(value)) return `Please provide a valid email address!`
      },
    })
  )

  if (isCancel(email)) return yield* new CancelError()

  const firstName = yield* Effect.promise(() =>
    text({
      message: "Your first/given name",

      placeholder: "John",

      validate(value) {
        if (!value || value.length === 0) return `Value is required!`
      },
    })
  )

  if (isCancel(firstName)) return yield* new CancelError()

  const lastName = yield* Effect.promise(() =>
    text({
      message: "Your last/family name",

      placeholder: "Doe",

      validate(value) {
        if (!value || value.length === 0) return `Value is required!`
      },
    })
  )

  if (isCancel(lastName)) return yield* new CancelError()

  const isConfirmed = yield* Effect.promise(() =>
    confirm({
      message: `Using ${firstName} ${lastName} <${email}>, continue?`,
    })
  )

  if (isCancel(isConfirmed)) return yield* new CancelError()

  return isConfirmed ? { email, firstName, lastName } : yield* captureData
})

const requestSignup = (endpoint: string, path: string, payload: object) =>
  Effect.gen(function* () {
    const response = yield* fetchNetwork(new URL(path, endpoint), "post", payload).pipe(
      Effect.mapError(() => new SignupRequestFailure({ message: "Could not reach Passlock" }))
    )
    const body = yield* response.json.pipe(
      Effect.mapError(() => new SignupRequestFailure({ message: "Invalid server response" }))
    )
    if (response.status >= 200 && response.status < 300) return body
    const decoded = Schema.decodeUnknownOption(ErrorResponse)(body)
    if (Option.isSome(decoded)) return yield* Effect.fail(decoded.value)
    return yield* new SignupRequestFailure({
      message: `Signup request failed (${response.status})`,
    })
  })

export const startSignup = (payload: SignupPayload, endpoint: string) =>
  requestSignup(endpoint, "/v2/signup/challenges", payload).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(SignupChallenge)),
    Effect.mapError((error) =>
      error._tag === "SchemaError"
        ? new SignupRequestFailure({ message: "Invalid challenge response" })
        : error
    )
  )

export const resendSignup = (pending: SignupChallenge, endpoint: string) =>
  requestSignup(endpoint, "/v2/signup/challenges/resend", {
    attemptId: pending.attemptId,
    challengeId: pending.challengeId,
    secret: pending.secret,
  }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(SignupChallenge)),
    Effect.mapError((error) =>
      error._tag === "SchemaError"
        ? new SignupRequestFailure({ message: "Invalid challenge response" })
        : error
    )
  )

export const completeSignup = (pending: SignupChallenge, code: string, endpoint: string) =>
  requestSignup(endpoint, "/v2/signup/complete", {
    attemptId: pending.attemptId,
    challengeId: pending.challengeId,
    secret: pending.secret,
    code,
  }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(TenancyData)),
    Effect.mapError((error) =>
      error._tag === "SchemaError"
        ? new SignupRequestFailure({ message: "Invalid account response" })
        : error
    )
  )

const askCode = Effect.gen(function* () {
  const entered = yield* Effect.promise(() =>
    text({
      message: "Six-digit code (or resend)",
      validate(value) {
        if (!value || (!/^\d{6}$/.test(value) && value.toLowerCase() !== "resend"))
          return "Enter six digits or type resend"
      },
    })
  )
  if (isCancel(entered)) return yield* new CancelError()
  return entered
})

const tryResend = (pending: SignupChallenge, resendAt: number, endpoint: string) =>
  Effect.gen(function* () {
    const remaining = Math.ceil((resendAt - Date.now()) / 1000)
    if (remaining > 0) {
      log.message(`You can request another code in ${remaining} seconds.`)
      return { pending, resendAt }
    }
    const resent = yield* Effect.result(resendSignup(pending, endpoint))
    if (Result.isFailure(resent)) {
      if (resent.failure._tag === "@error/ChallengeRateLimited") {
        const retryAt = Date.now() + resent.failure.retryAfterSeconds * 1000
        log.message(`Please wait ${resent.failure.retryAfterSeconds} seconds before resending.`)
        return { pending, resendAt: retryAt }
      }
      return yield* Effect.fail(resent.failure)
    }
    log.success("A new code was sent. The previous code no longer works.")
    return { pending: resent.success, resendAt: Date.now() + 60_000 }
  })

const tryComplete = (pending: SignupChallenge, code: string, endpoint: string) =>
  Effect.gen(function* () {
    const result = yield* Effect.result(completeSignup(pending, code, endpoint))
    if (Result.isSuccess(result)) return result.success
    const error = result.failure
    if (error._tag === "@error/SignupFlow" && error.reason === "invalidCode") {
      log.error("Incorrect code. Try again.")
      return null
    }
    if (error._tag === "@error/SignupFlow" && error.reason === "unavailable") {
      log.error("The service is temporarily unavailable. Retrying this code is safe.")
      return null
    }
    if (error._tag === "@error/SignupRequestFailure") {
      log.error(
        "Could not confirm signup. Retry this code; if signup completed, sign in to the Console for your API keys."
      )
      return null
    }
    return yield* Effect.fail(error)
  })

const awaitVerification = (initial: SignupChallenge, endpoint: string) =>
  Effect.gen(function* () {
    let pending = initial
    let resendAt = Date.now() + 60_000
    while (true) {
      const entered = yield* askCode
      if (entered.toLowerCase() === "resend") {
        const next = yield* tryResend(pending, resendAt, endpoint)
        pending = next.pending
        resendAt = next.resendAt
        continue
      }
      const completed = yield* tryComplete(pending, entered, endpoint)
      if (completed) return completed
    }
  })

export const init = (endpoint: string): Effect.Effect<void, never, NetworkFetch> =>
  Effect.gen(function* () {
    intro("Setting up a new Passlock cloud instance...")
    const details = yield* captureData
    const sending = spinner()
    sending.start("Sending verification code")
    const pending = yield* startSignup(details, endpoint).pipe(
      Effect.tapError(() => Effect.sync(() => sending.stop("Could not send code")))
    )
    sending.stop("Verification code sent")
    log.message(`Enter the code sent to ${details.email}. Type resend to request another code.`)
    const { tenancyId, apiKey } = yield* awaitVerification(pending, endpoint)
    log.success("Here are your development instance credentials. Keep them secure:")
    log.message(`Tenancy ID: ${kleur.green(tenancyId)}\nAPI Key: ${kleur.green(apiKey)}`)
    log.message(
      `Sign in to the Console at ${kleur.blue().underline("https://console.passlock.dev")}`
    )
    log.message(`Quick start: ${kleur.blue().underline("https://passlock.dev/getting-started/")}`)
    outro("You're all set!")
  }).pipe(
    Effect.catchTags({
      "@error/Abort": () => Effect.sync(() => log.error("Operation cancelled")),
      "@error/DuplicateEmail": () =>
        Effect.sync(() =>
          log.error("Email already registered. Sign in at https://console.passlock.dev")
        ),
      "@error/ChallengeRateLimited": (error) =>
        Effect.sync(() =>
          log.error(`Please wait ${error.retryAfterSeconds} seconds before requesting a code.`)
        ),
      "@error/SignupFlow": (error) =>
        Effect.sync(() =>
          log.error(
            error.reason === "alreadyCompleted"
              ? "Signup completed. Sign in to the Console to view or regenerate your API keys."
              : error.reason === "expired" || error.reason === "attempts"
                ? "The code expired or had too many attempts. Run passlock init again."
                : "Could not complete signup. Run passlock init again."
          )
        ),
      "@error/SignupRequestFailure": (error) => Effect.sync(() => log.error(error.message)),
    })
  )
