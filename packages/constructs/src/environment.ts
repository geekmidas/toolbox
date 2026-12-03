import {
	type DeclarationKind,
	type Environment,
	type EnvironmentVariable,
	providedKeyFor,
	type Reader,
} from '@geekmidas/manifest';

/** An environment value offered by one declaration. */
export function environmentValues(
	construct: string,
	kind: DeclarationKind,
	roles: readonly string[],
	options: {
		public?: boolean;
		required?: boolean;
		source?: Exclude<EnvironmentVariable['source'], 'provisioned'>;
	} = {},
): Environment {
	return Object.fromEntries(
		roles.map((role) => {
			const name = providedKeyFor(construct, kind, role);
			const value: EnvironmentVariable = {
				name,
				required: options.required ?? false,
				public: options.public ?? false,
				source: options.source ?? 'derived',
				from: { construct, role },
			};
			return [name, value];
		}),
	);
}

/** A value a caller can only read on a server. */
export function serverCaller(reader: Reader): boolean {
	return reader.side === 'server' && reader.relation === 'caller';
}

/** Fixed env names that a provider offers alongside its own named values. */
export function runtimeEnvironmentValues(
	names: readonly string[],
): Environment {
	return Object.fromEntries(
		names.map((name) => [
			name,
			{ name, required: false, public: false, source: 'derived' },
		]),
	);
}

export const EVENT_PUBLISHER_KEY = 'EVENT_PUBLISHER_CONNECTION_STRING';

export function storageEnvironmentValues(): Environment {
	return runtimeEnvironmentValues([
		'AWS_ACCESS_KEY_ID',
		'AWS_SECRET_ACCESS_KEY',
		'AWS_REGION',
	]);
}
