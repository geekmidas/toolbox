import { StaticSite } from '@geekmidas/constructs/site';
import { maps } from '../../constructs/maps.js';

/** The same Next app with explicit server access, discovered only by the contract tests. */
export const mapsRuntime = new StaticSite('MapsRuntime', {
	path: 'apps/admin',
	variant: 'next',
}).dependsOn([maps, maps.server]);
