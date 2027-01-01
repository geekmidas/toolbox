import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { MAILPIT_URL } from '../../test/ports';
import { ensureServices } from '../../test/services';
import { createMailbox, NoMail } from '../mailbox';

/**
 * A real Mailpit. Mail is put in through its own send API — the same inbox an
 * app's SMTP delivers to — and read back the way a test reads it.
 */
beforeAll(() => ensureServices('mailpit'), 120_000);

const mailbox = createMailbox({ inbox: MAILPIT_URL, timeout: 1_000 });

/** A unique recipient per test: Mailpit has one inbox, and no transactions. */
const address = () => `user-${randomUUID()}@shop.test`;

const send = async (
	to: string,
	message: { subject: string; text?: string; html?: string },
) => {
	const response = await fetch(`${MAILPIT_URL}/api/v1/send`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			From: { Email: 'noreply@shop.test' },
			To: [{ Email: to }],
			Subject: message.subject,
			Text: message.text ?? '',
			HTML: message.html ?? '',
		}),
	});
	expect(response.ok).toBe(true);
	return ((await response.json()) as { ID: string }).ID;
};

describe('mailbox', () => {
	it('reads the newest email to an address, with its links', async () => {
		const to = address();
		await send(to, { subject: 'Welcome', text: 'Hello' });
		await send(to, {
			subject: 'Sign in',
			html: '<a href="https://auth.shop.localhost/api/auth/magic-link/verify?token=abc&amp;callbackURL=%2F">Sign in</a>',
		});

		const email = await mailbox(to).last();

		expect(email).toMatchObject({
			subject: 'Sign in',
			to: [to],
			from: 'noreply@shop.test',
			link: 'https://auth.shop.localhost/api/auth/magic-link/verify?token=abc&callbackURL=%2F',
		});
	});

	it('keeps what the email attached, read by the parser an inbox uses (#315)', async () => {
		const to = address();
		const pdf = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x00, 0xff]);
		const response = await fetch(`${MAILPIT_URL}/api/v1/send`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				From: { Email: 'noreply@shop.test' },
				To: [{ Email: to }],
				Subject: 'Your invoice',
				Text: 'Attached.',
				Attachments: [
					{
						Filename: 'invoice.pdf',
						ContentType: 'application/pdf',
						Content: pdf.toString('base64'),
					},
				],
			}),
		});
		expect(response.ok).toBe(true);

		const email = await mailbox(to).last();

		expect(email.attachments).toHaveLength(1);
		expect(email.attachments[0]).toMatchObject({
			filename: 'invoice.pdf',
			contentType: 'application/pdf',
			size: 6,
		});
		expect(Buffer.from(await email.attachments[0]!.content())).toEqual(pdf);
	});

	it('hands over its headers, by lower-case name', async () => {
		const to = address();
		const response = await fetch(`${MAILPIT_URL}/api/v1/send`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				From: { Email: 'requests@acme.fixwell.test' },
				To: [{ Email: to }],
				Subject: 'We got your request',
				Text: 'Ticket t_1.',
				Headers: { 'Auto-Submitted': 'auto-replied' },
			}),
		});
		expect(response.ok).toBe(true);

		const email = await mailbox(to).last();

		expect(email.headers['auto-submitted']).toEqual(['auto-replied']);
	});

	it('waits for mail still on its way', async () => {
		const to = address();
		setTimeout(() => void send(to, { subject: 'Late' }), 200);

		expect((await mailbox(to).last()).subject).toBe('Late');
	});

	it('says so when nothing arrives', async () => {
		await expect(mailbox(address()).last()).rejects.toBeInstanceOf(NoMail);
	});

	it('keeps to its own address, and clears only that', async () => {
		const ada = address();
		const bob = address();
		await send(ada, { subject: 'For Ada' });
		await send(bob, { subject: 'For Bob' });

		expect((await mailbox(ada).all()).map((e) => e.subject)).toEqual([
			'For Ada',
		]);

		await mailbox(ada).clear();

		expect(await mailbox(ada).all()).toEqual([]);
		expect((await mailbox(bob).all()).map((e) => e.subject)).toEqual([
			'For Bob',
		]);
	});

	it('reads and clears exactly what it is told was sent, at an address two share', async () => {
		const to = address();
		const messageId = async (id: string) => {
			const found = await fetch(`${MAILPIT_URL}/api/v1/message/${id}`);
			const { MessageID } = (await found.json()) as { MessageID: string };
			// As a mailer returns it.
			return `<${MessageID}>`;
		};
		const mine = await messageId(await send(to, { subject: 'Mine' }));
		// Newer, and somebody else's.
		await send(to, { subject: 'Theirs' });
		const sent = [mine];
		const scoped = mailbox(to, { sent: () => sent });

		expect((await scoped.last()).subject).toBe('Mine');
		expect(await scoped.all()).toHaveLength(1);

		await scoped.clear();

		expect((await mailbox(to).all()).map(({ subject }) => subject)).toEqual([
			'Theirs',
		]);
	});

	it('reads nothing when nothing was sent, whatever the inbox holds', async () => {
		const to = address();
		await send(to, { subject: 'Theirs' });

		const scoped = mailbox(to, { sent: () => [] });

		expect(await scoped.all()).toEqual([]);
		await scoped.clear();
		expect(await mailbox(to).all()).toHaveLength(1);
	});
});
