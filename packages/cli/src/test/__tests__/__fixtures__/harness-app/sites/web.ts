import { StaticSite } from '@geekmidas/constructs/site';
import { api } from '../constructs/api.js';

export const web = new StaticSite('Web', { path: 'apps/web' }).dependsOn([api]);
