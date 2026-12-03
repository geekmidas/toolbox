import { Maps } from '../maps';
import { MobileApp } from '../mobile-app';
import { StaticSite } from '../site';

const maps = new Maps('Maps', { apis: ['maps'] });

new StaticSite('Admin', { path: 'apps/admin', variant: 'next' }).dependsOn([
	maps,
	maps.server,
]);

new StaticSite('Web', { path: 'apps/web' }).dependsOn([maps]);

// @ts-expect-error A static site has no server environment.
new StaticSite('Web', { path: 'apps/web' }).dependsOn([maps.server]);

// @ts-expect-error A mobile app has no server environment.
new MobileApp('App', { path: 'apps/app' }).dependsOn([maps.server]);
