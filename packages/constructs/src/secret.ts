import {
	type ConstructName,
	canonicalId,
	type Declaration,
	type Environment,
	providedKeyFor,
	type Reader,
	serviceKey,
} from '@geekmidas/manifest';
import type { Service } from '@geekmidas/services';
import {
	type Construct,
	markConstruct,
	serverHalfOf,
} from './construct-interface';
import { environmentValues, serverCaller } from './environment';

/** A value explicitly stored for a stage, read by the servers that depend on it. */
export class Secret<TName extends string = string>
	implements Construct<TName, string>
{
	static {
		markConstruct(Secret.prototype);
	}

	readonly id: TName;
	readonly service: Service<Uncapitalize<TName>, string>;
	private readonly key: string;

	constructor(id: ConstructName<TName>) {
		this.id = canonicalId(id as string) as TName;
		this.key = providedKeyFor(this.id, 'secret', 'value');
		this.service = {
			serviceName: serviceKey(this.id) as Uncapitalize<TName>,
			register: ({ envParser }) =>
				envParser.create((get) => ({ value: get(this.key).string() })).parse()
					.value,
		};
	}

	get server() {
		return serverHalfOf(this);
	}

	environment(reader: Reader): Environment {
		if (!serverCaller(reader)) return {};
		return environmentValues(this.id, 'secret', ['value'], {
			source: 'stored',
		});
	}

	declare(): Declaration[] {
		return [
			{ kind: 'secret', id: this.id, source: 'stored', provides: [this.key] },
		];
	}
}
