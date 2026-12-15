/** Small helpers for building the settings window. */

export function element<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className?: string,
	text?: string,
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

/** A drop-down offering `values`, each under its label. */
export function dropDown<T extends string>(
	values: readonly T[],
	label: (value: T) => string,
): HTMLSelectElement {
	const select = element("select");
	for (const value of values)
		select.appendChild(new Option(label(value), value));
	return select;
}

export function colourInput(): HTMLInputElement {
	const input = element("input");
	input.type = "color";
	return input;
}

export function row(
	title: string,
	hint: string | undefined,
	control: HTMLElement,
	value?: HTMLElement,
): HTMLElement {
	const wrapper = element("div", "row");
	const text = element("div", "text");
	text.appendChild(element("div", "title", title));
	if (hint) text.appendChild(element("div", "hint", hint));
	wrapper.appendChild(text);
	const side = element("div", "control");
	if (value) side.appendChild(value);
	side.appendChild(control);
	wrapper.appendChild(side);
	return wrapper;
}
