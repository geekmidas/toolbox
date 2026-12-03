import type { EnvValidator, ValidationResult } from '@geekmidas/envkit/sst';
import { requiredEnvironmentNames } from '@geekmidas/manifest';
import { type GkmLinkable, ResourceType } from '../Linkable';
import {
	type EnvironmentInput,
	environmentFrom,
	LinkedEnvironment,
} from '../LinkedEnvironment';
import type { StackType } from '../Stack';

/**
 * `Function` — wraps SST's `sst.aws.Function` with standard env defaults and
 * before-deploy env-var validation.
 *
 * `FunctionProps` extends the native `sst.aws.FunctionArgs`, so every native
 * option (`handler`, `name`, `nodejs`, `vpc`, `url`, `permissions`, …) passes
 * through; the construct only merges env defaults, defaults the runtime to
 * `nodejs26.x` and JSON logging (both overridable), and resolves/validates
 * `link` from the `links` pool against the required `envVars`.
 *
 * Source-only (extends ambient `sst.aws.*`); see docs §2.
 */
export class Function<
		TStage extends string = string,
		TDomain extends string = string,
	>
	extends sst.aws.Function
	implements GkmLinkable
{
	readonly _id!: string;
	private readonly validator: EnvValidator;
	private readonly requiredNames: readonly string[];

	get _type() {
		return ResourceType.Function;
	}

	constructor(
		stack: StackType<TStage, TDomain>,
		id: string,
		props: FunctionProps,
	) {
		const {
			links = [],
			envVars = {},
			autoValidate = true,
			environment,
			runtime,
			logging,
			...fnArgs
		} = props;

		const mergedEnvironment = {
			...LinkedEnvironment.createBaseEnvironment(stack, id),
			...environment,
		};

		const linked = new LinkedEnvironment(links, {
			whitelist: Object.keys(mergedEnvironment),
			context: id,
		});
		const reads = environmentFrom(envVars);
		const names = Object.keys(reads);
		const required = requiredEnvironmentNames(reads);
		if (autoValidate) {
			linked.validator.assert(required);
		}

		super(id, {
			...fnArgs,
			environment: mergedEnvironment,
			// Resolved from `links` when `envVars` names what it needs; otherwise
			// the `link` it was given — the edges a manifest declared.
			link: names.length > 0 ? linked.resolveLink(names) : (fnArgs.link ?? []),
			runtime: runtime ?? 'nodejs26.x',
			logging: logging ?? { format: 'json' },
		});

		this._id = id;
		this.validator = linked.validator;
		this.requiredNames = required;
	}

	/** Its address, for whatever declared an edge to it. */
	provides(): Record<string, $util.Input<string>> {
		return { url: this.url };
	}

	/** Re-runs validation and returns the result (does not throw). */
	validate(): ValidationResult {
		return this.validator.validate(this.requiredNames);
	}
}

export interface FunctionProps extends sst.aws.FunctionArgs {
	/** Environment reads for this function. Required reads are validated against `links`. */
	envVars?: EnvironmentInput;
	/** Pool of linkable resources `envVars` are resolved and validated against. */
	links?: GkmLinkable[];
	/**
	 * Validate `envVars` against the links in the constructor (fails synth before
	 * deploy on a missing variable).
	 * @default true
	 */
	autoValidate?: boolean;
}
