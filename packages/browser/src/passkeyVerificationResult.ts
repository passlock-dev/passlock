/**
 * Passlock identifiers associated with a registered or authenticated passkey.
 *
 * Use code exchange or ID token verification to obtain the full result on your backend.
 *
 * @category Passkeys (core)
 */
export type PasskeyVerificationResult = {
  /** Discriminator for the passkey verification result. */
  _tag: "PasskeyVerificationResult"

  /**
   * Passlock passkey ID (authenticator ID).
   */
  authenticatorId: string

  /**
   * User identifier associated with the passkey.
   *
   * For registration, this is the user ID supplied by your backend when it
   * authorized the registration.
   */
  userId: string
}

/** @internal */
export const isPasskeyVerificationResult = (
  payload: unknown
): payload is PasskeyVerificationResult =>
  typeof payload === "object" &&
  payload !== null &&
  "_tag" in payload &&
  payload._tag === "PasskeyVerificationResult" &&
  "authenticatorId" in payload &&
  typeof payload.authenticatorId === "string" &&
  "userId" in payload &&
  typeof payload.userId === "string"
