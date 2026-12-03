import { type GkmLinkable, ResourceType } from '../Linkable';
import type { StackType } from '../Stack';
import { type StaticSiteProps, siteTenants } from './StaticSite';

/** The Next build receives public values. Only the SST server function gets server reads. */
export class NextSite extends sst.aws.Nextjs implements GkmLinkable {
	readonly _id: string;
	private readonly tenants: ReturnType<typeof siteTenants>;

	get _type() {
		return ResourceType.StaticSite;
	}

	constructor(stack: StackType, name: string, props: NextSiteProps) {
		const { tenants, runtimeEnvironment, runtimeLink, transform, ...args } =
			props;
		const wildcard = siteTenants(stack, name, tenants);
		const server = transform?.server;
		super(name, {
			...(wildcard ? { domain: wildcard.host } : {}),
			...args,
			transform: {
				...transform,
				server: (fn, opts, id) => {
					if (typeof server === 'function') server(fn, opts, id);
					else Object.assign(fn, server);
					if (runtimeLink.length) {
						fn.link = $util
							.output(fn.link ?? [])
							.apply((links) => [...links, ...runtimeLink]);
					}
					fn.environment = $util.output(fn.environment ?? {}).apply((base) => ({
						...base,
						...runtimeEnvironment,
					}));
					return undefined;
				},
			},
		});
		this._id = name;
		this.tenants = wildcard;
	}

	provides(): Record<string, $util.Input<string>> {
		return this.tenants?.values ?? { url: this.url };
	}

	override getSSTLink() {
		const link = super.getSSTLink();
		return { ...link, properties: { ...link.properties, ...this.provides() } };
	}
}

export interface NextSiteProps extends sst.aws.NextjsArgs {
	tenants?: StaticSiteProps['tenants'];
	runtimeEnvironment: Record<string, $util.Input<string>>;
	runtimeLink: unknown[];
}
