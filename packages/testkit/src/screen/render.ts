/**
 * `render`, as the generated `#test` hands it to a site's own tests: a screen
 * drawn inside that site's providers, and somebody to use it.
 *
 * ```tsx
 * it('saves a suggested book', async ({ browser, render }) => {
 *   await browser.signIn();
 *   const { screen, user } = render(<Suggestions />);
 *   await user.type(screen.getByLabelText('Book title'), 'Middlemarch');
 * });
 * ```
 */

import {
	type RenderResult,
	render,
	type Screen,
	screen,
} from '@testing-library/react';
import { type UserEvent, userEvent } from '@testing-library/user-event';
import type { ComponentType, ReactElement, ReactNode } from 'react';

/** What was drawn, the page it is on, and a person in front of it. */
export interface Drawn extends RenderResult {
	screen: Screen;
	/** Types, clicks and tabs as a person does, one key at a time. */
	user: UserEvent;
}

/** Draw a screen inside the site's providers. */
export type Render = (ui: ReactElement) => Drawn;

/** A `render` inside these providers, or none. */
export async function renderer(
	providers?: () => Promise<ComponentType<{ children: ReactNode }>>,
): Promise<Render> {
	const wrapper = await providers?.();
	return (ui) => ({
		...(render(ui, { wrapper }) as RenderResult),
		screen,
		user: userEvent.setup(),
	});
}
