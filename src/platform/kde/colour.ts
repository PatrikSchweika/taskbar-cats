/**
 * Colours as a person picks them: by hue, saturation and brightness.
 *
 * What is stored is always `#rrggbb`. A grey has no hue there, and black not
 * even a saturation, so the picker keeps an {@link Hsv} of its own while it is
 * open, and moves it along with {@link follow}.
 */

/** Each from 0 to 1. */
export interface Hsv {
	h: number;
	s: number;
	v: number;
}

/** @param colour "#rrggbb". */
export function toHsv(colour: string): Hsv {
	const n = Number.parseInt(colour.slice(1), 16);
	const r = ((n >> 16) & 255) / 255;
	const g = ((n >> 8) & 255) / 255;
	const b = (n & 255) / 255;
	const v = Math.max(r, g, b);
	const range = v - Math.min(r, g, b);
	if (range === 0) return { h: 0, s: 0, v };
	// Sixths of the way round, starting from red.
	let sixths: number;
	if (v === r) sixths = ((g - b) / range + 6) % 6;
	else if (v === g) sixths = (b - r) / range + 2;
	else sixths = (r - g) / range + 4;
	return { h: sixths / 6, s: range / v, v };
}

export function toHex({ h, s, v }: Hsv): string {
	const channel = (from: number): string => {
		const at = (from + h * 6) % 6;
		const level = v - v * s * Math.max(0, Math.min(at, 4 - at, 1));
		return Math.round(level * 255)
			.toString(16)
			.padStart(2, "0");
	};
	return `#${channel(5)}${channel(3)}${channel(1)}`;
}

/**
 * Go to another colour, and keep of the last one what this one does not say. If
 * it is the same colour, stay: a slider must not move by itself.
 */
export function follow(hsv: Hsv, colour: string): Hsv {
	if (toHex(hsv) === colour) return hsv;
	const next = toHsv(colour);
	if (next.v === 0) return { ...hsv, v: 0 };
	return next.s === 0 ? { ...next, h: hsv.h } : next;
}
