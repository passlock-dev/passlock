# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.15.1] - 2026-12-31

### Changed

- Upgrade NPM/PNPM dependencies

## [2.15.0] - 2026-12-17

### Added

- Tenancies now support multiple API keys. Tenant admins can now create and deploy a new API key before deleting the old one.

### Changed

- Upgrade dependencies
- Passlock signup now requires email mailbox verification

### Breaking changes

- Passkey registration and authentication success responses use `result` with the `PasskeyVerificationResult` discriminator. Read `response.value.result` after checking `response.success` in the Browser SDK.
- The Server SDK returns `PasskeyVerificationResult` from `verifyIdToken` and `PasskeyCodeExchangeResult` from `exchangeCode` on success. Update your type imports, guards, and discriminator checks. Direct REST callers must move code exchange to `GET /v2/{tenancyId}/code/{code}`, which returns the `PasskeyCodeExchangeResult` discriminator.
- Coordinate the Browser and Server SDK upgrades with the v2 API cutover.

## [2.14.1] - 2026-12-15

### Added

(Minor) The Sveltekit demo now generates the `UserID` before sending the signup mailbox challenge. This allows Passlock to immediately delete the challenge if the user subsequently deletes their account.

### Changed

Upgrade dependencies

## [2.14.0] - 2026-12-08

### Added

- Added user management functions to `@passlock/server`

### Changed

- Ensure developer supplied User IDs match `[a-zA-Z0-9-_]+`

## [2.13.0] - 2026-11-26

### Added

- `@passlock/server` adds `deleteUser` as a standalone function and `Passlock` method. Both call `DELETE /v2/{tenancyId}/users/{userId}`, with the user ID encoded as a single path segment. The operation atomically deletes passkeys, TOTP authenticators, and pending, unexpired mailbox challenges linked to the user. It returns passkey deletion signals for the Browser SDK and queues historical cleanup.

### Deprecated

- Replace `passlock.deleteUserCredentials({ userId })` with `passlock.deleteUser({ userId })`, or `deleteUserCredentials({ userId }, config)` with `deleteUser({ userId }, config)`. After upgrading the SDK, the deprecated aliases also use the new endpoint. Direct REST callers must migrate from `DELETE /v2/{tenancyId}/users/credentials?userId=...` to the new path because the revised API rejects the old URL.

### Refactored

- `@passlock/cli` now uses effect/cli under the hood.

### Fixed

- Sveltekit example now handles [orphaned passkeys][missing-passkeys]

## [2.12.0] - 2026-11-24

### Added

- Enroll TOTP authenticators
- Verify TOTP generated codes
- Manage authenticators
- Update the SvelteKit demo app to incorporate TOTP authentication

## [2.11.1] - 2026-11-10

### Changed

- Upgrade dependencies and fix pnpm audit issues
- Clean up example app

## [2.11.0] - 2026-11-05

### Changed

- Upgrade dependencies

## [2.10.0] - 2026-09-17

### Added

- `@passlock/browser` now provides `deleteOrphanedPasskey` as a standalone
  function and `Passlock` method for best-effort local cleanup after
  authentication returns an `OrphanedPasskeyError`. Passkeys that still have a
  vault record continue to use the prepared-token `deletePasskeys` flow.

## [2.9.3] - 2026-06-27

### Changed

- `@passlock/server` `createMailboxChallenge` will now send the challenge email unless `sendEmail: false` is set explicitly.
- Upgraded npm dependencies

## [2.9.2] - 2026-06-25

### Removed

- Legacy code relating to old V1 endpoints

## [2.9.1] - 2026-06-25

### Changed

- Upgrade dependencies

## [2.9.0] - 2026-06-16

### Added

- `@passlock/server` mailbox challenge creation now accepts `sendEmail: true` to request Passlock-managed delivery for one-time-code emails. Omitting `sendEmail`, or passing `sendEmail: false`, preserves the existing generate-only behavior and keeps returning the generated `code` and rendered `message` for custom delivery.

- `@passlock/server` and the `POST /v2/:tenancyId/challenges` REST API now accept an optional recipient `name` when creating mailbox challenges. The name is used for email delivery only and does not affect challenge scope, lookup, invalidation, or verification.

## [2.8.0] - 2026-06-15

### Added

- Delete passkey now uses an exchangeable token to synchronize backend and frontend records. This process is similar to that used for passkey registration. The backend initiates the process, returning a token. The frontend uses this token to perform its client-side cleanup.

- Update passkey now uses an exchangeable token to synchronize backend and frontend records. This process is similar to that used for passkey registration. The backend initiates the process, returning a token. The frontend uses this token to update the device passkeys.

### Removed

- Browser-initiated passkey updates and deletions are no longer possible

### Changed

- It is now only possible to update **all** passkeys for a given `userId`. Previous versions of `@passlock/browser` implied it was possible to update a specific passkey, however the WebAuthn specs don't actually permit this.

## [2.7.0] - 2026-06-12

### Added

- New skill to support versioning of workspace packages.

### Removed

- Changeset package as we now use Codex/Claude
- `@passlock/browser/safe`, `@passlock/browser/unsafe`, `@passlock/server/safe` and `@passlock/server/unsafe`. Every client and function is now _safe_ by default.

### Changed

