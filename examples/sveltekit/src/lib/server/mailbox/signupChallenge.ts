import { randomUUID } from 'node:crypto';
import * as v from 'valibot';
import type { MailboxChallengeDetails } from '@passlock/server';
import { CHALLENGE_FLOW_TTL_MS } from '../cookies.js';
import { createUser, getUserByEmail, type DuplicateUser } from '../repository.js';
import {
	type ChallengeAttemptsExceededError,
	type ChallengeExpiredError,
	type ChallengeRateLimitedError,
	type ConsumedChallenge,
	type InvalidChallengeCodeError,
	type InvalidChallengeError,
	createPasslockMailboxChallenge,
	getProjectedMailboxChallenge,
	validateMailboxChallenge,
	verifyAndProjectMailboxChallenge
} from './mailboxChallenge.js';

const SignupMetadataSchema = v.object({
	processExpiresAt: v.number(),
	givenName: v.pipe(v.string(), v.trim(), v.nonEmpty()),
	familyName: v.pipe(v.string(), v.trim(), v.nonEmpty())
});

type SignupMetadata = v.InferOutput<typeof SignupMetadataSchema>;

export type SignupChallenge = {
	_tag: 'SignupChallenge';
	id: string;
	userId: string;
	email: string;
	givenName: string;
	familyName: string;
	processExpiresAt: number;
};

export type CreatedSignupChallenge = {
	_tag: 'CreatedChallenge';
	challenge: SignupChallenge;
	secret: string;
};

const toSignupChallenge = (
	details: MailboxChallengeDetails
): SignupChallenge | InvalidChallengeError => {
	const challenge = validateMailboxChallenge<SignupMetadata>(details, {
		purpose: 'signup',
		metadataSchema: SignupMetadataSchema,
		expiredMessage: 'Signup flow has expired'
	});
	if (challenge._tag === '@error/InvalidChallenge') return challenge;

	return {
		_tag: 'SignupChallenge',
		id: challenge.id,
		userId: challenge.userId,
		email: challenge.email,
		givenName: challenge.metadata.givenName,
		familyName: challenge.metadata.familyName,
		processExpiresAt: challenge.metadata.processExpiresAt
	};
};

export type CreatedChallengeInput = {
	email: string;
	givenName: string;
	familyName: string;
};

/**
 * Create or refresh the signup one-time-code challenge for a new account.
 */
export const createOrRefreshSignupChallenge = async (
	input: CreatedChallengeInput | SignupChallenge
): Promise<CreatedSignupChallenge | DuplicateUser | ChallengeRateLimitedError> => {
	const { email, givenName, familyName } = input;
	const existingAccount = await getUserByEmail(email);
	if (existingAccount) return { _tag: '@error/DuplicateUser', email };

	const processExpiresAt = Date.now() + CHALLENGE_FLOW_TTL_MS;

	// Allocate the Passlock ID before verification and recover it from the challenge on resend.
	const userId = 'userId' in input ? input.userId : randomUUID();
	const result = await createPasslockMailboxChallenge({
		email,
		purpose: 'signup',
		userId,
		metadata: { processExpiresAt, givenName, familyName },
		invalidateOthers: true,
		skipRateLimit: true
	});
	// only relevant when skipRateLimit: false
	if (result._tag === '@error/ChallengeRateLimited') return result;

	const challenge = result.challenge;

	return {
		_tag: 'CreatedChallenge',
		challenge: {
			_tag: 'SignupChallenge',
			id: challenge.challengeId,
			userId,
			email: challenge.email,
			givenName,
			familyName,
			processExpiresAt
		},
		secret: challenge.secret
	};
};

/**
 * Read a pending signup challenge if it still exists and still matches the
 * expected purpose.
 */
export const getPendingSignupChallenge = (challengeId: string): Promise<SignupChallenge | null> =>
	getProjectedMailboxChallenge(challengeId, toSignupChallenge);

/**
 * Verify a signup code, create the local account if needed, and resolve to
 * the new session user.
 */
export const consumeSignupChallenge = async (input: {
	challengeId: string;
	secret: string;
	code: string;
}): Promise<
	| ConsumedChallenge
	| DuplicateUser
	| InvalidChallengeError
	| InvalidChallengeCodeError
	| ChallengeExpiredError
	| ChallengeAttemptsExceededError
> => {
	const challenge = await verifyAndProjectMailboxChallenge(input, toSignupChallenge);
	if (challenge._tag !== 'SignupChallenge') return challenge;

	const user = await createUser({
		userId: challenge.userId,
		email: challenge.email,
		givenName: challenge.givenName,
		familyName: challenge.familyName
	});
	if (user._tag === '@error/DuplicateUser') return user;
	return { _tag: 'ChallengeConsumed', user };
};
