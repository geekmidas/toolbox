import { describe, expect } from 'vitest';
import { z } from 'zod/v4';
import { MAILPIT_SMTP_PORT, MAILPIT_URL } from '../../../../testkit/test/ports';
import { Email } from '../../email';
import { RestApi } from '../../rest-api';
import { featureTest } from '../featureTest';
import type { TestManifest } from '../manifest';

/**
 * Mailpit is one inbox for every test, and no transaction reaches it. What
 * keeps a test to its own mail is the id each of its sends returned, so two
 * tests can write to one address at the same moment.
 */

const mail = new Email('Mail', { templates: {} });
const api = new RestApi('Api', { path: '.', defaultAuthorizer: 'none' });

const sendLink = api
	.post('/links')
	.dependsOn([mail])
	.body(z.object({ to: z.email(), link: z.url() }))
	.output(z.object({ sent: z.boolean() }))
	.handle(async ({ body, services }) => {
		await services.mail.send({
			to: body.to,
			subject: 'Sign in',
			text: body.link,
		});
		return { sent: true };
	});

const manifest: TestManifest = {
	processEnvironments: {
		Api: mail.environment({
			construct: 'Api',
			relation: 'caller',
			side: 'server',
		}),
	},
	stage: 'test',
	constructs: {
		Mail: { kind: 'email', source: { file: 'constructs', export: 'mail' } },
	},
	endpoints: [
		{ surface: 'Api', source: { file: 'endpoints', export: 'sendLink' } },
	],
	env: {
		API_URL: 'http://api.mailbox.test',
		MAIL_URL: `smtp://localhost:${MAILPIT_SMTP_PORT}`,
		MAIL_FROM: 'noreply@mailbox.test',
		MAIL_INBOX_URL: MAILPIT_URL,
	},
};

const it = featureTest({
	manifest,
	modules: { constructs: { mail }, endpoints: { sendLink } },
});

describe.concurrent('tests writing to one address at once', () => {
	const TOGETHER = 3;
	const shared = `shared-${crypto.randomUUID()}@mailbox.test`;
	let sent = 0;
	let release!: () => void;
	const everyone = new Promise<void>((resolve) => {
		release = resolve;
	});

	for (let n = 0; n < TOGETHER; n++) {
		it(`opens its own link (${n})`, async ({ browser, mailbox }) => {
			const link = `https://mailbox.test/links/${n}`;
			const response = await browser.fetch('http://api.mailbox.test/links', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ to: shared, link }),
			});
			expect(response.ok).toBe(true);

			// Nobody reads until everybody's mail is in the inbox.
			if (++sent === TOGETHER) release();
			await everyone;

			expect((await mailbox(shared).last()).link).toBe(link);
			expect(await mailbox(shared).all()).toHaveLength(1);
		});
	}
});