- Determine passkey RP ID during registration or authentication initiation/authorization instead of pulling it from the tenancy settings.
  The RP ID must now be provided by the caller:

  ```ts
  import { Passlock } from "@passlock/server";

  const passlock = new Passlock({
    tenancyId,
    apiKey
  });

  await passlock.authorizePasskeyRegistration({
    rpId: 'example.com',
    rpName: 'Example App',
    ...
  });

  await passlock.authorizePasskeyAuthentication({
    rpId: 'example.com',
    ...
  });
  ```

## [2.6.0] - 2026-06-10

### Changed

- Server side passkey registration preparation. This prevents untrusted clients from registering passkeys without proper authorization.
- Updated CHANGELOG.md format following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

### Added

- (Optional) Server side passkey authentication preparation. Allows developers to supply known passkey IDs (allowCredentials) and other authentication options directly in backend code instead of threading them through the frontend.

## [2.5.3] - 2026-06-02

### Changed

- Upgrade dependencies.

## [2.5.2] - 2026-05-21

### Changed

- Upgrade dependencies.

## [2.5.1] - 2026-05-15

### Changed

- Upgrade dependencies, including upgrading to PNPM v11.

## [2.5.0] - 2026-04-28

### Changed

- Introduce class-based variants in addition to the safe and unsafe functions.

## [2.4.3] - 2026-04-20

### Changed

- Upgrade dependencies.
- Rename `@passlock/client` to `@passlock/browser` to reflect its intended usage and deployment.

## [2.4.2] - 2026-04-16

### Changed

- Upgrade dependencies.

## [2.4.1] - 2026-04-08

### Changed

- Upgrade dependencies.

## [2.4.0] - 2026-04-07

### Added

- Introduce one-time codes, delivered via email. This feature can be used to verify mailbox ownership and is often used for signups, logins, and pending account email changes. See the [blog post](https://passlock.dev/blog/mailboxchallenges/).

## [2.3.1] - 2026-03-26

### Changed

- Update npm dependencies.

## [2.3.0] - 2026-03-26

### Added

- Add SvelteKit example app support for email-based one-time login codes, mailbox verification emails, and step-up authentication for account management.

## [2.2.1]

### Changed

- Upgrade dependencies, including Vite 8.

## [2.2.0] - 2026-03-19

### Added

- Add `deleteUserPasskeys` helper utilities.

  If you have assigned a `userId` to one or more passkeys, you can now use the `deleteUserPasskeys` function to delete all passkeys associated with that `userId`. This is useful for account closure scenarios.

  Note: `deleteUserPasskeys` is available in the `@passlock/browser` and `@passlock/server` packages and can be used to delete passkeys in your Passlock vault and also from local devices/browsers.

### Changed

- Simplify typeguards.

  Developers no longer need to use a typeguard for the successful branch of a "safe" function. Instead of:

  ```ts
  const result = doSomething()
  if (isXXX(result)) {
    ...
  }
  ```

  You can now do:

  ```ts
  const result = doSomething()
  if (result.success) {
    ...
  }
  ```

  This should improve the developer experience because you do not need to know which typeguard to use.

  Note: typeguards continue to work, as does discriminating based on the `_tag` property.

## [2.1.5]

### Changed

- Upgrade dependencies.

## [2.1.4]

### Changed

- Upgrade dependencies.

## [2.1.3]

### Changed

- Upgrade dependencies.

## [2.1.2]

### Changed

- Update npm dependencies.
- Upgrade dependencies.

## [2.1.1] - 2026-03-19

### Changed

- Upgrade dependencies, including Vite 8.
- Upgrade dependencies.

## [2.1.0] - 2026-03-07

### Added

- Introduce a new `@passlock/server` package to replace the deprecated `@passlock/node` package. `@passlock/server` is largely backend agnostic because it uses the standardized fetch protocol instead of native Node.js libraries.
- Add `deleteUserPasskeys` helper utilities.

  If you have assigned a `userId` to one or more passkeys, you can now use the `deleteUserPasskeys` function to delete all passkeys associated with that `userId`. This is useful for account closure scenarios.

  Note: `deleteUserPasskeys` is available in the `@passlock/browser` and `@passlock/server` packages and can be used to delete passkeys in your Passlock vault and also from local devices/browsers.

### Changed

- Simplify typeguards.

  Developers no longer need to use a typeguard for the successful branch of a "safe" function. Instead of:

  ```ts
  const result = doSomething()
  if (isXXX(result)) {
    ...
  }
  ```

  You can now do:

  ```ts
  const result = doSomething()
  if (result.success) {
    ...
  }
  ```

  This should improve the developer experience because you do not need to know which typeguard to use.

  Note: typeguards continue to work, as does discriminating based on the `_tag` property.

## [2.0.9]

### Changed

- Upgrade dependencies, including Vite 8.

## [2.0.8] - 2026-03-19

### Added

- Add `deleteUserPasskeys` helper utilities.

  If you have assigned a `userId` to one or more passkeys, you can now use the `deleteUserPasskeys` function to delete all passkeys associated with that `userId`. This is useful for account closure scenarios.

  Note: `deleteUserPasskeys` is available in the `@passlock/client` and `@passlock/server` packages and can be used to delete passkeys in your Passlock vault and also from local devices/browsers.

[missing-passkeys]: https://passlock.dev/passkeys/handling-missing-passkeys
