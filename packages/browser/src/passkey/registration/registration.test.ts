import fetchMock from "@fetch-mock/vitest"
import type {
  PublicKeyCredentialCreationOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser"
import { Context, Effect, pipe } from "effect"
import { afterAll, describe, expect, it, vi } from "vitest"
import { Endpoint, TenancyId } from "../../internal/index.js"
import { Logger } from "../../logger.js"
import { PasskeyUnsupportedError } from "../errors.js"
import {
  fetchOptions,
  RegistrationHelper,
  registerPasskey,
  startRegistration,
  verifyCredential,
} from "./registration.js"

const loggerTest = {
  logDebug: () => Effect.void,
  logError: () => Effect.void,
  logInfo: () => Effect.void,
  logWarn: () => Effect.void,
} satisfies typeof Logger.Service

describe(fetchOptions.name, () => {
  const endpoint = "https://api.passlock.dev"
  const tenancyId = "dummyTenancyId"
  const registrationToken = "dummyRegistrationToken"

  const ctx = pipe(
    Context.make(Endpoint, { endpoint }),
    Context.add(Logger, loggerTest),
    Context.add(TenancyId, { tenancyId })
  )

  const expectedRoute = `${endpoint}/v2/${tenancyId}/passkey/registration/options`

  const mockResponse = {
    optionsJSON: {},
    sessionToken: "dummySessionToken",
  }

  it("should redeem the registration token", async () => {
    fetchMock.mockGlobal().postOnce(expectedRoute, mockResponse)

    const result = await pipe(
      fetchOptions({ registrationToken }),
      Effect.provideContext(ctx),
      Effect.runPromise
    )

    expect(result.sessionToken).toBeTruthy()
    expect(result.optionsJSON).toBeTruthy()
    expect(fetchMock).toHavePosted(expectedRoute, {
      body: { registrationToken },
    })
  })

  it("should invoke the onEvent handler", async () => {
    fetchMock.mockGlobal().postOnce(expectedRoute, mockResponse)

    const onEvent = vi.fn()

    await pipe(
      fetchOptions({ onEvent, registrationToken }),
      Effect.provideContext(ctx),
      Effect.runPromise
    )

    expect(onEvent).toHaveBeenCalledWith("optionsRequest")
  })
})

describe(startRegistration.name, () => {
  describe("given valid options", () => {
    const optionsJSON = {
      challenge: "dummyChallenge",
      pubKeyCredParams: [],
      rp: {
        id: "old.example.com",
        name: "Old Example",
      },
      user: {
        displayName: "Test User",
        id: "dummyUserId",
        name: "test@example.com",
      },
    } satisfies PublicKeyCredentialCreationOptionsJSON

    const registrationHelperTest = {
      browserSupportsWebAuthn: () => true,
      startRegistration: () => Promise.resolve({} as RegistrationResponseJSON),
    } satisfies typeof RegistrationHelper.Service

    it("should invoke the underlying startRegistration function", async () => {
      await pipe(
        startRegistration({} as PublicKeyCredentialCreationOptionsJSON, {}),
        Effect.provideService(Logger, loggerTest),
        Effect.provideService(RegistrationHelper, registrationHelperTest),
        Effect.runPromise
      )
    })

    it("should pass the authorized RP ID through to WebAuthn", async () => {
      const startRegistrationMock = vi.fn(() => Promise.resolve({} as RegistrationResponseJSON))
      const registrationHelperTest = {
        browserSupportsWebAuthn: () => true,
        startRegistration: startRegistrationMock,
      } satisfies typeof RegistrationHelper.Service

      await pipe(
        startRegistration(optionsJSON, {}),
        Effect.provideService(Logger, loggerTest),
        Effect.provideService(RegistrationHelper, registrationHelperTest),
        Effect.runPromise
      )

      expect(startRegistrationMock).toHaveBeenCalledWith({ optionsJSON })
    })
  })

  describe("if the device does not support passkeys", () => {
    const registrationHelperTest = {
      browserSupportsWebAuthn: () => false,
      startRegistration: () => Promise.resolve({} as RegistrationResponseJSON),
    } satisfies typeof RegistrationHelper.Service

    it("should return an error", async () => {
      const result = await pipe(
        startRegistration({} as PublicKeyCredentialCreationOptionsJSON, {}),
        Effect.flip,
        Effect.provideService(Logger, loggerTest),
        Effect.provideService(RegistrationHelper, registrationHelperTest),
        Effect.runPromise
      )

      expect(result).toBeInstanceOf(PasskeyUnsupportedError)
    })
  })
})

describe(verifyCredential.name, () => {
  const endpoint = "https://api.passlock.dev"
  const tenancyId = "dummyTenancyId"

  const ctx = pipe(
    Context.make(Endpoint, { endpoint }),
    Context.add(Logger, loggerTest),
    Context.add(TenancyId, { tenancyId })
  )

  const expectedRoute = `${endpoint}/v2/${tenancyId}/passkey/registration/verification`

  const mockResponse = {
    _tag: "RegistrationSuccess",
    code: "dummyCode",
    id_token: "dummyIdToken",
    result: {
      _tag: "PasskeyVerificationResult",
      authenticatorId: "dummyPasskeyId",
      userId: "dummyUserId",
    },
  }

  it("should verify the registration credential", async () => {
    fetchMock.mockGlobal().postOnce(expectedRoute, mockResponse)

    const result = await pipe(
      verifyCredential("dummySessionToken", {} as RegistrationResponseJSON, {}),
      Effect.provideContext(ctx),
      Effect.runPromise
    )

    expect(result).toStrictEqual(mockResponse)
  })
})

describe(registerPasskey.name, () => {
  const endpoint = "https://api.passlock.dev"
  const tenancyId = "dummyTenancyId"
  const registrationToken = "dummyRegistrationToken"

  const registrationHelperTest = {
    browserSupportsWebAuthn: () => true,
    startRegistration: () => Promise.resolve({} as RegistrationResponseJSON),
  } satisfies typeof RegistrationHelper.Service

  const ctx = pipe(
    Context.make(Endpoint, { endpoint }),
    Context.add(Logger, loggerTest),
    Context.add(TenancyId, { tenancyId }),
    Context.add(RegistrationHelper, registrationHelperTest)
  )

  const optionsRoute = `${endpoint}/v2/${tenancyId}/passkey/registration/options`

  const optionsResponse = {
    optionsJSON: {},
    sessionToken: "dummySessionToken",
  }

  const verificationRoute = `${endpoint}/v2/${tenancyId}/passkey/registration/verification`

  const verificationResponse = {
    _tag: "RegistrationSuccess",
    code: "dummyCode",
    id_token: "dummyIdToken",
    result: {
      _tag: "PasskeyVerificationResult",
      authenticatorId: "dummyPasskeyId",
      userId: "dummyUserId",
    },
  }

  it("should redeem the token and kick off the registration", async () => {
    fetchMock.mockGlobal().postOnce(optionsRoute, optionsResponse)
    fetchMock.mockGlobal().postOnce(verificationRoute, verificationResponse)

    await pipe(
      registerPasskey({ registrationToken }, { tenancyId }),
      Effect.provideContext(ctx),
      Effect.runPromise
    )
  })
})

afterAll(() => {
  fetchMock.unmockGlobal()
})
