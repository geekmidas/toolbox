import { StaticSite } from '@geekmidas/constructs/site';

// Nobody signs in on it, so `test/sites/` has nothing to say of it.
export const status = new StaticSite('StatusPage', { path: 'apps/status' });
