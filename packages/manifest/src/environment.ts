/** One side of the construct receiving an environment value. */
export interface Reader {
	construct: string;
	side: 'server' | 'client';
	relation: 'self' | 'caller' | 'callee' | 'bound';
	/** Declared platforms when the client is a mobile app. */
	mobile?: readonly ('android' | 'ios')[];
}

/** The construct and side for which a credential is made. */
export type Holder = Pick<Reader, 'construct' | 'side'>;

/** The construct that provides a value and which of its values to look up. */
export interface EnvironmentReference {
	construct: string;
	role: string;
}

interface Common {
	name: string;
	required: boolean;
	public: boolean;
	from?: EnvironmentReference;
}

export type EnvironmentVariable = Common &
	(
		| { source: 'provisioned'; holder: Holder }
		| { source: 'derived' | 'stored' | 'drawn'; holder?: never }
	);

export type Environment = Record<string, EnvironmentVariable>;

/** Record discovered reads before discovery joins them to their providers. */
export function environmentReads(
	names: Iterable<string>,
	optional: Iterable<string> = [],
	isPublic = false,
): Environment {
	const optionalNames = new Set(optional);
	return Object.fromEntries(
		[...new Set(names)].sort().map((name) => [
			name,
			{
				name,
				required: !optionalNames.has(name),
				public: isPublic,
				source: 'drawn',
			},
		]),
	);
}

/** Merge reads of one process, retaining the strictest requirement. */
export function mergeEnvironmentReads(
	...environments: Environment[]
): Environment {
	const reads = new Map<string, EnvironmentVariable>();
	for (const environment of environments) {
		for (const read of Object.values(environment)) {
			const prior = reads.get(read.name);
			reads.set(
				read.name,
				prior
					? {
							...prior,
							required: prior.required || read.required,
							public: prior.public || read.public,
						}
					: read,
			);
		}
	}
	return Object.fromEntries(
		[...reads].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
	);
}

/** The names of reads that must have a value. */
export function requiredEnvironmentNames(environment: Environment): string[] {
	return Object.values(environment)
		.filter((read) => read.required)
		.map((read) => read.name)
		.sort();
}
