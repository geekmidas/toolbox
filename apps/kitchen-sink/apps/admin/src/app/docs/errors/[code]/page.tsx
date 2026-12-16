import { apiRefusals } from '@kitchen-sink/constructs/api-problems';
import { notFound } from 'next/navigation';

export default async function ProblemPage({
	params,
}: {
	params: Promise<{ code: string }>;
}) {
	const { code } = await params;
	const problem = Object.values(apiRefusals).find(
		(entry) => entry.code === code,
	);
	if (!problem) notFound();

	return (
		<main style={{ padding: '4rem', lineHeight: 1.6 }}>
			<h1>{problem.message}</h1>
			<dl>
				<dt>Problem code</dt>
				<dd>
					<code>{code}</code>
				</dd>
				<dt>HTTP status</dt>
				<dd>{problem.status}</dd>
			</dl>
		</main>
	);
}
