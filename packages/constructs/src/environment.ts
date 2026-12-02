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
		source?: Exclude<EnvironmentVariable['source'], 'provisioned'>;
	} = {},
): Environment {
	return Object.fromEntries(
		roles.map((role) => {
			const name = providedKeyFor(construct, kind, role);
			const value: EnvironmentVariable = {
				name,
				required: false,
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
