/** One side of the construct receiving an environment value. */
export interface Reader {
	construct: string;
	side: 'server' | 'client';
	relation: 'self' | 'caller' | 'callee' | 'bound';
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
