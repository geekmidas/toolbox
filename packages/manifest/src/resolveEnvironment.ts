import { type ConstructManifest, isPublicDeclaration } from './declaration';
import { PUBLIC_PREFIX } from './derive';
import type { Environment, EnvironmentVariable, Reader } from './environment';

export class StageValueMissing extends Error {
	constructor(
		readonly reader: Reader,
		readonly variable: EnvironmentVariable,
	) {
		const command =
			variable.source === 'provisioned' || variable.source === 'drawn'
				? 'gkm provision or gkm secrets:set'
				: 'gkm secrets:set';
		super(
			`'${reader.construct}' (${reader.side}) requires ${variable.name}. Provide it with ${command}.`,
		);
		this.name = 'StageValueMissing';
	}
}

export class UngivenEnvironmentVariable extends Error {
	constructor(
		readonly reader: Reader,
		readonly variable: string,
		readonly providers: readonly string[],
	) {
		super(
			`'${reader.construct}' (${reader.side}) reads ${variable}, which no connected construct gives. Available constructs: ${providers.join(', ')}.`,
		);
		this.name = 'UngivenEnvironmentVariable';
	}
}

/** Bind the requirements found in code to the answers given by its constructs. */
export function bindEnvironment(
	reader: Reader,
	given: Environment,
	reads: Environment,
	providers: readonly string[],
): Environment {
	const environment = { ...given };
	for (const read of Object.values(reads)) {
		const answer = Object.hasOwn(given, read.name)
			? given[read.name]
			: undefined;
		if (!answer)
			throw new UngivenEnvironmentVariable(reader, read.name, providers);
		environment[read.name] = {
			...answer,
			required: answer.required || read.required,
		};
	}
	return environment;
}

export class NonPublicEnvironmentVariable extends Error {
	constructor(
		readonly reader: Reader,
		readonly variable: EnvironmentVariable,
	) {
		super(
			`'${reader.construct}' cannot expose ${variable.name} to its client bundle.`,
		);
		this.name = 'NonPublicEnvironmentVariable';
	}
}

/** Resolve a reader's environment with the stage's values. */
export function environmentOf<T>(
	manifest: ConstructManifest,
	reader: Reader,
	lookup: (variable: EnvironmentVariable) => T | undefined,
	environment?: Environment,
): Record<string, T> {
	const declaration = manifest[reader.construct];
	const prefix =
		reader.side === 'client' && declaration && isPublicDeclaration(declaration)
			? PUBLIC_PREFIX[declaration.variant]
			: '';
	const resolved: [string, T][] = [];

	for (const variable of Object.values(
		environment ?? declaration?.environment?.[reader.side] ?? {},
	)) {
		if (reader.side === 'client' && !variable.public) {
			throw new NonPublicEnvironmentVariable(reader, variable);
		}

		const value = lookup(variable);
		if (value === undefined) {
			if (variable.required) throw new StageValueMissing(reader, variable);
			continue;
		}

		resolved.push([`${prefix}${variable.name}`, value]);
	}
	return Object.fromEntries(resolved);
}
