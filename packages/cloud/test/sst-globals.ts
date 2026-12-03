/**
 * Minimal stand-ins for the globals SST injects.
 *
 * Components extend `sst.aws.*`, which is evaluated when the module loads — so
 * without these, importing a component throws a ReferenceError and nothing in
 * the package is reachable from a test, pure or not.
 *
 * These are deliberately not a Pulumi emulation. They make components
 * *importable*, so the adapter's decisions can be asserted as data. Verifying
 * that real resources are created is a different job, for Pulumi's own mocks or
 * a deploy.
 *
 * The addresses below are shaped like the real ones — an ARN with a region in
 * the fourth field, a queue URL with a host — because `provides()` reads them
 * apart. A stub returning `'stub'` would make those functions importable and
 * still untestable.
 */

const STUB_REGION = 'stub-region';
const STUB_ACCOUNT = '123456789012';

class StubComponent {
	readonly name: string;
	readonly nodes: { bucket: { region: string } };
	/** What the component was constructed with, so a wrapper's args are assertable. */
	readonly args: unknown;

	constructor(name: string, props?: unknown) {
		this.name = name;
		this.args = props;
		this.nodes = { bucket: { region: STUB_REGION } };
	}

	/** Shaped like a real ARN: `provides()` reads the region out of field four. */
	get arn() {
		return `arn:aws:sqs:${STUB_REGION}:${STUB_ACCOUNT}:${this.name}`;
	}

	get url() {
		return `https://sqs.${STUB_REGION}.amazonaws.com/${STUB_ACCOUNT}/${this.name}`;
	}

	/** What `subscribe` was given, so a consumer's wiring is assertable. */
	readonly subscribed: { subscriber: unknown; args: unknown }[] = [];

	subscribe(subscriber: unknown, args?: unknown) {
		this.subscribed.push({ subscriber, args });
		return this;
	}

	/** Components override this to widen the payload; the base supplies a name. */
	getSSTLink() {
		return { properties: { name: this.name }, include: [] };
	}
}

/**
 * A topic, plus SST's static `subscribe` to a topic made outside the app,
 * recorded so a subscription to one is assertable.
 */
class StubSnsTopic extends StubComponent {
	static readonly external: {
		name: string;
		topicArn: unknown;
		subscriber: unknown;
		args: unknown;
	}[] = [];

	static subscribe(
		name: string,
		topicArn: unknown,
		subscriber: unknown,
		args?: unknown,
	) {
		StubSnsTopic.external.push({ name, topicArn, subscriber, args });
		return { name };
	}
}

/** A router records what it was asked to route, so the wiring is assertable. */
class StubRouter extends StubComponent {
	readonly routed: { pattern: string; bucket: unknown }[] = [];

	get url() {
		return `https://${this.name}.stub.cloudfront.net`;
	}

	routeBucket(pattern: string, bucket: unknown) {
		this.routed.push({ pattern, bucket });
	}
}

/**
 * An HTTP API records the routes and authorizers it was given, and hands each
 * authorizer back an id, so how routes are wired to them is assertable.
 */
class StubApiGateway extends StubComponent {
	readonly routes: { key: string; handler: unknown; args: unknown }[] = [];
	readonly authorizers: { name: string; [k: string]: unknown }[] = [];

	route(key: string, handler: unknown, args?: unknown) {
		this.routes.push({ key, handler, args });
	}

	addAuthorizer(config: { name: string; [k: string]: unknown }) {
		this.authorizers.push(config);
		return { id: `${config.name}-authorizer-id` };
	}
}

/**
 * A WebSocket API: its two addresses shaped like the real ones — `provides()`
 * reads the region out of the management endpoint — and the routes and the
 * transform it was given, so the wiring is assertable.
 */
class StubApiGatewayWebSocket extends StubComponent {
	readonly routes: { key: string; handler: unknown; args: unknown }[] = [];

	get url() {
		return `wss://${this.name}.execute-api.${STUB_REGION}.amazonaws.com/$default`;
	}

	get managementEndpoint() {
		return `https://${this.name}.execute-api.${STUB_REGION}.amazonaws.com/$default`;
	}

	route(key: string, handler: unknown, args?: unknown) {
		this.routes.push({ key, handler, args });
	}

	getSSTLink() {
		return {
			properties: {
				url: this.url,
				managementEndpoint: this.managementEndpoint,
			},
			include: [{ permission: { actions: ['execute-api:ManageConnections'] } }],
		};
	}
}

/** A table, with the name a link hands over and the grant it carries. */
class StubDynamo extends StubComponent {
	getSSTLink() {
		return {
			properties: { name: this.name },
			include: [{ permission: { actions: ['dynamodb:*'] } }],
		};
	}
}

/**
 * An instance with the five parts a connection URL is composed from, and no
 * `reader` — an RDS instance has one endpoint, which is the whole reason
 * `urlFor({ reader: true })` hands back the writer's address.
 */
class StubPostgres extends StubComponent {
	readonly host = 'db.stub.rds.amazonaws.com';
	readonly port = 5432;
	readonly database = 'stubdb';
	readonly username = 'postgres';
	readonly password = 'stub-password';
}

/** A secret is not an `sst.aws.*` component and carries a value, not an address. */
class StubSecret {
	readonly name: string;

	constructor(name: string, placeholder?: string) {
		this.name = name;
		this.value = placeholder ?? `stub-secret-${name}`;
	}

	readonly value: string;

	getSSTLink() {
		return { properties: { value: this.value }, include: [] };
	}
}

const util = {
	/** Resolves eagerly, so `provides()` returns real strings under test. */
	all<T>(values: T[]) {
		return { apply: <R>(fn: (v: T[]) => R) => fn(values) };
	},
	/** The single-value form of `all`, same eagerness. */
	output<T>(value: T) {
		return { apply: <R>(fn: (v: T) => R) => fn(value) };
	},
	/** Pulumi's `secret` marker is identity under test. */
	secret<T>(value: T) {
		return value;
	},
	interpolate(strings: TemplateStringsArray, ...values: unknown[]) {
		return strings.reduce((out, part, i) => out + part + (values[i] ?? ''), '');
	},
};

Object.assign(globalThis, {
	sst: {
		Secret: StubSecret,
		aws: {
			Bucket: StubComponent,
			Queue: StubComponent,
			SnsTopic: StubSnsTopic,
			Function: StubComponent,
			ApiGatewayV2: StubApiGateway,
			ApiGatewayWebSocket: StubApiGatewayWebSocket,
			Dynamo: StubDynamo,
			CronV2: StubComponent,
			StaticSite: StubComponent,
			Nextjs: StubComponent,
			Router: StubRouter,
			Postgres: StubPostgres,
			/** A grant, recorded as given, so a link's IAM is assertable. */
			permission: (args: unknown) => ({ permission: args }),
			/** A DNS adapter, recorded as given, so a domain's zone is assertable. */
			dns: (args: unknown) => ({ dns: args }),
		},
	},
	$util: util,
	$interpolate: util.interpolate,
	// `$app` carries the deploy's own settings; components read the region off
	// it when nothing more specific was supplied.
	$app: { name: 'stub', providers: { aws: { region: 'eu-west-1' } } },
});
