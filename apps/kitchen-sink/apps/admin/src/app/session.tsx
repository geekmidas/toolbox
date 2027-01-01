'use client';

import { useEffect, useState } from 'react';
import { auth } from '../lib/auth';

/** Who is signed in, asked of the auth server. */
export function Session() {
	const [email, setEmail] = useState<string | null>();

	useEffect(() => {
		auth.getSession().then(({ data }) => setEmail(data?.user.email ?? null));
	}, []);

	if (email === undefined) return null;
	return email ? (
		<p>Signed in as {email}</p>
	) : (
		<p>
			<a href="/login">Sign in</a>
		</p>
	);
}
