export const SECURITY_UPDATES_ARG = 'GKM_SECURITY_UPDATES';

/** Declare the cache key in the runner stage, immediately before the upgrade. */
export function securityUpdates(afterUpgrade: string): string {
	return `ARG ${SECURITY_UPDATES_ARG}
RUN apk upgrade --no-cache && ${afterUpgrade}`;
}
