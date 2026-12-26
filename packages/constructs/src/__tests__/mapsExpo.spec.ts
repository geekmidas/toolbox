import { describe, expect, it } from 'vitest';
import * as expo from '../maps/expo';

/**
 * What a mobile app is handed of a `Maps`, by name: the keys and the
 * certificate, for the app's own map library and its own web-service calls.
 */

describe('mobileMapsKeys', () => {
	it('names the keys and the certificate a mobile app is handed, under EXPO_PUBLIC_', () => {
		expect(expo.mobileMapsKeys()).toEqual({
			android: 'EXPO_PUBLIC_MAPS_ANDROID_KEY',
			ios: 'EXPO_PUBLIC_MAPS_IOS_KEY',
			androidCert: 'EXPO_PUBLIC_MAPS_ANDROID_CERT',
		});
	});

	it('names those of a construct with another name', () => {
		expect(expo.mobileMapsKeys('Places')).toEqual({
			android: 'EXPO_PUBLIC_PLACES_ANDROID_KEY',
			ios: 'EXPO_PUBLIC_PLACES_IOS_KEY',
			androidCert: 'EXPO_PUBLIC_PLACES_ANDROID_CERT',
		});
	});

	it('wires no native config: the map library is the app’s', () => {
		expect(Object.keys(expo)).toEqual(['mobileMapsKeys']);
	});
});
