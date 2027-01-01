import { fake } from '@geekmidas/constructs/external-api';

export default fake.app(
	{ fetch: () => Response.json({ sent: true }) },
	{ credentials: { apiKey: 'fake-key', limits: { daily: 5 } } },
);
