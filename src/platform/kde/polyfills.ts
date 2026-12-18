/**
 * The built-ins our code uses and Qt's JavaScript engine does not have.
 *
 * kde.ts imports this before anything else, so that they are there by the time
 * src/core/ runs. tools/kde.ts stops the build when the script uses a built-in
 * that Qt lacks and that is not added here: add it here, then take it off the
 * list there.
 */

/** For arrays and strings alike. */
function at(this: ArrayLike<unknown>, index: number): unknown {
	const i = Math.trunc(index) || 0;
	return this[i < 0 ? this.length + i : i];
}

function flatMap(
	this: unknown[],
	callback: (value: unknown, index: number, array: unknown[]) => unknown,
	thisArg?: unknown,
): unknown[] {
	// concat flattens an array it is given by one level, as flatMap does.
	return ([] as unknown[]).concat(...this.map(callback, thisArg));
}

const isOwn = Object.prototype.hasOwnProperty;

function hasOwn(object: object, key: PropertyKey): boolean {
	return isOwn.call(object, key);
}

function add(to: object, name: string, value: unknown): void {
	if (name in to) return;
	// Not a plain assignment: that would turn up in every `for … in` over an
	// array, and KWin runs other people's scripts too.
	Object.defineProperty(to, name, {
		value,
		writable: true,
		configurable: true,
		enumerable: false,
	});
}

/** Add what is missing. What the engine does have is left alone. */
export function addMissing(to: {
	Object: ObjectConstructor;
	Array: ArrayConstructor;
	String: StringConstructor;
}): void {
	add(to.Object, "hasOwn", hasOwn);
	add(to.Array.prototype, "at", at);
	add(to.Array.prototype, "flatMap", flatMap);
	add(to.String.prototype, "at", at);
}

addMissing({ Object, Array, String });
