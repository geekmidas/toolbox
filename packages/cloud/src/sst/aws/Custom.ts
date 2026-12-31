import { type GkmLinkable, ResourceType } from '../Linkable';

/**
 * A construct of a package's own kind, as SST links it. It provisions nothing.
 *
 * Its provider made it, before SST ran, as on every other target: `gkm deploy`
 * hands SST what that left in the stage's secrets, as env, under the keys the
 * construct provides. Whatever depends on the construct is linked to them.
 *
 * Each can be passed instead — `fromManifest(…, { News: { NEWS_URL } })` —
 * which is what a test does.
 */
export class Custom implements GkmLinkable {
	readonly _id: string;

	/** The keys it provides: they are named by the construct, not by its type. */
	readonly envKeys: readonly string[];

	private readonly values: Record<string, $util.Input<string>>;

	get _type() {
		return ResourceType.Custom;
	}

	constructor(name: string, props: CustomProps) {
		this._id = name;
		this.envKeys = props.provides;
		const env = props.env ?? process.env;
		this.values = Object.fromEntries(
			props.provides.map((key) => {
				const value = props.values?.[key] ?? env[key];
				if (!value) throw new CustomNotProvisioned(name, props.kind, key);
				return [key, value];
			}),
		);
	}

	/** By env key rather than role: the construct names its keys itself. */
	provides(): Record<string, $util.Input<string>> {
		return { ...this.values };
	}

	getSSTLink() {
		return { properties: { ...this.values } };
	}
}

export interface CustomProps {
	kind: string;
	/** The env keys the construct provides, as declared. */
	provides: readonly string[];
	/** Values passed rather than read from the deploy's env. */
	values?: Readonly<Record<string, $util.Input<string>>>;
	/** Where the deploy's values are read; `process.env` by default. */
	env?: Readonly<Record<string, string | undefined>>;
}

/** A package's construct with a value neither passed nor in the deploy's env. */
export class CustomNotProvisioned extends Error {
	constructor(
		readonly id: string,
		readonly kind: string,
		readonly key: string,
	) {
		super(
			`'${id}' (${kind}) provides ${key}, and it is not set. Its provider ` +
				`makes it: deploy with \`gkm deploy --target sst\`, which runs the ` +
				`stage's providers and hands SST what they made — or pass it to ` +
				`fromManifest.`,
		);
		this.name = 'CustomNotProvisioned';
	}
}
