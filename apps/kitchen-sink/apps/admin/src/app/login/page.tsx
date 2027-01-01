'use client';

import { type FormEvent, useState } from 'react';
import { auth } from '../../lib/auth';

/** Sign in with a link, which is the only way this app has. */
export default function Login() {
	const [message, setMessage] = useState<string>();

	const send = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const email = String(new FormData(event.currentTarget).get('email'));
		const { error } = await auth.signIn.magicLink({
			email,
			callbackURL: window.location.origin,
		});
		setMessage(error ? 'That did not send' : 'Check your email');
	};

	return (
		<main style={{ padding: '4rem', lineHeight: 1.6 }}>
			<h1>Sign in</h1>
			<form onSubmit={send}>
				<label>
					Email <input name="email" type="email" required />
				</label>{' '}
				<button type="submit">Email me a link</button>
			</form>
			{message && <output>{message}</output>}
		</main>
	);
}
