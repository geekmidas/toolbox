import type { AuditStorage } from '@geekmidas/audit';
import {
	SnifferEnvironmentParser,
	type SniffResult,
	sniffWithFireAndForget,
} from '@geekmidas/envkit/sniffer';
import type { Logger } from '@geekmidas/logger';
import {
	type Environment,
	environmentReads,
	mergeEnvironmentReads,
} from '@geekmidas/manifest';
import type { Service, ServiceContext } from '@geekmidas/services';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import compact from 'lodash.compact';
import { isMarkedConstruct, markConstruct } from './construct-interface';
import type { TopicEvent } from './publisher';

// Services may short-circuit registration after their first call.
const serviceEnvCache = new Map<Service, Environment>();

/**
 * Noop context for environment sniffing.
 * Used when calling service.register() to detect env vars without a real request.
 * Returns dummy values since services should only use context in instance methods,
 * not during registration.
 */
const snifferContext: ServiceContext = {
	getLogger() {
		// Return a noop logger for sniffing - services shouldn't log during registration
		return {
			debug: () => {},
			info: () => {},
			warn: () => {},
			error: () => {},
			child: () => snifferContext.getLogger(),
		} as unknown as Logger;
	},
	getRequestId() {
		return 'sniffer-context';
	},
	getRequestStartTime() {
		return Date.now();
	},
	hasContext() {
		return false;
	},
	getUser() {
		return undefined;
	},
};

export abstract class Construct<
	TLogger extends Logger = Logger,
	OutSchema extends StandardSchemaV1 | undefined = undefined,
	TServices extends Service[] = [],
	TAuditStorageServiceName extends string = string,
	TAuditStorage extends AuditStorage | undefined = undefined,
	TDatabaseServiceName extends string = string,
	TDatabase = unknown,
> {
	static {
		markConstruct(Construct.prototype);
	}

	/** Database service for this construct (used by Endpoint for RLS/audit context) */
	public databaseService?: Service<TDatabaseServiceName, TDatabase>;

	/**
	 * The deploy unit that runs this, by construct id.
	 *
	 * What an endpoint's `surface` is to it, and for the same reason: something
	 * has to say which process a runnable belongs to, and until this existed the
	 * only thing that said so was the directory its file sat in. Set by the
	 * factory it was built from — `worker.crons`, `api.get(…)` — so it is
	 * carried rather than configured.
	 *
	 * Undefined for a construct built from a free-standing builder, which is
	 * still how `c`, `s` and `f` work.
	 */
	public owner?: string;

	constructor(
		public readonly type: ConstructType,
		public readonly logger: TLogger,
		public readonly services: TServices,
		/**
		 * What this construct publishes once its handler succeeds — each event
		 * bound to its own topic, so a construct publishes to as many as it names.
		 */
		public readonly events: TopicEvent[] = [],
		public outputSchema?: OutSchema,
		public readonly timeout?: number,
		public readonly memorySize?: number,
		public readonly auditorStorageService?: Service<
			TAuditStorageServiceName,
			TAuditStorage
		>,
		/**
		 * The constructs this one declared an edge to, by id.
		 *
		 * What the manifest records. `services` is the same information in the
		 * form a handler runs with — clients, keyed by name — and an id cannot be
		 * recovered from one of those reliably, so both are kept.
		 *
		 * Last in the list because every other parameter is positional and already
		 * spoken for; a new one anywhere else silently rebinds existing callers.
		 */
		public readonly constructs: string[] = [],
	) {}

	/** Sniff the environment reads made by this handler's services. */
	async getEnvironment(): Promise<Environment> {
		const environments: Environment[] = [];
		const services: Service[] = compact([
			...this.services,
			// Each topic an event names is a dependency like any other.
			...this.events.map(({ topic }) => topic),
			this.auditorStorageService,
			this.databaseService,
		]);

		try {
			for (const service of services) {
				const cached = serviceEnvCache.get(service);
				if (cached) {
					environments.push(cached);
					continue;
				}

				// Use sniffService to properly handle all error scenarios
				const result = await sniffService(service);

				// Log any issues for debugging
				if (result.error) {
					this.logger.warn(
						{ error: result.error.message, service: service.serviceName },
						'Service threw error during env sniffing (env vars still captured)',
					);
				}
				if (result.unhandledRejections.length > 0) {
					this.logger.warn(
						{
							errors: result.unhandledRejections.map((e) => e.message),
							service: service.serviceName,
						},
						'Fire-and-forget rejections during env sniffing (suppressed)',
					);
				}

				const reads = environmentReads(result.envVars, result.optionalEnvVars);
				serviceEnvCache.set(service, reads);
				environments.push(reads);
			}
			return mergeEnvironmentReads(...environments);
		} catch (error) {
			this.logger.error(
				{ err: error },
				'Error determining environment variables for construct',
			);

			return {};
		}
	}
}

export enum ConstructType {
	Cron = 'dev.geekmidas.function.cron',
	Endpoint = 'dev.geekmidas.function.endpoint',
	Function = 'dev.geekmidas.function.function',
	Subscriber = 'dev.geekmidas.function.subscriber',
	Queue = 'dev.geekmidas.function.queue',
	Topic = 'dev.geekmidas.resource.topic',
	Processor = 'dev.geekmidas.function.processor',
}

/**
 * Utility to test sniffing a service for environment variables.
 * Useful for debugging services that throw errors during sniffing.
 *
 * @example
 * ```typescript
 * import { sniffService } from '@geekmidas/constructs';
 * import { authService } from './services/AuthService';
 *
 * const result = await sniffService(authService);
 * console.log('Env vars:', result.envVars);
 * console.log('Error:', result.error);
 * ```
 */
export async function sniffService(service: Service): Promise<SniffResult> {
	const sniffer = new SnifferEnvironmentParser();

	return sniffWithFireAndForget(sniffer, () =>
		service.register({
			envParser: sniffer as any,
			context: snifferContext,
		}),
	);
}

// Export for testing
export { snifferContext };

/**
 * Whether a value is something gkm runs or sends to whose environment can be
 * read: an endpoint, a function, a cron, a queue, a subscriber.
 *
 * By the mark and the shape, as `isConstruct` is — never the class, which a
 * second copy of this package does not share.
 */
export function isRunnableConstruct(
	value: unknown,
): value is Pick<Construct, 'type' | 'getEnvironment'> {
	return (
		isMarkedConstruct(value) &&
		typeof (value as Partial<Construct>).type === 'string' &&
		typeof (value as Partial<Construct>).getEnvironment === 'function'
	);
}
